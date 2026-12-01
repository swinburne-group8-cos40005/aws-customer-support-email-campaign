import type { Queryable } from '#db/connection';
import { runReadQuery } from '#db/connection';

import type { CustomerDetailRow } from '#repositories/customer.repository';
import {
    countCustomerRows,
    deleteCustomerRow,
    findCustomerDetailById,
    findCustomerDetailForUpdate,
    insertCustomerRow,
    listCustomerRows,
    mapCustomerRowToResponse,
    updateCustomerRow,
} from '#repositories/customer.repository';




jest.mock('#db/connection', () => ({
    runReadQuery: jest.fn(),
}));

const runReadQueryMock = runReadQuery as jest.Mock;
const tx: { query: jest.Mock } = { query: jest.fn() };
const asTx = (): Queryable => tx as unknown as Queryable;

const CUSTOMER_ID = '00000000-0000-4000-8000-000000000006';

const customerRow = (overrides: Partial<CustomerDetailRow> = {}): CustomerDetailRow => ({
    customer_id: CUSTOMER_ID,
    email: 'hang.le@example.com',
    first_name: 'Hang',
    attributes: { city: 'Hanoi', tier: 'gold' },
    created_at: '2026-09-06T03:00:00.000Z',
    ...overrides,
});

beforeEach(() => {
    tx.query.mockReset();
    runReadQueryMock.mockReset();
});

describe('insertCustomerRow', () => {
    test('inserts lowercase-normalised fields and returns the stored row', async () => {
        tx.query.mockResolvedValue({ rows: [customerRow()], rowCount: 1 });

        const row = await insertCustomerRow(asTx(), {
            email: 'hang.le@example.com',
            firstName: 'Hang',
            attributes: { city: 'Hanoi' },
        });

        const [text, params] = tx.query.mock.calls[0] as [string, unknown[]];
        expect(text).toContain('ON CONFLICT (email) DO NOTHING');
        expect(params).toEqual([
            'hang.le@example.com',
            'Hang',
            JSON.stringify({ city: 'Hanoi' }),
        ]);
        expect(row?.customer_id).toBe(CUSTOMER_ID);
    });

    test('stores NULL and an empty object for omitted optional fields', async () => {
        tx.query.mockResolvedValue({ rows: [customerRow({ first_name: null, attributes: {} })], rowCount: 1 });

        await insertCustomerRow(asTx(), { email: 'plain@example.com' });

        const [, params] = tx.query.mock.calls[0] as [string, unknown[]];
        expect(params).toEqual(['plain@example.com', null, '{}']);
    });

    test('returns null when the email already exists', async () => {
        tx.query.mockResolvedValue({ rows: [], rowCount: 0 });

        await expect(insertCustomerRow(asTx(), { email: 'hang.le@example.com' })).resolves.toBeNull();
    });
});

describe('findCustomerDetailById', () => {
    test('reads through the pool without locking', async () => {
        runReadQueryMock.mockResolvedValue({ rows: [customerRow()], rowCount: 1 });

        const row = await findCustomerDetailById(CUSTOMER_ID);

        const [text, params] = runReadQueryMock.mock.calls[0] as [string, unknown[]];
        expect(text).not.toContain('FOR UPDATE');
        expect(params).toEqual([CUSTOMER_ID]);
        expect(row?.email).toBe('hang.le@example.com');
    });

    test('returns null when no row matches', async () => {
        runReadQueryMock.mockResolvedValue({ rows: [], rowCount: 0 });

        await expect(findCustomerDetailById(CUSTOMER_ID)).resolves.toBeNull();
    });
});

describe('findCustomerDetailForUpdate', () => {
    test('locks the row with FOR UPDATE', async () => {
        tx.query.mockResolvedValue({ rows: [customerRow()], rowCount: 1 });

        const row = await findCustomerDetailForUpdate(asTx(), CUSTOMER_ID);

        const [text, params] = tx.query.mock.calls[0] as [string, unknown[]];
        expect(text).toContain('FOR UPDATE');
        expect(params).toEqual([CUSTOMER_ID]);
        expect(row?.attributes).toEqual({ city: 'Hanoi', tier: 'gold' });
    });

    test('returns null when the customer does not exist', async () => {
        tx.query.mockResolvedValue({ rows: [], rowCount: 0 });

        await expect(findCustomerDetailForUpdate(asTx(), CUSTOMER_ID)).resolves.toBeNull();
    });
});

