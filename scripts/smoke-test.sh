#!/usr/bin/env bash
# Post-deploy smoke test for the dev environment (#117, P1.7).
#
# Checks the eight core csep-* stacks and the live surfaces they expose:
#   1. CloudFormation — every csep-* stack is complete and the core stacks exist.
#   2. API — GET /v1/health answers 200 with status=ok (and the expected tag).
#   3. Auth boundary — GET /v1/campaigns without a token still answers 401.
#   4. Frontend — CloudFront serves the SPA shell and its hashed JS asset.
#   5. SQS — the send/feedback queues and their DLQs exist.
#   6. SES — the configuration set has an enabled event destination.
#
# No database probe: the dev RDS instance is stopped between sessions, so the
# health endpoint is deliberately liveness-only.
#
# Usage (from the repository root):
#   ./scripts/smoke-test.sh
#   EXPECTED_VERSION=v2026.12.03-abc1234 ./scripts/smoke-test.sh
#
# Environment overrides:
#   AWS_REGION / AWS_DEFAULT_REGION  region (default ap-southeast-2)
#   ENVIRONMENT_NAME                 stack suffix (default dev)
#   API_ENDPOINT                     default: csep-api ApiEndpoint output
#   FRONTEND_URL                     default: csep-cloudfront FrontendOrigin output
#   EXPECTED_VERSION                 when set, /v1/health version must match

set -euo pipefail

REGION="${AWS_REGION:-${AWS_DEFAULT_REGION:-ap-southeast-2}}"
ENV_NAME="${ENVIRONMENT_NAME:-dev}"
EXPECTED_VERSION="${EXPECTED_VERSION:-}"

REQUIRED_STACKS=(
    csep-artifact
    csep-cloudfront
    csep-auth
    csep-data
    csep-ses
    csep-dispatcher
    csep-api
    csep-feedback
)

CHECKS=0
FAILURES=0
WORK_DIR="$(mktemp -d)"
trap 'rm -rf "${WORK_DIR}"' EXIT

pass() {
    CHECKS=$((CHECKS + 1))
    printf '  ✓ %s\n' "$1"
}

fail() {
    CHECKS=$((CHECKS + 1))
    FAILURES=$((FAILURES + 1))
    printf '  ✗ %s\n' "$1" >&2
}

section() {
    printf '\n%s\n' "$1"
}

stack_status() {
    aws cloudformation describe-stacks \
        --region "$REGION" \
        --stack-name "$1" \
        --query 'Stacks[0].StackStatus' \
        --output text 2>/dev/null || echo "MISSING"
}

stack_output() {
    aws cloudformation describe-stacks \
        --region "$REGION" \
        --stack-name "$1" \
        --query "Stacks[0].Outputs[?OutputKey=='$2'].OutputValue | [0]" \
        --output text 2>/dev/null || true
}

is_complete() {
    case "$1" in
        CREATE_COMPLETE | UPDATE_COMPLETE | IMPORT_COMPLETE | UPDATE_ROLLBACK_COMPLETE) return 0 ;;
        *) return 1 ;;
    esac
}

echo "Smoke test — ${ENV_NAME} (${REGION})"

section "1. CloudFormation stacks"

mapfile -t all_stacks < <(
    aws cloudformation describe-stacks \
        --region "$REGION" \
        --query "Stacks[?starts_with(StackName, 'csep-')].StackName" \
        --output text 2>/dev/null | tr '\t' '\n' | sed '/^$/d' | sort
)

if [ "${#all_stacks[@]}" -eq 0 ]; then
    fail "no csep-* stacks found in ${REGION}"
else
    for stack in "${all_stacks[@]}"; do
        status="$(stack_status "$stack")"
        if is_complete "$status"; then
            pass "${stack}: ${status}"
        else
            fail "${stack}: ${status}"
        fi
    done
fi

for stack in "${REQUIRED_STACKS[@]}"; do
    if printf '%s\n' "${all_stacks[@]}" | grep -qx "$stack"; then
        pass "${stack} is deployed"
    else
        fail "${stack} is missing"
    fi
done

section "2. API health endpoint"

API_ENDPOINT="${API_ENDPOINT:-$(stack_output csep-api ApiEndpoint)}"
API_ENDPOINT="${API_ENDPOINT%/}"

if [ -z "$API_ENDPOINT" ] || [ "$API_ENDPOINT" = "None" ]; then
    fail "could not resolve the csep-api ApiEndpoint"
