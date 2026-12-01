#!/usr/bin/env bash
# Start or stop the dev RDS instance owned by the csep-data stack, and show
# how long the transition takes.
#
# Usage (from the repository root):
#   ./scripts/dev-db.sh start            # asks for "yes" before starting
#   ./scripts/dev-db.sh stop --yes       # no prompt (scripts / CI)
#   ./scripts/dev-db.sh status           # read-only summary
#
# Flags:
#   -y, --yes              skip the yes/no confirmation
#       --dry-run          print the aws calls and the wait plan, change nothing
#       --timeout <secs>   how long to wait for the transition (default 1800)
#       --interval <secs>  poll interval while waiting (default 10)
#
# Environment overrides (same style as scripts/deploy-dev.sh):
#   AWS_REGION / AWS_DEFAULT_REGION   region (default ap-southeast-2, issue #82)
#   STACK_NAME                        stack that owns the instance (default csep-data)
#   DB_INSTANCE_ID                    skip stack lookup and use this identifier
#
# Why this exists: the dev instance is stopped between sessions to save cost,
# and RDS refuses to modify a stopped DB instance. A csep-data deploy (even a
# tag-only update, which propagates to resources) therefore fails until the
# instance is started. This script resolves the instance from the stack,
# starts or stops it, and prints elapsed time while waiting.
#
# RDS limits a stop to 7 days; it starts the instance automatically after that.

set -euo pipefail

REGION="${AWS_REGION:-${AWS_DEFAULT_REGION:-ap-southeast-2}}"
STACK_NAME="${STACK_NAME:-csep-data}"
DB_INSTANCE_ID="${DB_INSTANCE_ID:-}"
POLL_INTERVAL="${POLL_INTERVAL:-10}"
WAIT_TIMEOUT="${WAIT_TIMEOUT:-1800}"

ACTION=""
ASSUME_YES=false
DRY_RUN=false
WAITED_STATUS=""

usage() {
    cat <<'EOF'
Start or stop the dev RDS instance owned by the csep-data stack.

Usage:
  ./scripts/dev-db.sh start            ask for "yes", then start and wait
  ./scripts/dev-db.sh stop --yes       stop without prompting
  ./scripts/dev-db.sh status           read-only summary

Flags:
  -y, --yes              skip the yes/no confirmation
      --dry-run          print the aws calls and the wait plan, change nothing
      --timeout <secs>   how long to wait for the transition (default 1800)
      --interval <secs>  poll interval while waiting (default 10)

Environment overrides:
  AWS_REGION / AWS_DEFAULT_REGION   region (default ap-southeast-2)
  STACK_NAME                        stack that owns the instance (default csep-data)
  DB_INSTANCE_ID                    skip stack lookup and use this identifier

RDS limits a stop to 7 days; it starts the instance automatically after that.
EOF
}

die() {
    echo "✗ $*" >&2
    exit 1
}

require_positive_int() {
    case "$2" in
        '' | *[!0-9]*) die "$1 must be a positive integer (got '${2}')." ;;
    esac
    if [ "$2" -le 0 ]; then
        die "$1 must be greater than zero (got '${2}')."
    fi
}

while [ $# -gt 0 ]; do
    case "$1" in
        start | stop | status)
            ACTION="$1"
            shift
            ;;
        -y | --yes)
            ASSUME_YES=true
            shift
            ;;
        --dry-run)
            DRY_RUN=true
            shift
            ;;
        --timeout)
            [ $# -ge 2 ] || die "--timeout needs a value in seconds."
            WAIT_TIMEOUT="$2"
            shift 2
            ;;
        --interval)
            [ $# -ge 2 ] || die "--interval needs a value in seconds."
            POLL_INTERVAL="$2"
            shift 2
            ;;
        -h | --help)
            usage
            exit 0
            ;;
        *)
            echo "Unknown argument: $1" >&2
            echo >&2
            usage >&2
            exit 2
            ;;
    esac
done

if [ -z "$ACTION" ]; then
    usage >&2
    exit 2
fi

require_positive_int "--timeout" "$WAIT_TIMEOUT"
require_positive_int "--interval" "$POLL_INTERVAL"

