# Infrastructure — CloudFormation Templates

Templates implement ADR-0004 (CloudFormation YAML, stacks named `csep-<concern>`, cross-referenced via `Fn::ImportValue`). DB access follows ADR-0005 (RDS Proxy + `pg`) and issue #22: Lambda IAM authentication as the dedicated `csep_app` user, with that user's generated password held by Secrets Manager for the Proxy.

## Stack status

| Template | Stack | Contents | Status |
| :--- | :--- | :--- | :--- |
| `artifact.yaml` | `csep-artifact` | S3 bucket holding packaged Lambda bundles (versioned, private) | merged (#31) |
| `cloudfront.yaml` | `csep-cloudfront` | Private frontend S3 bucket and CloudFront distribution | new |
| `auth.yaml` | `csep-auth` | Cognito user pool + OAuth domain + web app client (SRP, refresh rotation, revocation) | merged (#9) |
| `data.yaml` | `csep-data` | Aurora Serverless v2 cluster and instance, RDS Proxy, managed master and app-user secrets | merged (#4) |
| `vpc-endpoints.yaml` | `csep-vpc-endpoints` | PrivateLink Interface Endpoints (`scheduler`, `lambda`, `sqs`, `email`, `secretsmanager`) for in-VPC Lambda egress | new (#103) |
| `api.yaml` | `csep-api` | HTTP API, JWT authorizer, campaign Lambdas, scoped `rds-db:connect` role | merged (#5) |
| `dispatcher.yaml` | `csep-dispatcher` | EventBridge Scheduler, Dispatcher Lambda, send SQS queue + DLQ | this PR (#26) |
| `ses.yaml` | `csep-ses` | SES configuration set, SNS events topic, and send/delivery/bounce/complaint event destination | this PR (#54, #59) |
| `feedback.yaml` | `csep-feedback` | Feedback SQS queue + DLQ subscribed to an external SNS topic, EventHandler Lambda | this PR (#26) |
| `observability.yaml` | `csep-observability` | Log groups, metric filters, alarms, manager alerting and the campaign dashboard | merged (#27, #28) |
| `github-oidc.yaml` | `csep-github-oidc` | GitHub Actions OIDC provider and the dev deploy role (account-level, one-time) | new (#117) |

## Environment inputs

`scripts/deploy-dev.sh` reads every environment-specific value from the shell; nothing is hardcoded per account. The region is resolved once, in this order: `AWS_REGION`, then `AWS_DEFAULT_REGION`, then `ap-southeast-2` (Sydney). The sandbox account restricts SCP `p-2hy9mp83` to `ap-southeast-2`, `us-east-1` and `us-west-2`, and the SES identity is verified in Sydney, so `ap-southeast-1` is never a valid fallback.

The script deploys every stack it can provision in the order below, skips stacks whose template or bundle is not present yet, prints the status of all `csep-*` stacks, and exits non-zero if a stack it deployed is not `CREATE_COMPLETE`/`UPDATE_COMPLETE`. Re-running is safe: unchanged stacks are accepted instead of failing with "No updates are to be performed".

| Variable | Required | Value |
| :--- | :--- | :--- |
| `AWS_REGION` / `AWS_DEFAULT_REGION` | no | Defaults to `ap-southeast-2` |
| `VPC_ID` | yes | VPC hosting the database and Lambda ENIs |
| `SUBNET_IDS` | yes | Comma-separated private subnets for `csep-data` and the Lambdas |
| `FRONTEND_ORIGIN` | no | Defaults to the `FrontendOrigin` output of `csep-cloudfront`, which the script deploys first |
| `WORKER_ARTIFACT_KEY` | yes | `worker.zip`; the Worker Lambda bundle deployed by `csep-api` |
| `SES_VERIFIED_DOMAIN` | no | Defaults to `emailsupport.id.vn`; must be a verified SES domain identity |
| `SES_FROM_EMAIL` | no | Defaults to `noreply@emailsupport.id.vn`; must be verified under `SES_VERIFIED_DOMAIN` |
| `SNS_TOPIC_ARN` | no | Defaults to the `csep-ses` event-topic export when that stack exists |
| `SERVICE_VERSION` | no | Release tag reported by `GET /v1/health`; `unknown` when unset |

Quick start from AWS CloudShell or a configured local CLI (CloudShell has no `VPC_ID`/`SUBNET_IDS` exported, so resolve them first; `FRONTEND_ORIGIN` can be left out because the script reads it from `csep-cloudfront`):

```sh
export AWS_REGION=ap-southeast-2
export VPC_ID=$(aws ec2 describe-vpcs \
  --filters Name=is-default,Values=true \
  --query 'Vpcs[0].VpcId' --output text)
export SUBNET_IDS=$(aws ec2 describe-subnets \
  --filters Name=vpc-id,Values="$VPC_ID" \
  --query 'Subnets[*].SubnetId' --output text | tr '\t' ',')

./scripts/deploy-dev.sh
```

## Deploy order

```
csep-artifact  →  csep-cloudfront  →  csep-auth  →  csep-data  →  csep-vpc-endpoints  →  schema bootstrap  →  csep-ses  →  csep-dispatcher  →  csep-api  →  csep-feedback  →  csep-observability
```

`csep-ses` is created before `csep-dispatcher`, `csep-api` and `csep-feedback`: `csep-api` imports its configuration-set name for the Worker Lambda, and `csep-feedback` subscribes to its events topic. `scripts/deploy-dev.sh` applies that order automatically and resolves `SNS_TOPIC_ARN` from the `csep-ses-EventsTopicArn` export when the variable is unset. An explicit `SNS_TOPIC_ARN` override wins (the log warns when it disagrees with the export), so point it at the same topic when running against an account that already has `csep-ses`.

### 0. csep-artifact

```sh
aws cloudformation deploy \
  --stack-name csep-artifact \
  --template-file infra/artifact.yaml \
  --parameter-overrides \
    EnvironmentName=dev
```

`csep-artifact` owns the S3 bucket that stores packaged Lambda bundles. It is deployed first because `csep-api` imports the bucket name rather than receiving it as a deploy parameter. The bucket is disposable: deleting the stack deletes the stored packages, so re-upload a fresh bundle before redeploying `csep-api`. Versioning keeps recent bundles available for rollback; a lifecycle rule expires noncurrent versions after 30 days (ADR-0004 cost control).

### 1. csep-cloudfront

```sh
aws cloudformation deploy \
  --stack-name csep-cloudfront \
  --template-file infra/cloudfront.yaml \
  --parameter-overrides \
    EnvironmentName=dev
```

Build the frontend and upload the generated assets to the private bucket:

```sh
cd frontend
pnpm install
pnpm build
BUCKET=$(aws cloudformation describe-stacks --stack-name csep-cloudfront \
  --query "Stacks[0].Outputs[?OutputKey=='FrontendBucketName'].OutputValue | [0]" --output text)
aws s3 sync dist/ "s3://${BUCKET}/" --delete
```

After uploading a new build, invalidate the distribution if cached files should
be refreshed immediately:

```sh
DISTRIBUTION_ID=$(aws cloudformation describe-stacks --stack-name csep-cloudfront \
  --query "Stacks[0].Outputs[?OutputKey=='DistributionId'].OutputValue | [0]" --output text)
aws cloudfront create-invalidation --distribution-id "$DISTRIBUTION_ID" --paths "/*"
```

The `FrontendOrigin` output is the HTTPS CloudFront URL to use as `FrontendOrigin`
when deploying `csep-auth` and `csep-api`.

### 2. csep-auth

```sh
aws cloudformation deploy \
  --stack-name csep-auth \
  --template-file infra/auth.yaml \
  --capabilities CAPABILITY_IAM \
  --parameter-overrides \
    EnvironmentName=dev \
    FrontendOrigin=https://<distribution-domain>
```

The hosted-UI domain prefix `csep-<account-id>-<env>` is globally unique. The `UserPoolId`, `UserPoolClientId`, and full hosted-login domain URL are exported for the API and frontend.

### 3. csep-data

```sh
aws cloudformation deploy \
  --stack-name csep-data \
  --template-file infra/data.yaml \
  --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides \
    EnvironmentName=dev \
    VpcId=<vpc-id> \
    VpcCidrBlock=<10.x.0.0/16> \
    SubnetIds=<subnet-a>,<subnet-b> \
    DeletionProtection=false
```

> The dev DB instance is normally stopped between sessions to save cost. RDS refuses to modify a stopped DB instance, so start `csep-postgres-dev` before any deploy that changes `csep-data` (template, parameters, or stack tags). A deploy that resolves to no changes does not touch it, and stopping the instance after a deploy does not change the stack status.

`scripts/dev-db.sh start|stop|status` wraps this. It resolves the instance from the `csep-data` stack, asks for a `yes` before changing anything, prints elapsed time while it waits, and reports the stack status afterwards. `--yes` skips the prompt for scripts, and `--dry-run` prints the AWS calls without changing anything.

```sh
./scripts/dev-db.sh start        # before a csep-data deploy
./scripts/dev-db.sh stop         # after the session, to save cost
./scripts/dev-db.sh status
```

`csep-data` creates the `csep_app` secret but not the database role itself. Bootstrap the schema and role before deploying `csep-api`:

1. Create a disposable EC2 instance in a private subnet of the database VPC with SSM Agent and the `AmazonSSMManagedInstanceCore` instance profile. Attach a temporary security group with no inbound rules and the outbound access needed for SSM and PostgreSQL. Do not assign a public IP.
2. Update `csep-data` with `BootstrapSecurityGroupId=<temporary-sg-id>` (and the same values for its other parameters). This temporarily allows that security group to connect directly to Aurora on port 5432:

   ```sh
   aws cloudformation deploy \
     --stack-name csep-data \
     --template-file infra/data.yaml \
     --capabilities CAPABILITY_NAMED_IAM \
     --parameter-overrides \
       EnvironmentName=dev VpcId=<vpc-id> VpcCidrBlock=<10.x.0.0/16> \
       SubnetIds=<subnet-a>,<subnet-b> MasterDbUsername=csepadmin DbName=csep \
       MinACU=2 MaxACU=8 DeletionProtection=false \
       BootstrapSecurityGroupId=<temporary-sg-id>
   ```
3. Start an SSM remote-host port-forward from your workstation to the cluster writer endpoint:

   ```sh
   WRITER_ENDPOINT=$(aws cloudformation describe-stacks --stack-name csep-data \
     --query "Stacks[0].Outputs[?OutputKey=='ClusterWriterEndpoint'].OutputValue | [0]" --output text)
   aws ssm start-session \
     --target <temporary-instance-id> \
     --document-name AWS-StartPortForwardingSessionToRemoteHost \
     --parameters "{\"host\":[\"$WRITER_ENDPOINT\"],\"portNumber\":[\"5432\"],\"localPortNumber\":[\"15432\"]}"
   ```

4. In a second local terminal with `psql`, `jq`, and AWS credentials authorized to read the two database secrets, retrieve the outputs from `csep-data`. Keep secret values in shell variables; do not enable shell tracing or print them.

   ```sh
   MASTER_SECRET_ARN=$(aws cloudformation describe-stacks --stack-name csep-data \
     --query "Stacks[0].Outputs[?OutputKey=='DBSecretArn'].OutputValue | [0]" --output text)
   APP_SECRET_ARN=$(aws cloudformation describe-stacks --stack-name csep-data \
     --query "Stacks[0].Outputs[?OutputKey=='DBAppSecretArn'].OutputValue | [0]" --output text)
   MASTER_JSON=$(aws secretsmanager get-secret-value \
     --secret-id "$MASTER_SECRET_ARN" --query SecretString --output text)
   DB_USER=$(printf '%s' "$MASTER_JSON" | jq -r '.username')
   export PGPASSWORD=$(printf '%s' "$MASTER_JSON" | jq -r '.password')
   export CSEP_APP_PASSWORD=$(aws secretsmanager get-secret-value \
     --secret-id "$APP_SECRET_ARN" --query SecretString --output text | jq -r '.password')

   psql "host=127.0.0.1 port=15432 dbname=csep user=$DB_USER sslmode=require" \
     -v ON_ERROR_STOP=1 -f db/schema.sql
   psql "host=127.0.0.1 port=15432 dbname=csep user=$DB_USER sslmode=require" \
     -v ON_ERROR_STOP=1 -f infra/bootstrap-app-user.sql

   unset MASTER_JSON DB_USER PGPASSWORD CSEP_APP_PASSWORD
   ```

   The master secret provides the bootstrap credentials, and the app secret provides the password assigned to `csep_app`. The app role receives CRUD on the campaign/data tables, but only SELECT and INSERT on `audit_logs`; future tables default to SELECT/INSERT and require explicit grants for additional privileges. `db/schema.sql` drops and recreates tables, so apply it only to a new database or after an approved backup.
5. Update `csep-data` with the same parameter values and `BootstrapSecurityGroupId=` to remove the temporary cluster ingress:

   ```sh
   aws cloudformation deploy \
     --stack-name csep-data \
     --template-file infra/data.yaml \
     --capabilities CAPABILITY_NAMED_IAM \
     --parameter-overrides \
       EnvironmentName=dev VpcId=<vpc-id> VpcCidrBlock=<10.x.0.0/16> \
       SubnetIds=<subnet-a>,<subnet-b> MasterDbUsername=csepadmin DbName=csep \
       MinACU=2 MaxACU=8 DeletionProtection=false BootstrapSecurityGroupId=
   ```

   Stop the SSM session, terminate the EC2 instance, and delete its temporary security group. The Proxy is configured only with the `csep_app` secret; the master secret is not available to the Proxy or API Lambda.

### 3b. csep-vpc-endpoints

VPC-attached Lambdas do not receive public IPv4 addresses even in default VPC subnets, so outbound HTTPS calls to AWS service endpoints time out without a NAT Gateway or PrivateLink Interface Endpoints. `csep-vpc-endpoints` provisions Interface Endpoints (`scheduler`, `lambda`, `sqs`, `email` for the SES HTTPS API, and `secretsmanager` for the unsubscribe signing key) with `PrivateDnsEnabled: true` so the existing AWS SDK clients route over private TCP 443 inside the VPC with zero backend code changes and without exposing RDS publicly (`PubliclyAccessible: false`).

Deploy on demand (single subnet in `dev` to halve AWS Free-Plan hourly charges; multi-AZ subnets in `staging`/`prod` for high availability):

```sh
aws cloudformation deploy \
  --region ap-southeast-2 \
  --stack-name csep-vpc-endpoints \
  --template-file infra/vpc-endpoints.yaml \
  --parameter-overrides \
    EnvironmentName=dev \
    VpcId=<vpc-id> \
    VpcCidrBlock=172.31.0.0/16 \
    SubnetIds=<single-subnet-for-dev>
```

Because Interface Endpoints bill per endpoint-hour, delete the stack between development or demo sessions (other stacks have no hard `Fn::ImportValue` dependency on it, so deletion is non-disruptive):

```sh
aws cloudformation delete-stack \
  --region ap-southeast-2 \
  --stack-name csep-vpc-endpoints
```

### 4. csep-dispatcher

Upload the Dispatcher Lambda package to S3, then deploy the dispatch
resources. No Worker or SES resources are created by this stack.

```sh
aws cloudformation deploy \
  --stack-name csep-dispatcher \
  --template-file infra/dispatcher.yaml \
  --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides \
    EnvironmentName=dev \
    DispatcherArtifactKey=<dispatcher-key> \
    SubnetIds=<subnet-a>,<subnet-b> \
    VpcId=<vpc-id>
```

The Lambda bundle is read from the `csep-artifact` bucket export, so only the
key varies per deploy. The template creates the send queue and DLQ, and the
EventBridge Scheduler group and invocation role. Per-campaign schedules are created when scheduling
is wired into the API; other stacks can import the exported Dispatcher ARN,
queue values, and Scheduler values.

### 4b. csep-ses

Deploy before `csep-feedback` and `csep-api`. The template creates
the SES configuration set, the SNS topic that receives SES events, and a
configuration-set event destination for `send`, `delivery`, `bounce`, and
`complaint`. `csep-feedback` subscribes to the exported topic ARN; `csep-api`
imports `csep-ses-ConfigurationSetName` for the Worker Lambda.

```sh
aws cloudformation deploy \
  --stack-name csep-ses \
  --template-file infra/ses.yaml \
  --parameter-overrides EnvironmentName=dev
```

The stack does **not** create or verify the sending domain identity. Verify
`emailsupport.id.vn` in SES (region `ap-southeast-2`) before sending real mail;
tracked in #105. Until then the Worker's `ses:SendEmail` call fails with
`MessageRejected`, which is classified as permanent and recorded on the email
log rather than retried.

### 5. csep-feedback

Deploy this stack after `csep-data` has been bootstrapped and the separate
email-sending stack has created its SNS topic. Pass that topic's ARN as
`SnsTopicArn`; this template creates the SQS subscription and queue policy,
then consumes SNS-wrapped SES events with the EventHandler bundle.
Build it from `backend/` with `npm run build:event-handler`, then archive the
contents of `dist/event-handler/` at the package root before uploading the
bundle represented by `ArtifactKey`. The queue event source enables partial
batch response reporting so failed records alone are retried.

```sh
aws cloudformation deploy \
  --stack-name csep-feedback \
  --template-file infra/feedback.yaml \
  --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides \
    EnvironmentName=dev \
    ArtifactKey=<key> \
    SnsTopicArn=<sns-topic-arn> \
    SubnetIds=<subnet-a>,<subnet-b> \
    VpcId=<vpc-id>
```

### 6. csep-api

```sh
# Package the backend bundle first (built dist uploaded to the artifact bucket), then
# stage the template through S3 (infra/api.yaml exceeds the 51,200-byte inline limit):
aws cloudformation deploy \
  --stack-name csep-api \
  --template-file infra/api.yaml \
  --s3-bucket <artifact-bucket-name> \
  --s3-prefix cfn-templates \
  --capabilities CAPABILITY_NAMED_IAM \
  --parameter-overrides \
    EnvironmentName=dev \
    ArtifactKey=<key> \
    WorkerArtifactKey=<worker-key> \
    SubnetIds=<subnet-a>,<subnet-b> \
    VpcId=<vpc-id> \
    FrontendOrigin=https://<distribution-domain> \
    SesVerifiedDomain=emailsupport.id.vn \
    SesFromEmail=noreply@emailsupport.id.vn
```

`csep-api` imports the Cognito client ID and issuer, the database endpoint, name, and username, the artifact bucket name, the Dispatcher Lambda ARN, and the `csep-ses` configuration-set name. Deploy `csep-dispatcher` and `csep-ses` first. The API `/send` function invokes the Dispatcher ARN asynchronously; the Worker Lambda (also in this stack) consumes the send queue, renders the template, and calls SES. Its `rds-db:connect` grant is scoped to the RDS Proxy resource ID and the exact database user `csep_app`; the Lambda has no Secrets Manager permission or database password.

`WorkerArtifactKey` is required: `backend/scripts/package.mjs` produces `worker.zip`, and the deploy fails at the template-parameter step if the key is missing. `backend/scripts/package.mjs` builds four bundles (`api.zip`, `dispatcher.zip`, `events.zip`, `worker.zip`); the release workflow publishes them together.

The same stack creates the unsubscribe signing secret (`csep-unsubscribe-signing-secret-dev`) and the public `GET|POST /v1/public/unsubscribe` route with `AuthorizationType: NONE`. The Worker reads the secret through `UNSUBSCRIBE_SECRET_ARN` and embeds a 90-day signed link plus RFC 8058 `List-Unsubscribe` headers in every campaign email; see `docs/api-contract.md` §2.7. The public Lambda reuses `api.zip`, so no extra artifact key is needed.

### 7. csep-observability

Deploy after `csep-api` and `csep-dispatcher` exist: the alarms read the API
ID and the send queue names, and the SNS topic needs a confirmed subscription.

```sh
aws cloudformation deploy \
  --stack-name csep-observability \
  --template-file infra/observability.yaml \
  --parameter-overrides \
    EnvironmentName=dev \
    ManagerEmail=<manager-email> \
    ApiId=<api-id> \
    MainQueueName=csep-send-queue-dev \
    DeadLetterQueueName=csep-send-dlq-dev
```

## GitHub OIDC deploy role (one-time, account-level)

`infra/github-oidc.yaml` replaces long-lived access keys for the deploy workflow. It is not part of the application deploy order: deploy it once per account, then give the workflow the role ARN.

```sh
aws cloudformation deploy \
  --stack-name csep-github-oidc \
  --template-file infra/github-oidc.yaml \
  --capabilities CAPABILITY_IAM CAPABILITY_NAMED_IAM \
  --parameter-overrides \
    EnvironmentName=dev \
    GitHubOrg=swinburne-group8-cos40005 \
    GitHubRepo=aws-customer-support-email-campaign
```

- **Trust:** `sts:AssumeRoleWithWebIdentity` from `token.actions.githubusercontent.com`, with `aud = sts.amazonaws.com` and `sub` pinned to this repository's `dev` environment. Both subject formats are accepted: `repo:<org>/<repo>:environment:dev` and GitHub's immutable format `repo:<org>@<owner-id>/<repo>@<repo-id>:environment:dev`, which repositories created after 2026-07-15 always use. A job that is not running in the `dev` GitHub environment cannot assume the role, even from this repository.
- **Permissions:** `PowerUserAccess` covers every service the `csep-*` stacks create (CloudFormation, S3, Cognito, RDS, EC2, Lambda, SQS/SNS, Scheduler, API Gateway, CloudFront, Logs, CloudWatch, SES) while excluding IAM and Organizations. An inline policy adds only the IAM actions CloudFormation needs to manage the stacks' own roles, scoped to `role/csep-*`, plus service-linked roles for RDS, CloudFront and API Gateway. A `Deny` on `role/csep-github-*` stops the workflow from modifying the deploy role itself.
- **Outputs:** `csep-github-oidc-DeployRoleArn-dev` is the value for the `AWS_DEPLOY_ROLE_ARN` repository variable used by the deploy workflow; `csep-github-oidc-ProviderArn-dev` identifies the provider.

Tighten `PowerUserAccess` to an explicit service/action list once the deploy workflow has run against every stack.

## Automated dev deploy (GitHub Actions)

`.github/workflows/deploy-dev.yml` deploys one release tag to `dev`. It is manual-only for now; enable `push` on `main` once the path has run cleanly a few times.

1. `workflow_dispatch` with an optional `tag` input (empty = latest release).
2. The job runs in the `dev` environment, so a required reviewer approves before any credential is issued.
3. `aws-actions/configure-aws-credentials` assumes `csep-github-deploy-dev` through OIDC (`id-token: write`).
4. The release assets are downloaded, checked against `SHA256SUMS`, uploaded to `s3://<artifact-bucket>/releases/<tag>/`, and passed to `scripts/deploy-dev.sh` as `ARTIFACT_KEY`, `DISPATCHER_ARTIFACT_KEY`, `EVENT_HANDLER_ARTIFACT_KEY` (and `WORKER_ARTIFACT_KEY` when the release contains it).
5. `API_ID` is read from the existing `csep-observability` stack (falling back to `apigatewayv2 get-apis`), and `SNS_TOPIC_ARN` from `csep-feedback`, so they are not duplicated as variables.
6. The script prints every stack status and the job fails when a stack it deployed is not complete.
7. The same job builds the frontend with the values in the `csep-api` `FrontendConfig` output, syncs `frontend/dist` to the `csep-cloudfront` bucket (`--delete`, fingerprinted assets immutable, `index.html` no-cache), invalidates `/*` on the distribution and waits for the invalidation. One environment approval covers both halves, and the frontend cannot be published ahead of the API it points at.
8. `scripts/smoke-test.sh` verifies the eight core `csep-*` stacks, `GET /v1/health` (including the release tag), the auth boundary (`/v1/campaigns` without a token → `401`), the CloudFront SPA shell and its hashed asset, the four SQS queues and the SES event destination. It fails the job on any mismatch; run it locally after a manual deploy with `EXPECTED_VERSION=<tag> ./scripts/smoke-test.sh`.

Repository configuration used by the workflow:

| Name | Kind | Value |
| :--- | :--- | :--- |
| `AWS_REGION` | variable | `ap-southeast-2` |
| `AWS_DEPLOY_ROLE_ARN` | variable | `csep-github-oidc` `DeployRoleArn` output |
| `VPC_ID` | variable | dev VPC |
| `SUBNET_IDS` | variable | comma-separated dev subnets |
| `MANAGER_EMAIL` | `dev` environment secret | alarm recipient; kept out of public variables |

Trigger and roll back:

```sh
gh workflow run deploy-dev                          # latest release
gh workflow run deploy-dev -f tag=v2026.11.30-abc1234
gh run watch
```

Rolling back is running the same workflow with an older tag; no image rebuild and no branch checkout is involved.

## Design notes

- **IAM auth at the Proxy (`IAMAuth: REQUIRED`, `RequireTLS: true`):** the Lambda signs a short-lived IAM token as `csep_app`; the backend connect layer must generate a token per connection and set `ssl: 'require'` in the `pg` config. Local development remains plain `DATABASE_URL` to local Postgres (D3).
- **Separate managed credentials:** Aurora's generated master secret is only for administrative bootstrap. A distinct generated app-user secret is the only secret exposed to the Proxy. The Lambda role cannot read either secret and cannot connect as master.
- **Temporary bootstrap access:** direct cluster ingress is added only for the supplied SSM host security group and is removed by clearing `BootstrapSecurityGroupId`. No bastion resource or permanent direct-access rule is created.
- **Deletion protection:** default `false` so a broken demo stack can be torn down cleanly (ADR-0004 cost control). Set `true` on any stack the graded demo depends on.
