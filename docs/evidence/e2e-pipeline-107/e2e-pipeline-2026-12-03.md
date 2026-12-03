# E2E pipeline verification — issue #107

Live end-to-end run of the campaign pipeline through the deployed dev
environment (CloudFront → API Gateway → Lambda → RDS → SQS → SES → SNS → SQS →
event handler), executed from the browser UI plus API checks.

- Date: 2026-12-03 (Asia/Saigon, UTC+7)
- Test window: 18:24–18:32 UTC+7 (11:24–11:32 UTC)
- Account/region: `009908806642` / `ap-southeast-2`
- Frontend: <https://d3mx4944as6vb5.cloudfront.net/>
- API: <https://w0ulyh9mjc.execute-api.ap-southeast-2.amazonaws.com>
- Frontend release: `v2026.12.02-5c0aff9`
- SES configuration set: `csep-ses-config-dev`
  (`SEND`, `DELIVERY`, `BOUNCE`, `COMPLAINT` → SNS → SQS feedback queue)

## Test data

| Artifact | Identifier |
| --- | --- |
| Recipient customer | `8f646195-8c83-4ead-9034-a27fc072653a` (`caovietanh2799+e2e@gmail.com`) |
| Template | `83eeb1e0-53dc-4c2a-83b0-0bc054dc294f` (`E2E Pipeline Test`) |
| Segment | `b5896653-3da6-455a-8cd0-f92d4b9135d8` (`E2E Pipeline Segment`, 1 member) |
| Scheduled-then-cancelled campaign | `4d76b265-2ded-4d00-8b0f-25e963d71d4e` (`E2E Pipeline Campaign`) |
| Sent campaign | `b5bef641-34f3-4106-a5d5-b4a208c3da61` (`E2E Pipeline Send`) |
| SES message ID | `010801a23babdb4f-11ca83af-dee9-4ebb-8915-01271b3c7a15-000000` |
| Email log row | `80a53df7-b0f9-40b2-aa3c-38b3c261c0f5` |

## Flow and results

### 1. Campaign scheduling and cancellation

Campaign `4d76b265…` was created as a draft, scheduled for
`2026-12-03T12:00:00.000Z` (19:00 UTC+7) and cancelled 13 seconds later, well
before the dispatch time.

```text
statusHistory
  draft      2026-12-03T11:28:58.630Z  user
  scheduled  2026-12-03T11:29:42.079Z  user
  cancelled  2026-12-03T11:29:55.510Z  user

counts: sent 0, delivered 0, bounced 0, complained 0, failed 0, pending 0
logs:   []
```

No email log row was created for the cancelled campaign, so cancellation
prevented the dispatch as intended.

### 2. Immediate send

Campaign `b5bef641…` was sent immediately at 18:30 UTC+7. It moved
`draft → sending → completed` within three seconds:

```text
draft      2026-12-03T11:30:17.102Z  user
sending    2026-12-03T11:30:43.879Z  user
completed  2026-12-03T11:30:46.330Z  system
```

Dispatcher (`/aws/lambda/csep-dispatcher-dev`):

```text
2026-12-03T11:30:45.856Z INFO Dispatcher audience resolved {
  campaignId: 'b5bef641-34f3-4106-a5d5-b4a208c3da61',
  totalSegmentRecipients: 1,
  suppressedRecipients: 0,
  cooldownSkippedRecipients: 0,
  eligibleRecipients: 1,
  cooldownHours: 24
}
2026-12-03T11:30:46.339Z INFO Dispatcher campaign completed {
  campaignId: 'b5bef641-34f3-4106-a5d5-b4a208c3da61',
  totalSegmentRecipients: 1,
  suppressedRecipients: 0,
  cooldownSkippedRecipients: 0,
  eligibleRecipients: 1,
  enqueuedRecipients: 1
}
```

Worker (`/aws/lambda/csep-worker-dev`) ran once (SES send) and the event handler
(`/aws/lambda/csep-event-handler-dev`) ran twice (SES `SEND` and `DELIVERY`
events), with zero Lambda errors:

```text
send-campaign  errors=0
dispatcher     errors=0
worker         errors=0
event-handler  errors=0
```