describe('listCustomerRows', () => {
    test('applies the escaped search pattern and window', async () => {
        runReadQueryMock.mockResolvedValue({ rows: [customerRow()], rowCount: 1 });

        await listCustomerRows({ search: '50%_\\', limit: 10, offset: 20 });

        const [text, params] = runReadQueryMock.mock.calls[0] as [string, unknown[]];
        expect(text).toContain("ILIKE $1 ESCAPE '\\'");
        expect(params).toEqual(['%50\\%\\_\\\\%', 10, 20]);
    });

    test('searches the whole table when no term is supplied', async () => {
        runReadQueryMock.mockResolvedValue({ rows: [], rowCount: 0 });

        await listCustomerRows({ limit: 20, offset: 0 });

        const [, params] = runReadQueryMock.mock.calls[0] as [string, unknown[]];
        expect(params).toEqual([null, 20, 0]);
    });
});

describe('countCustomerRows', () => {
    test('counts with the same escaped search filter', async () => {
        runReadQueryMock.mockResolvedValue({ rows: [{ count: '3' }], rowCount: 1 });

        const total = await countCustomerRows('han_');

        const [text, params] = runReadQueryMock.mock.calls[0] as [string, unknown[]];
        expect(text).toContain('COUNT(*)');
        expect(params).toEqual(['%han\\_%']);
        expect(total).toBe(3);
    });

    test('counts every row without a search term', async () => {
        runReadQueryMock.mockResolvedValue({ rows: [{ count: 7 }], rowCount: 1 });

        await expect(countCustomerRows()).resolves.toBe(7);

        const [, params] = runReadQueryMock.mock.calls[0] as [string, unknown[]];
        expect(params).toEqual([null]);
    });

    test('returns 0 when the driver returns no summary row', async () => {
        runReadQueryMock.mockResolvedValue({ rows: [], rowCount: 0 });

        await expect(countCustomerRows()).resolves.toBe(0);
    });
});

describe('updateCustomerRow', () => {
    test('sets every supplied field, including an explicit null first name', async () => {
        tx.query.mockResolvedValue({
            rows: [customerRow({ email: 'new@example.com', first_name: null, attributes: { city: 'Hue' } })],
            rowCount: 1,
        });

        const row = await updateCustomerRow(asTx(), CUSTOMER_ID, {
            email: 'new@example.com',
            firstName: null,
            attributes: { city: 'Hue' },
        });

        const [, params] = tx.query.mock.calls[0] as [string, unknown[]];
        expect(params).toEqual([
            CUSTOMER_ID,
            'new@example.com',
            true,
            null,
            true,
            JSON.stringify({ city: 'Hue' }),
        ]);
        expect(row?.email).toBe('new@example.com');
    });

    test('keeps omitted fields untouched', async () => {
        tx.query.mockResolvedValue({ rows: [customerRow()], rowCount: 1 });

        await updateCustomerRow(asTx(), CUSTOMER_ID, {});

        const [, params] = tx.query.mock.calls[0] as [string, unknown[]];
        expect(params).toEqual([CUSTOMER_ID, null, false, null, false, null]);
    });

    test('returns null when the row disappeared after the lock', async () => {
        tx.query.mockResolvedValue({ rows: [], rowCount: 0 });

        await expect(updateCustomerRow(asTx(), CUSTOMER_ID, { firstName: 'Hang' })).resolves.toBeNull();
    });
});

describe('deleteCustomerRow', () => {
    test('reports true when a row was deleted', async () => {
        tx.query.mockResolvedValue({ rows: [], rowCount: 1 });

        await expect(deleteCustomerRow(asTx(), CUSTOMER_ID)).resolves.toBe(true);

        const [, params] = tx.query.mock.calls[0] as [string, unknown[]];
        expect(params).toEqual([CUSTOMER_ID]);
    });

    test('reports false when no row matched', async () => {
        tx.query.mockResolvedValue({ rows: [], rowCount: 0 });

        await expect(deleteCustomerRow(asTx(), CUSTOMER_ID)).resolves.toBe(false);
    });
});

describe('mapCustomerRowToResponse', () => {
    test('maps snake_case columns onto the contract body', () => {
        expect(mapCustomerRowToResponse(customerRow())).toEqual({
            customerId: CUSTOMER_ID,
            email: 'hang.le@example.com',
            firstName: 'Hang',
            attributes: { city: 'Hanoi', tier: 'gold' },
            createdAt: '2026-09-06T03:00:00.000Z',
        });
    });
});
