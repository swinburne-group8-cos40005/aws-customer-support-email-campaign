import type { SQSEvent } from 'aws-lambda';
import type { DatabaseSession } from '#db/connection';
import type { WorkerEmailLogRow } from '#repositories/worker.repository';
import type { WorkerDependencies } from '#services/worker.service';

import { processWorkerBatch, processWorkerJob, createUnsubscribeUrl } from '#services/worker.service';
import { clearCachedUnsubscribeSecret } from '#config/unsubscribe-secret';
import { verifyUnsubscribeToken } from '#utils/unsubscribe-token';

const CAMPAIGN_ID = '11111111-1111-4111-8111-111111111111';
const EMAIL_LOG_ID = '22222222-2222-4222-8222-222222222222';
const CUSTOMER_ID = '33333333-3333-4333-8333-333333333333';
const TEMPLATE_ID = '44444444-4444-4444-8444-444444444444';

const baseJob = {
    campaignId: CAMPAIGN_ID,
    emailLogId: EMAIL_LOG_ID,
    customerId: CUSTOMER_ID,
    recipientEmail: 'alice@example.com',
    templateId: TEMPLATE_ID,
    idempotencyKey: 'abc123-idempotency',
};

const fakeSession = {} as DatabaseSession;

const buildEmailLogRow = (
    overrides: Partial<WorkerEmailLogRow> = {},
): WorkerEmailLogRow => ({
    email_log_id: EMAIL_LOG_ID,
    campaign_id: CAMPAIGN_ID,
    customer_id: CUSTOMER_ID,
    recipient_email: 'alice@example.com',
    send_status: 'queued',
    ses_message_id: null,
    idempotency_key: 'abc123-idempotency',
    attempt_count: 0,
    ...overrides,
});

const buildDeps = (
    overrides: Partial<WorkerDependencies> = {},
): WorkerDependencies => ({
    withEmailSendLock: jest.fn(
        (
            _campaignId: string,
            _customerId: string,
            operation: (session: DatabaseSession) => Promise<unknown>,
        ) => operation(fakeSession),
    ) as unknown as WorkerDependencies['withEmailSendLock'],
    findEmailLogById: jest.fn(async () => buildEmailLogRow()),
    hasAlreadySentForCampaignCustomer: jest.fn(async () => false),
    findSuppressionReason: jest.fn(async () => null),
    loadWorkerJobContext: jest.fn(async () => ({
        campaignStatus: 'sending',
        template: {
            templateId: TEMPLATE_ID,
            subjectTemplate: 'Hello {{first_name}} from {{company}}\n',
            bodyText: 'Hi {{first_name}}, tier={{tier}}, missing={{unknown}}',
            bodyHtml: '<p>Hi {{first_name}} at {{company}}</p>',
        },
        customer: {
            customerId: CUSTOMER_ID,
            email: 'alice@example.com',
            firstName: 'Alice',
            attributes: { company: 'Acme <Support> & Co', tier: 'gold' },
        },
    })),
    markEmailLogSent: jest.fn(async () => undefined),
    markEmailLogPermanentFailure: jest.fn(async () => undefined),
    recordEmailLogTransientAttempt: jest.fn(async () => undefined),
    sendEmailViaSes: jest.fn(async () => ({ messageId: 'ses-msg-001' })),
    isPermanentSesError: jest.fn(() => false),
    createUnsubscribeUrl: jest.fn(async () => undefined),
    ...overrides,
});

