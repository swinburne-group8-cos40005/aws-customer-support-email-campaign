import type { Queryable } from '#db/connection';
import { runReadQuery } from '#db/connection';

import type { SegmentRow } from '#repositories/segment.repository';
import {
    addCustomersToSegment,
    countCampaignsUsingSegment,
    countSegmentRecipients,
    countSegmentSuppressedRecipients,
    deleteSegmentRow,
    findCustomerIds,
    findSegmentRowById,
    findSegmentRowForUpdate,
    insertSegmentRow,
    listSegmentMemberRows,
    listSegmentRows,
    mapSegmentMemberRowToResponse,
    mapSegmentRowToResponse,
    removeCustomerFromSegment,
    updateSegmentRow,
} from '#repositories/segment.repository';




jest.mock('#db/connection', () => ({
    runReadQuery: jest.fn(),
}));

const runReadQueryMock = runReadQuery as jest.Mock;
const tx: { query: jest.Mock } = { query: jest.fn() };
const asTx = (): Queryable => tx as unknown as Queryable;

const SEGMENT_ID = '11111111-1111-4000-8000-000000000001';

const segmentRow = (): SegmentRow => ({
    segment_id: SEGMENT_ID,
    name: 'Gold Customers in Hanoi',
    description: 'Loyalty tier gold, city Hanoi',
    rules: { city: 'Hanoi', tier: 'gold' },
    created_at: '2026-10-01T03:00:00.000Z',
});

beforeEach(() => {
    tx.query.mockReset();
    runReadQueryMock.mockReset();
});

describe('insertSegmentRow', () => {
    test('serialises the rules tree as JSONB text', async () => {
        tx.query.mockResolvedValue({ rows: [segmentRow()], rowCount: 1 });

        const row = await insertSegmentRow(asTx(), {
            name: 'Gold Customers in Hanoi',
            rules: { city: 'Hanoi', tier: 'gold' },
        });

        const [text, params] = tx.query.mock.calls[0] as [string, unknown[]];
        expect(text).toContain('$3::jsonb');
        expect(params).toEqual([
            'Gold Customers in Hanoi',
            null,
            JSON.stringify({ city: 'Hanoi', tier: 'gold' }),
        ]);
        expect(row.segment_id).toBe(SEGMENT_ID);
    });

    test('fails loudly when RETURNING yields no row', async () => {
        tx.query.mockResolvedValue({ rows: [], rowCount: 0 });

        await expect(
            insertSegmentRow(asTx(), { name: 'x', rules: {} }),
        ).rejects.toThrow('segment INSERT RETURNING produced no row');
    });
});

describe('findSegmentRowById', () => {
    test('returns the segment row', async () => {
        runReadQueryMock.mockResolvedValue({ rows: [segmentRow()], rowCount: 1 });

        const row = await findSegmentRowById(SEGMENT_ID);

        const [, params] = runReadQueryMock.mock.calls[0] as [string, unknown[]];
        expect(params).toEqual([SEGMENT_ID]);
        expect(row?.name).toBe('Gold Customers in Hanoi');
    });

    test('returns null when no row matches', async () => {
        runReadQueryMock.mockResolvedValue({ rows: [], rowCount: 0 });

        await expect(findSegmentRowById(SEGMENT_ID)).resolves.toBeNull();
    });
});

describe('findSegmentRowForUpdate', () => {
    test('locks and returns the segment row', async () => {
        tx.query.mockResolvedValue({ rows: [segmentRow()], rowCount: 1 });

        await expect(findSegmentRowForUpdate(asTx(), SEGMENT_ID)).resolves.toEqual(segmentRow());
        expect(tx.query.mock.calls[0]?.[0]).toContain('FOR UPDATE');
    });

    test('returns null when the segment does not exist', async () => {
        tx.query.mockResolvedValue({ rows: [], rowCount: 0 });

        await expect(findSegmentRowForUpdate(asTx(), SEGMENT_ID)).resolves.toBeNull();
    });
});

describe('listSegmentRows', () => {
    test('reads every segment newest first', async () => {
        runReadQueryMock.mockResolvedValue({ rows: [segmentRow()], rowCount: 1 });

        const rows = await listSegmentRows();

        const [text] = runReadQueryMock.mock.calls[0] as [string];
        expect(text).toContain('ORDER BY created_at DESC');
        expect(rows).toHaveLength(1);
    });
});