else
    health_code="$(curl -sS -o "${WORK_DIR}/health.json" -w '%{http_code}' \
        --max-time 10 "${API_ENDPOINT}/v1/health" || echo "000")"
    if [ "$health_code" = "200" ] \
        && jq -e '.status == "ok" and .service == "csep-api"' "${WORK_DIR}/health.json" >/dev/null 2>&1; then
        pass "GET /v1/health -> 200 (status=ok)"
    else
        fail "GET /v1/health -> ${health_code} ($(head -c 200 "${WORK_DIR}/health.json" 2>/dev/null || true))"
    fi

    environment="$(jq -r '.environment // "unknown"' "${WORK_DIR}/health.json" 2>/dev/null || echo "unknown")"
    if [ "$environment" = "$ENV_NAME" ]; then
        pass "health reports environment=${environment}"
    else
        fail "health reports environment=${environment}, expected ${ENV_NAME}"
    fi

    if [ -n "$EXPECTED_VERSION" ]; then
        version="$(jq -r '.version // "unknown"' "${WORK_DIR}/health.json" 2>/dev/null || echo "unknown")"
        if [ "$version" = "$EXPECTED_VERSION" ]; then
            pass "health reports version=${version}"
        else
            fail "health reports version=${version}, expected ${EXPECTED_VERSION}"
        fi
    fi

    auth_code="$(curl -sS -o /dev/null -w '%{http_code}' \
        --max-time 10 "${API_ENDPOINT}/v1/campaigns" || echo "000")"
    if [ "$auth_code" = "401" ]; then
        pass "GET /v1/campaigns without a token -> 401"
    else
        fail "GET /v1/campaigns without a token -> ${auth_code}, expected 401"
    fi
fi

section "3. Frontend (CloudFront)"

FRONTEND_URL="${FRONTEND_URL:-$(stack_output csep-cloudfront FrontendOrigin)}"
FRONTEND_URL="${FRONTEND_URL%/}"

if [ -z "$FRONTEND_URL" ] || [ "$FRONTEND_URL" = "None" ]; then
    fail "could not resolve the csep-cloudfront FrontendOrigin"
else
    index_code="$(curl -sS -o "${WORK_DIR}/index.html" -w '%{http_code}' \
        --max-time 15 "${FRONTEND_URL}/" || echo "000")"
    if [ "$index_code" = "200" ] && grep -q 'Email Campaign Platform' "${WORK_DIR}/index.html"; then
        pass "GET / -> 200 (SPA shell)"
    else
        fail "GET / -> ${index_code} (SPA shell not found)"
    fi

    asset_path="$(grep -oE '/assets/[A-Za-z0-9._-]+\.js' "${WORK_DIR}/index.html" 2>/dev/null | head -1 || true)"
    if [ -n "$asset_path" ]; then
        asset_code="$(curl -sS -o /dev/null -w '%{http_code}' \
            --max-time 15 "${FRONTEND_URL}${asset_path}" || echo "000")"
        if [ "$asset_code" = "200" ]; then
            pass "GET ${asset_path} -> 200"
        else
            fail "GET ${asset_path} -> ${asset_code} (index and assets disagree)"
        fi
    else
        fail "index.html does not reference a hashed JS asset"
    fi
fi

section "4. SQS queues"

for queue in \
    "csep-send-queue-${ENV_NAME}" \
    "csep-send-dlq-${ENV_NAME}" \
    "csep-feedback-queue-${ENV_NAME}" \
    "csep-feedback-dlq-${ENV_NAME}"; do
    queue_url="$(aws sqs get-queue-url --region "$REGION" --queue-name "$queue" \
        --query 'QueueUrl' --output text 2>/dev/null || true)"
    if [ -n "$queue_url" ] && [ "$queue_url" != "None" ] \
        && aws sqs get-queue-attributes --region "$REGION" --queue-url "$queue_url" \
            --attribute-names ApproximateNumberOfMessages >/dev/null 2>&1; then
        pass "${queue} is reachable"
    else
        fail "${queue} is missing or unreachable"
    fi
done

section "5. SES configuration set"

config_set="csep-ses-config-${ENV_NAME}"
if aws sesv2 get-configuration-set-event-destinations \
    --region "$REGION" \
    --configuration-set-name "$config_set" \
    --output json > "${WORK_DIR}/ses.json" 2>/dev/null \
    && jq -e 'any(.EventDestinations[]?; .Enabled == true)' "${WORK_DIR}/ses.json" >/dev/null 2>&1; then
    pass "${config_set} has an enabled event destination"
else
    fail "${config_set} is missing or has no enabled event destination"
fi

printf '\n%d check(s), %d failure(s)\n' "$CHECKS" "$FAILURES"

if [ "$FAILURES" -gt 0 ]; then
    echo "Smoke test FAILED" >&2
    exit 1
fi

echo "Smoke test passed"