describe('worker.service', () => {
    it('renders placeholders safely, sends via SES, and persists ses_message_id on happy path', async () => {
        const deps = buildDeps();

        const outcome = await processWorkerJob(baseJob, deps);

        expect(outcome).toEqual({ status: 'sent', sesMessageId: 'ses-msg-001' });
        expect(deps.sendEmailViaSes).toHaveBeenCalledWith({
            to: 'alice@example.com',
            subject: 'Hello Alice from Acme <Support> & Co',
            bodyText: 'Hi Alice, tier=gold, missing=',
            bodyHtml: '<p>Hi Alice at Acme &lt;Support&gt; &amp; Co</p>',
            campaignId: CAMPAIGN_ID,
            emailLogId: EMAIL_LOG_ID,
        });
        expect(deps.markEmailLogSent).toHaveBeenCalledWith(
            EMAIL_LOG_ID,
            'ses-msg-001',
            fakeSession,
        );
    });

    it('skips SES send and marks log failed when recipient is suppressed', async () => {
        const deps = buildDeps({
            findSuppressionReason: jest.fn(async () => 'manual_opt_out'),
        });

        const outcome = await processWorkerJob(baseJob, deps);

        expect(outcome).toEqual({
            status: 'skipped_suppressed',
            reason: 'manual_opt_out',
        });
        expect(deps.sendEmailViaSes).not.toHaveBeenCalled();
        expect(deps.markEmailLogPermanentFailure).toHaveBeenCalledWith(
            EMAIL_LOG_ID,
            'Suppressed: manual_opt_out',
            false,
            fakeSession,
        );
    });

    it('skips SES send when (campaign_id, customer_id) was already sent', async () => {
        const deps = buildDeps({
            hasAlreadySentForCampaignCustomer: jest.fn(async () => true),
        });

        const outcome = await processWorkerJob(baseJob, deps);

        expect(outcome).toEqual({ status: 'skipped_duplicate' });
        expect(deps.sendEmailViaSes).not.toHaveBeenCalled();
        expect(deps.markEmailLogSent).not.toHaveBeenCalled();
    });

    it('marks permanent SES error as failed without failing the SQS batch item', async () => {
        const rejectedError = Object.assign(new Error('Email address is not verified'), {
            name: 'MessageRejected',
        });
        const deps = buildDeps({
            sendEmailViaSes: jest.fn(async () => {
                throw rejectedError;
            }),
            isPermanentSesError: jest.fn(() => true),
        });

        const event = {
            Records: [{ messageId: 'sqs-perm-1', body: JSON.stringify(baseJob) }],
        } as unknown as SQSEvent;

        const response = await processWorkerBatch(event, deps);

        expect(response.batchItemFailures).toEqual([]);
        expect(deps.markEmailLogPermanentFailure).toHaveBeenCalledWith(
            EMAIL_LOG_ID,
            'Email address is not verified',
            true,
            fakeSession,
        );
    });

    it('returns only failed messageIds in batchItemFailures on transient SES throttling', async () => {
        const throttlingError = Object.assign(new Error('Maximum sending rate exceeded'), {
            name: 'Throttling',
        });
        const deps = buildDeps({
            sendEmailViaSes: jest
                .fn()
                .mockResolvedValueOnce({ messageId: 'ses-ok-1' })
                .mockRejectedValueOnce(throttlingError),
            isPermanentSesError: jest.fn(() => false),
        });

        const secondLogId = '55555555-5555-4555-8555-555555555555';
        const event = {
            Records: [
                { messageId: 'sqs-1', body: JSON.stringify(baseJob) },
                {
                    messageId: 'sqs-2',
                    body: JSON.stringify({ ...baseJob, emailLogId: secondLogId }),
                },
            ],
        } as unknown as SQSEvent;

        const response = await processWorkerBatch(event, deps);

        expect(response.batchItemFailures).toEqual([{ itemIdentifier: 'sqs-2' }]);
        expect(deps.markEmailLogSent).toHaveBeenCalledTimes(1);
        expect(deps.recordEmailLogTransientAttempt).toHaveBeenCalledWith(
            secondLogId,
            'Maximum sending rate exceeded',
            fakeSession,
        );
    });
});
describe('worker.service guards', () => {
    it('fails permanently when the email log row does not exist', async () => {
        const deps = buildDeps({ findEmailLogById: jest.fn(async () => null) });

        const outcome = await processWorkerJob(baseJob, deps);

        expect(outcome).toEqual({
            status: 'failed_permanent',
            reason: `Email log ${EMAIL_LOG_ID} not found`,
        });
        expect(deps.sendEmailViaSes).not.toHaveBeenCalled();
        expect(deps.markEmailLogPermanentFailure).not.toHaveBeenCalled();
    });

    it.each(['sent', 'delivered', 'bounced', 'complained'] as const)(
        'skips a log already in terminal status %s',
        async (sendStatus) => {
            const deps = buildDeps({
                findEmailLogById: jest.fn(async () =>
                    buildEmailLogRow({ send_status: sendStatus }),
                ),
            });

            await expect(processWorkerJob(baseJob, deps)).resolves.toEqual({
                status: 'skipped_duplicate',
            });
            expect(deps.sendEmailViaSes).not.toHaveBeenCalled();
        },
    );

    it('skips a log that already carries a SES message id', async () => {
        const deps = buildDeps({
            findEmailLogById: jest.fn(async () =>
                buildEmailLogRow({ ses_message_id: 'ses-from-a-previous-attempt' }),
            ),
        });

        await expect(processWorkerJob(baseJob, deps)).resolves.toEqual({
            status: 'skipped_duplicate',
        });
        expect(deps.sendEmailViaSes).not.toHaveBeenCalled();
    });

    it('does not resend a log already marked failed', async () => {
        const deps = buildDeps({
            findEmailLogById: jest.fn(async () =>
                buildEmailLogRow({ send_status: 'failed', attempt_count: 2 }),
            ),
        });

        await expect(processWorkerJob(baseJob, deps)).resolves.toEqual({
            status: 'failed_permanent',
            reason: 'Email log already marked permanently failed',
        });
        expect(deps.sendEmailViaSes).not.toHaveBeenCalled();
    });

    it('marks the log failed when the campaign or template no longer exists', async () => {
        const deps = buildDeps({
            loadWorkerJobContext: jest.fn(async () => null),
        });

        await expect(processWorkerJob(baseJob, deps)).resolves.toEqual({
            status: 'failed_permanent',
            reason: 'Campaign or template not found',
        });
        expect(deps.markEmailLogPermanentFailure).toHaveBeenCalledWith(
            EMAIL_LOG_ID,
            'Campaign or template not found',
            false,
            fakeSession,
        );
        expect(deps.sendEmailViaSes).not.toHaveBeenCalled();
    });

    it('marks the log failed when the campaign was cancelled before the send', async () => {
        const deps = buildDeps({
            loadWorkerJobContext: jest.fn(async () => ({
                campaignStatus: 'cancelled',
                template: {
                    templateId: TEMPLATE_ID,
                    subjectTemplate: 'Hello',
                    bodyText: null,
                    bodyHtml: null,
                },
                customer: null,
            })),
        });

        await expect(processWorkerJob(baseJob, deps)).resolves.toEqual({
            status: 'skipped_cancelled',
        });
        expect(deps.markEmailLogPermanentFailure).toHaveBeenCalledWith(
            EMAIL_LOG_ID,
            'Campaign cancelled before send',
            false,
            fakeSession,
        );
        expect(deps.sendEmailViaSes).not.toHaveBeenCalled();
    });

    it('renders from the job recipient when the customer row is missing', async () => {
        const deps = buildDeps({
            loadWorkerJobContext: jest.fn(async () => ({
                campaignStatus: 'sending',
                template: {
                    templateId: TEMPLATE_ID,
                    subjectTemplate: 'Hi {{first_name}}',
                    bodyText: 'for {{email}}',
                    bodyHtml: null,
                },
                customer: null,
            })),
        });

        await processWorkerJob(baseJob, deps);

        expect(deps.findSuppressionReason).toHaveBeenCalledWith(
            ['alice@example.com'],
            fakeSession,
        );
        expect(deps.sendEmailViaSes).toHaveBeenCalledWith(
            expect.objectContaining({
                to: 'alice@example.com',
                subject: 'Hi',
                bodyText: 'for alice@example.com',
            }),
        );
    });

    it('rethrows an unknown thrown value after recording the attempt', async () => {
        const deps = buildDeps({
            sendEmailViaSes: jest.fn(async () => {
                throw 'socket hang up';
            }),
            isPermanentSesError: jest.fn(() => false),
        });

        await expect(processWorkerJob(baseJob, deps)).rejects.toBe('socket hang up');
        expect(deps.recordEmailLogTransientAttempt).toHaveBeenCalledWith(
            EMAIL_LOG_ID,
            'socket hang up',
            fakeSession,
        );
    });

    it.each([
        ['invalid JSON', '{not-json'],
        ['schema-invalid job', JSON.stringify({ campaignId: 'not-a-uuid' })],
    ])('returns %s records for retry without touching the database', async (_label, body) => {
        const deps = buildDeps();
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

        const response = await processWorkerBatch(
            { Records: [{ messageId: 'sqs-bad', body }] } as unknown as SQSEvent,
            deps,
        );

        expect(response.batchItemFailures).toEqual([{ itemIdentifier: 'sqs-bad' }]);
        expect(deps.withEmailSendLock).not.toHaveBeenCalled();
        consoleError.mockRestore();
    });
});

