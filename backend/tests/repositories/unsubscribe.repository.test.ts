import type { Queryable } from '#db/connection';

import { runInTransaction } from '#db/connection';
import { suppressCustomerByUnsubscribeLink } from '#repositories/unsubscribe.repository';

jest.mock('#db/connection', () => ({
    runInTransaction: jest.fn(),
}));

const CUSTOMER_ID = '33333333-3333-4333-8333-333333333333';
const CAMPAIGN_ID = '11111111-1111-4111-8111-111111111111';

const mockedRunInTransaction = runInTransaction as jest.MockedFunction<
    typeof runInTransaction
>;

const buildTx = (...results: Array<{ rows: unknown[] }>): Queryable => {
    const query = jest.fn();
    for (const result of results) {
        query.mockResolvedValueOnce({ ...result, rowCount: result.rows.length });
    }
    return { query } as unknown as Queryable;
};

const runWith = (tx: Queryable): void => {
    mockedRunInTransaction.mockImplementation(async (fn) => fn(tx));
};

beforeEach(() => {
    jest.clearAllMocks();
});

describe('suppressCustomerByUnsubscribeLink', () => {
    it('reports not found without writing when the customer does not exist', async () => {
        const tx = buildTx({ rows: [] });
        runWith(tx);

        await expect(
            suppressCustomerByUnsubscribeLink({
                customerId: CUSTOMER_ID,
                campaignId: CAMPAIGN_ID,
                method: 'GET',
            }),
        ).resolves.toEqual({ found: false, alreadyUnsubscribed: false });

        expect(tx.query).toHaveBeenCalledTimes(1);
    });

    it('normalizes the address and writes a suppression plus audit row on first click', async () => {
        const tx = buildTx(
            { rows: [{ customer_id: CUSTOMER_ID, email: '  Alice@Example.COM ' }] },
            { rows: [{ email_normalized: 'alice@example.com' }] },
            { rows: [] },
        );
        runWith(tx);

        await expect(
            suppressCustomerByUnsubscribeLink({
                customerId: CUSTOMER_ID,
                campaignId: CAMPAIGN_ID,
                method: 'GET',
            }),
        ).resolves.toEqual({ found: true, alreadyUnsubscribed: false });

        const insertCall = (tx.query as jest.Mock).mock.calls[1] as [
            string,
            unknown[],
        ];
        expect(insertCall[0]).toContain('INSERT INTO email_suppressions');
        expect(insertCall[1]).toEqual(['alice@example.com']);

        const auditCall = (tx.query as jest.Mock).mock.calls[2] as [
            string,
            unknown[],
        ];
        expect(auditCall[0]).toContain('INSERT INTO audit_logs');
        expect(auditCall[1]?.[0]).toBe('customer:public-unsubscribe');
        expect(auditCall[1]?.[1]).toBe(CUSTOMER_ID);
        expect(JSON.parse(String(auditCall[1]?.[2]))).toEqual({
            source: 'public_unsubscribe_link',
            method: 'GET',
            campaign_id: CAMPAIGN_ID,
            reason: 'customer_requested',
        });
    });

    it('is idempotent and skips the audit row on a repeat click', async () => {
        const tx = buildTx(
            { rows: [{ customer_id: CUSTOMER_ID, email: 'alice@example.com' }] },
            { rows: [] },
        );
        runWith(tx);

        await expect(
            suppressCustomerByUnsubscribeLink({
                customerId: CUSTOMER_ID,
                campaignId: CAMPAIGN_ID,
                method: 'POST',
            }),
        ).resolves.toEqual({ found: true, alreadyUnsubscribed: true });

        expect(tx.query).toHaveBeenCalledTimes(2);
    });
});