describe('updateSegmentRow', () => {
    test('updates supplied fields and serialises rules as JSONB', async () => {
        tx.query.mockResolvedValue({ rows: [segmentRow()], rowCount: 1 });
        const rules = { field: 'tier', op: 'eq', value: 'gold' };

        await updateSegmentRow(asTx(), SEGMENT_ID, {
            name: 'Updated',
            description: 'Updated description',
            rules,
        });

        expect(tx.query.mock.calls[0]?.[0]).toContain('UPDATE segments');
        expect(tx.query.mock.calls[0]?.[1]).toEqual([
            SEGMENT_ID,
            'Updated',
            'Updated description',
            JSON.stringify(rules),
        ]);
    });

    test('keeps omitted fields unchanged and returns null for no match', async () => {
        tx.query.mockResolvedValue({ rows: [], rowCount: 0 });

        await expect(updateSegmentRow(asTx(), SEGMENT_ID, {})).resolves.toBeNull();
        expect(tx.query.mock.calls[0]?.[1]).toEqual([SEGMENT_ID, null, null, null]);
    });
});

describe('deleteSegmentRow', () => {
    test('returns true when a row is deleted', async () => {
        tx.query.mockResolvedValue({ rows: [], rowCount: 1 });
        await expect(deleteSegmentRow(asTx(), SEGMENT_ID)).resolves.toBe(true);
    });

    test('returns false when the segment does not exist', async () => {
        tx.query.mockResolvedValue({ rows: [], rowCount: 0 });
        await expect(deleteSegmentRow(asTx(), SEGMENT_ID)).resolves.toBe(false);
    });
});

describe('countCampaignsUsingSegment', () => {
    test('returns the number of referencing campaigns', async () => {
        tx.query.mockResolvedValue({ rows: [{ count: '2' }], rowCount: 1 });
        await expect(countCampaignsUsingSegment(asTx(), SEGMENT_ID)).resolves.toBe(2);
    });

    test('returns zero when no count row is returned', async () => {
        tx.query.mockResolvedValue({ rows: [], rowCount: 0 });
        await expect(countCampaignsUsingSegment(asTx(), SEGMENT_ID)).resolves.toBe(0);
    });
});

describe('listSegmentMemberRows', () => {
    test('queries a page and matching count with the same search term', async () => {
        runReadQueryMock
            .mockResolvedValueOnce({ rows: [{ customer_id: 'customer-1' }], rowCount: 1 })
            .mockResolvedValueOnce({ rows: [{ count: '21' }], rowCount: 1 });

        await expect(listSegmentMemberRows(SEGMENT_ID, {
            search: 'member',
            limit: 10,
            offset: 10,
        })).resolves.toEqual({
            rows: [{ customer_id: 'customer-1' }],
            totalItems: 21,
        });
        expect(runReadQueryMock).toHaveBeenCalledTimes(2);
        expect(runReadQueryMock.mock.calls[0]?.[1]).toEqual([
            SEGMENT_ID,
            'member',
            '%member%',
            10,
            10,
        ]);
        expect(runReadQueryMock.mock.calls[1]?.[1]).toEqual([SEGMENT_ID, 'member', '%member%']);
    });

    test('escapes LIKE wildcards in the search term', async () => {
        runReadQueryMock
            .mockResolvedValueOnce({ rows: [], rowCount: 0 })
            .mockResolvedValueOnce({ rows: [{ count: '0' }], rowCount: 1 });

        await listSegmentMemberRows(SEGMENT_ID, { search: '50%_', limit: 20, offset: 0 });

        expect(runReadQueryMock.mock.calls[0]?.[1]).toEqual([
            SEGMENT_ID,
            '50%_',
            '%50\\%\\_%',
            20,
            0,
        ]);
    });

    test('returns zero total when the count query has no row', async () => {
        runReadQueryMock
            .mockResolvedValueOnce({ rows: [], rowCount: 0 })
            .mockResolvedValueOnce({ rows: [], rowCount: 0 });

        await expect(listSegmentMemberRows(SEGMENT_ID, {
            search: '',
            limit: 10,
            offset: 0,
        })).resolves.toEqual({
            rows: [],
            totalItems: 0,
        });
    });
});