describe('worker unsubscribe links', () => {
    afterEach(() => {
        delete process.env.PUBLIC_API_BASE_URL;
        delete process.env.UNSUBSCRIBE_SIGNING_SECRET;
        clearCachedUnsubscribeSecret();
    });

    it('appends the one-click footer and passes the URL to SES', async () => {
        const unsubscribeUrl =
            'https://api.example.com/v1/public/unsubscribe?token=signed-token';
        const deps = buildDeps({
            createUnsubscribeUrl: jest.fn(async () => unsubscribeUrl),
        });

        await processWorkerJob(baseJob, deps);

        expect(deps.sendEmailViaSes).toHaveBeenCalledWith(
            expect.objectContaining({
                unsubscribeUrl,
                bodyText: expect.stringContaining(
                    'To unsubscribe from future campaign emails',
                ),
                bodyHtml: expect.stringContaining('Unsubscribe in one click'),
            }),
        );
    });

    it('returns undefined when PUBLIC_API_BASE_URL is not configured', async () => {
        await expect(
            createUnsubscribeUrl(CUSTOMER_ID, CAMPAIGN_ID),
        ).resolves.toBeUndefined();
    });

    it('builds a signed URL that verifies against the configured secret', async () => {
        const secret = 'test-signing-secret-1234567890';
        process.env.PUBLIC_API_BASE_URL = 'https://api.example.com/';
        process.env.UNSUBSCRIBE_SIGNING_SECRET = secret;

        const url = await createUnsubscribeUrl(CUSTOMER_ID, CAMPAIGN_ID);

        expect(url).toMatch(
            /^https:\/\/api\.example\.com\/v1\/public\/unsubscribe\?token=/,
        );
        const token = new URL(url ?? '').searchParams.get('token') ?? '';
        expect(verifyUnsubscribeToken(token, secret)).toMatchObject({
            customerId: CUSTOMER_ID,
            campaignId: CAMPAIGN_ID,
        });
    });
});