Delivery log (`GET /v1/campaigns/{id}/logs`):

```json
{
  "recipientEmail": "caovietanh2799+e2e@gmail.com",
  "sendStatus": "delivered",
  "sesMessageId": "010801a23babdb4f-11ca83af-dee9-4ebb-8915-01271b3c7a15-000000",
  "attemptCount": 1
}
```

Campaign statistics (`GET /v1/campaigns/{id}/stats`):

```json
{
  "status": "completed",
  "counts": { "sent": 1, "delivered": 1, "bounced": 0, "complained": 0, "failed": 0, "pending": 0 },
  "rates": { "delivery": 1, "bounce": 0, "complaint": 0 },
  "alerts": { "bounce": "ok", "complaint": "ok" }
}
```

### 3. Unsubscribe

An unsubscribe token was signed with the dev HMAC secret
(`csep-unsubscribe-signing-secret-dev`) for the recipient and the sent campaign,
then redeemed against the public endpoint.

```text
GET /v1/public/unsubscribe?token=…
200 {"status":"unsubscribed","alreadyUnsubscribed":false}

GET /v1/public/unsubscribe?token=…   (repeat)
200 {"status":"unsubscribed","alreadyUnsubscribed":true}

GET /v1/customers/8f646195…/preferences
200 {
  "isOptedOut": true,
  "reason": "customer_requested",
  "suppressedAt": "2026-12-03T11:32:21.156Z"
}
```

The audit trail recorded the opt-out with the campaign reference:

```json
{
  "userId": "customer:public-unsubscribe",
  "action": "opt_out",
  "entityType": "customer_preference",
  "changes": {
    "method": "GET",
    "reason": "customer_requested",
    "source": "public_unsubscribe_link",
    "campaign_id": "b5bef641-34f3-4106-a5d5-b4a208c3da61"
  }
}
```

The browser confirmation page is captured in
[04-unsubscribe-confirmation.jpeg](04-unsubscribe-confirmation.jpeg).

### 4. Error budget during the run

`AWS/ApiGateway` metric `5xx` for API `w0ulyh9mjc`, one-minute periods:

```text
18:24 → 0   18:27 → 0   18:30 → 0
18:25 → 0   18:28 → 0   18:31 → 0
18:26 → 0   18:29 → 0   18:32 → 0
```

The E2E window had zero 5xx responses. Between 18:13 and 18:23 the metric shows
5xx from `503 database unavailable` (`Connection terminated due to connection
timeout`, `ECONNREFUSED …:5432`) while RDS `csep-postgres-dev` was still starting
and `configuring-enhanced-monitoring`. Those requests predate the test and are
the expected fail-closed behaviour for a stopped database, not a pipeline
regression.

## Screenshots

- [01-delivery-logs.jpeg](01-delivery-logs.jpeg) — campaign list, cancelled and
  completed campaigns, delivery log with SES message ID.
- [02-campaign-statistics.jpeg](02-campaign-statistics.jpeg) — sent 1, delivered 1,
  100% delivery rate, status history.
- [03-audit-logs.jpeg](03-audit-logs.jpeg) — `CREATE`/`UPDATE`/`SCHEDULE`/`CANCEL`/
  `SEND`/`OPT_OUT` records for the run.
- [04-unsubscribe-confirmation.jpeg](04-unsubscribe-confirmation.jpeg) — public
  unsubscribe confirmation page.

## Cleanup

| Item | Result |
| --- | --- |
| Recipient customer | Deleted (`204`) |
| Cognito test user `caovietanh2799+e2e-admin@gmail.com` | Deleted |
| SQS `csep-send-queue-dev`, `csep-send-dlq-dev` | 0 messages |
| SQS `csep-feedback-queue-dev`, `csep-feedback-dlq-dev` | 0 messages |
| RDS `csep-postgres-dev` | Stopped after the run (`scripts/dev-db.sh stop`) |
| Campaigns / segment / template | Retained — the API only allows deleting `draft` campaigns, and the segment/template are still referenced by the two test campaigns. They stay as dev fixtures, matching earlier dev test data. |
