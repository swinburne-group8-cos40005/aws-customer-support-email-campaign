import type { SQSEvent } from 'aws-lambda';

jest.mock('#db/connection', () => ({
    withDatabaseAdvisoryLock: jest.fn(
        async (
            _key: string,
            operation: (session: unknown) => Promise<unknown>,
        ) =>
            operation({
                query: jest.fn(async () => ({ rows: [], rowCount: 0 })),
                transaction: jest.fn(),
            }),
    ),
    runInTransaction: jest.fn(),
    runReadQuery: jest.fn(),
    getDatabasePool: jest.fn(),
}));

import { processWorkerBatch, processWorkerJob } from '#services/worker.service';

const JOB = {
    campaignId: '11111111-1111-4111-8111-111111111111',
    emailLogId: '22222222-2222-4222-8222-222222222222',
    customerId: '33333333-3333-4333-8333-333333333333',
    recipientEmail: 'alice@example.com',
    templateId: '44444444-4444-4444-8444-444444444444',
    idempotencyKey: 'abc123-idempotency',
};

describe('worker default dependencies', () => {
    it('runs processWorkerJob without injected dependencies', async () => {
        // The fake session returns no log row, so the real repository layer
        // short-circuits before any SES, template or secrets call.
        await expect(processWorkerJob(JOB)).resolves.toEqual({
            status: 'failed_permanent',
            reason: `Email log ${JOB.emailLogId} not found`,
        });
    });

    it('runs processWorkerBatch without injected dependencies', async () => {
        const response = await processWorkerBatch({
            Records: [{ messageId: 'sqs-bad', body: '{not-json' }],
        } as unknown as SQSEvent);

        expect(response.batchItemFailures).toEqual([
            { itemIdentifier: 'sqs-bad' },
        ]);
    });
});