resolve_instance() {
    if [ -n "$DB_INSTANCE_ID" ]; then
        return 0
    fi

    DB_INSTANCE_ID=$(aws cloudformation list-stack-resources \
        --region "$REGION" \
        --stack-name "$STACK_NAME" \
        --query "StackResourceSummaries[?ResourceType=='AWS::RDS::DBInstance'].PhysicalResourceId | [0]" \
        --output text 2>/dev/null || true)

    if [ -z "$DB_INSTANCE_ID" ] || [ "$DB_INSTANCE_ID" = "None" ]; then
        die "Could not resolve an RDS instance from ${STACK_NAME} in ${REGION}. Set DB_INSTANCE_ID explicitly."
    fi
}

db_status() {
    aws rds describe-db-instances \
        --region "$REGION" \
        --db-instance-identifier "$DB_INSTANCE_ID" \
        --query 'DBInstances[0].DBInstanceStatus' \
        --output text
}

stack_status() {
    aws cloudformation describe-stacks \
        --region "$REGION" \
        --stack-name "$STACK_NAME" \
        --query 'Stacks[0].StackStatus' \
        --output text 2>/dev/null || echo "UNKNOWN"
}

format_elapsed() {
    local total="${1:-0}" hours minutes seconds
    hours=$((total / 3600))
    minutes=$(((total % 3600) / 60))
    seconds=$((total % 60))
    if [ "$hours" -gt 0 ]; then
        printf '%d:%02d:%02d' "$hours" "$minutes" "$seconds"
    else
        printf '%d:%02d' "$minutes" "$seconds"
    fi
}

is_target() {
    local candidate="$1" target
    shift
    for target in "$@"; do
        if [ "$candidate" = "$target" ]; then
            return 0
        fi
    done
    return 1
}

# wait_for_state <state>... — poll until the instance is in one of the states.
# Progress goes to stdout with elapsed time; the settled state is left in
# WAITED_STATUS so callers can branch on it.
wait_for_state() {
    local targets=("$@")
    local started status elapsed last_status="" last_print=-30

    started=$(date +%s)
    echo "Waiting for ${DB_INSTANCE_ID} to be ${targets[*]} (timeout $(format_elapsed "$WAIT_TIMEOUT"), poll ${POLL_INTERVAL}s)"

    while :; do
        status=$(db_status 2>/dev/null || echo "unknown")
        elapsed=$(($(date +%s) - started))

        case "$status" in
            failed | incompatible-* | deleting)
                echo "✗ ${DB_INSTANCE_ID} is ${status}; stop here and check RDS events." >&2
                return 1
                ;;
        esac

        if is_target "$status" "${targets[@]}"; then
            echo "  [$(format_elapsed "$elapsed")] ${status}"
            echo "✓ ${DB_INSTANCE_ID} is ${status} after $(format_elapsed "$elapsed")"
            WAITED_STATUS="$status"
            return 0
        fi

        if [ "$status" != "$last_status" ] || [ $((elapsed - last_print)) -ge 30 ]; then
            echo "  [$(format_elapsed "$elapsed")] ${status}"
            last_status="$status"
            last_print="$elapsed"
        fi

        if [ "$elapsed" -ge "$WAIT_TIMEOUT" ]; then
            echo "✗ Timed out after $(format_elapsed "$elapsed") while waiting for ${targets[*]}; last state: ${status}." >&2
            return 1
        fi

        sleep "$POLL_INTERVAL"
    done
}

confirm() {
    local prompt="$1" answer

    if $ASSUME_YES; then
        echo "${prompt} yes (--yes)"
        return 0
    fi

    if [ ! -t 0 ]; then
        die "No terminal to ask on; pass --yes to confirm non-interactively."
    fi

    printf '%s [yes/no]: ' "$prompt"
    read -r answer || answer=""
    answer=$(printf '%s' "$answer" | tr '[:upper:]' '[:lower:]')
    case "$answer" in
        yes | y)
            return 0
            ;;
        *)
            return 1
            ;;
    esac
}