describe('findCustomerIds', () => {
    test('returns matching ids as strings', async () => {
        tx.query.mockResolvedValue({ rows: [{ customer_id: SEGMENT_ID }], rowCount: 1 });
        await expect(findCustomerIds(asTx(), [SEGMENT_ID])).resolves.toEqual([SEGMENT_ID]);
    });
});

describe('addCustomersToSegment', () => {
    test('returns only newly inserted customer ids', async () => {
        tx.query.mockResolvedValue({ rows: [{ customer_id: SEGMENT_ID }], rowCount: 1 });
        await expect(addCustomersToSegment(asTx(), SEGMENT_ID, [SEGMENT_ID])).resolves.toEqual([SEGMENT_ID]);
        expect(tx.query.mock.calls[0]?.[0]).toContain('ON CONFLICT (customer_id, segment_id) DO NOTHING');
    });
});

describe('removeCustomerFromSegment', () => {
    test('returns true when a membership is removed', async () => {
        tx.query.mockResolvedValue({ rows: [], rowCount: 1 });
        await expect(removeCustomerFromSegment(asTx(), SEGMENT_ID, SEGMENT_ID)).resolves.toBe(true);
    });

    test('returns false when no membership exists', async () => {
        tx.query.mockResolvedValue({ rows: [], rowCount: 0 });
        await expect(removeCustomerFromSegment(asTx(), SEGMENT_ID, SEGMENT_ID)).resolves.toBe(false);
    });
});

describe('countSegmentRecipients', () => {
    test('returns the numeric membership count', async () => {
        runReadQueryMock.mockResolvedValue({ rows: [{ count: '8420' }], rowCount: 1 });

        const total = await countSegmentRecipients(SEGMENT_ID);

        const [, params] = runReadQueryMock.mock.calls[0] as [string, unknown[]];
        expect(params).toEqual([SEGMENT_ID]);
        expect(total).toBe(8420);
    });

    test('answers 0 when the driver returns no row', async () => {
        runReadQueryMock.mockResolvedValue({ rows: [], rowCount: 0 });

        await expect(countSegmentRecipients(SEGMENT_ID)).resolves.toBe(0);
    });
});

describe('countSegmentSuppressedRecipients', () => {
    test('joins customers and normalises the email for the suppression lookup', async () => {
        runReadQueryMock.mockResolvedValue({ rows: [{ count: '142' }], rowCount: 1 });

        const excluded = await countSegmentSuppressedRecipients(SEGMENT_ID);

        const [text, params] = runReadQueryMock.mock.calls[0] as [string, unknown[]];
        expect(text).toContain('email_suppressions');
        expect(text).toContain('lower(trim(c.email))');
        expect(params).toEqual([SEGMENT_ID]);
        expect(excluded).toBe(142);
    });

    test('answers 0 when the driver returns no row', async () => {
        runReadQueryMock.mockResolvedValue({ rows: [], rowCount: 0 });

        await expect(countSegmentSuppressedRecipients(SEGMENT_ID)).resolves.toBe(0);
    });
});

describe('mapSegmentRowToResponse', () => {
    test('maps the snake_case row onto the contract body (§2.3)', () => {
        expect(mapSegmentRowToResponse(segmentRow())).toEqual({
            segmentId: SEGMENT_ID,
            name: 'Gold Customers in Hanoi',
            description: 'Loyalty tier gold, city Hanoi',
            rules: { city: 'Hanoi', tier: 'gold' },
            createdAt: '2026-10-01T03:00:00.000Z',
        });
    });
});

describe('mapSegmentMemberRowToResponse', () => {
    test('maps the joined row onto the same customer body GET /customers returns', () => {
        expect(mapSegmentMemberRowToResponse({
            customer_id: 'customer-1',
            email: 'hang.le@example.com',
            first_name: 'Hang',
            attributes: { city: 'Hanoi' },
            created_at: '2026-09-06T03:00:00.000Z',
        })).toEqual({
            customerId: 'customer-1',
            email: 'hang.le@example.com',
            firstName: 'Hang',
            attributes: { city: 'Hanoi' },
            createdAt: '2026-09-06T03:00:00.000Z',
        });
    });
});
