import type { SQSEvent } from 'aws-lambda';
import type { DatabaseSession } from '#db/connection';
import type { WorkerDependencies } from '#services/worker.service';

import { processWorkerBatch, processWorkerJob } from '#services/worker.service';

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
    findEmailLogById: jest.fn(async () => ({
        email_log_id: EMAIL_LOG_ID,
        campaign_id: CAMPAIGN_ID,
        customer_id: CUSTOMER_ID,
        recipient_email: 'alice@example.com',
        send_status: 'queued' as const,
        ses_message_id: null,
        idempotency_key: 'abc123-idempotency',
        attempt_count: 0,
    })),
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