show_status() {
    local fields status class endpoint az

    if ! fields=$(aws rds describe-db-instances \
        --region "$REGION" \
        --db-instance-identifier "$DB_INSTANCE_ID" \
        --query 'DBInstances[0].[DBInstanceStatus,DBInstanceClass,Endpoint.Address,AvailabilityZone]' \
        --output text 2>/dev/null); then
        die "DB instance ${DB_INSTANCE_ID} was not found in ${REGION}."
    fi

    read -r status class endpoint az <<<"$fields"

    echo "region:   ${REGION}"
    echo "stack:    ${STACK_NAME} ($(stack_status))"
    echo "instance: ${DB_INSTANCE_ID}"
    echo "status:   ${status}"
    echo "class:    ${class}"
    echo "az:       ${az}"
    if [ "$endpoint" != "None" ] && [ -n "$endpoint" ]; then
        echo "endpoint: ${endpoint}"
    fi
}

report_stack() {
    local status
    status=$(stack_status)
    echo
    echo "── ${STACK_NAME} ──"
    echo "  stack:    ${status}"
    echo "  instance: ${DB_INSTANCE_ID} ($(db_status))"
    case "$status" in
        CREATE_COMPLETE | UPDATE_COMPLETE | IMPORT_COMPLETE)
            ;;
        *)
            echo "  note: the stack is not in a complete state; resolve it before the next deploy." >&2
            ;;
    esac
}

run_start() {
    if $DRY_RUN; then
        echo "DRY RUN: aws rds start-db-instance --region ${REGION} --db-instance-identifier ${DB_INSTANCE_ID}"
        echo "DRY RUN: would wait up to $(format_elapsed "$WAIT_TIMEOUT") for ${DB_INSTANCE_ID} to become available"
        return 0
    fi

    echo "Starting ${DB_INSTANCE_ID} in ${REGION}…"
    aws rds start-db-instance \
        --region "$REGION" \
        --db-instance-identifier "$DB_INSTANCE_ID" \
        --query 'DBInstance.DBInstanceStatus' \
        --output text
    wait_for_state available
}

run_stop() {
    if $DRY_RUN; then
        echo "DRY RUN: aws rds stop-db-instance --region ${REGION} --db-instance-identifier ${DB_INSTANCE_ID}"
        echo "DRY RUN: would wait up to $(format_elapsed "$WAIT_TIMEOUT") for ${DB_INSTANCE_ID} to stop"
        return 0
    fi

    echo "Stopping ${DB_INSTANCE_ID} in ${REGION} (RDS restarts it automatically after 7 days)…"
    aws rds stop-db-instance \
        --region "$REGION" \
        --db-instance-identifier "$DB_INSTANCE_ID" \
        --query 'DBInstance.DBInstanceStatus' \
        --output text
    wait_for_state stopped
}

resolve_instance

if [ "$ACTION" = "status" ]; then
    show_status
    exit 0
fi

current=$(db_status 2>/dev/null || echo "")
if [ -z "$current" ] || [ "$current" = "None" ]; then
    die "DB instance ${DB_INSTANCE_ID} was not found in ${REGION}."
fi

if [ "$ACTION" = "start" ]; then
    DESIRED="available"
    PROMPT="Start ${DB_INSTANCE_ID} (${STACK_NAME}) in ${REGION}?"
    RUN=run_start
else
    DESIRED="stopped"
    PROMPT="Stop ${DB_INSTANCE_ID} (${STACK_NAME}) in ${REGION}?"
    RUN=run_stop
fi

# Let an in-flight transition finish first; a stopped instance cannot be
# modified and a starting one cannot be stopped.
if [ "$current" != "$DESIRED" ]; then
    case "$current" in
        available | stopped)
            ;;
        failed | incompatible-* | deleting)
            die "${DB_INSTANCE_ID} is ${current}; check the RDS events before retrying."
            ;;
        *)
            echo "${DB_INSTANCE_ID} is ${current}; waiting for it to settle first."
            wait_for_state available stopped
            current="$WAITED_STATUS"
            ;;
    esac
fi

if [ "$current" = "$DESIRED" ]; then
    echo "${DB_INSTANCE_ID} is already ${DESIRED}; nothing to do."
    report_stack
    exit 0
fi

if ! confirm "$PROMPT"; then
    echo "Aborted; nothing changed."
    exit 0
fi

"$RUN"
report_stack
