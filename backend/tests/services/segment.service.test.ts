import type { Queryable } from '#db/connection';

import type { SegmentRow } from '#repositories/segment.repository';

import { runInTransaction } from '#db/connection';

import {
    addSegmentCustomers,
    createSegment,
    deleteSegment,
    listSegmentMembers,
    listSegments,
    previewSegment,
    removeSegmentCustomer,
    updateSegment,
} from '#services/segment.service';

import { insertAuditRecord } from '#repositories/audit-log.repository';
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
    removeCustomerFromSegment,
    updateSegmentRow,
} from '#repositories/segment.repository';




jest.mock('#db/connection', () => ({
    runInTransaction: jest.fn(),
}));

jest.mock('#repositories/segment.repository', () => ({
    ...jest.requireActual('#repositories/segment.repository'),
    insertSegmentRow: jest.fn(),
    findSegmentRowById: jest.fn(),
    listSegmentRows: jest.fn(),
    countSegmentRecipients: jest.fn(),
    countSegmentSuppressedRecipients: jest.fn(),
    findSegmentRowForUpdate: jest.fn(),
    updateSegmentRow: jest.fn(),
    deleteSegmentRow: jest.fn(),
    countCampaignsUsingSegment: jest.fn(),
    listSegmentMemberRows: jest.fn(),
    findCustomerIds: jest.fn(),
    addCustomersToSegment: jest.fn(),
    removeCustomerFromSegment: jest.fn(),
}));

jest.mock('#repositories/audit-log.repository', () => ({
    insertAuditRecord: jest.fn(),
}));

const runInTransactionMock = runInTransaction as jest.Mock;
const insertAuditRecordMock = insertAuditRecord as jest.Mock;
const insertSegmentRowMock = insertSegmentRow as jest.Mock;
const findSegmentRowByIdMock = findSegmentRowById as jest.Mock;
const listSegmentRowsMock = listSegmentRows as jest.Mock;
const countSegmentRecipientsMock = countSegmentRecipients as jest.Mock;
const countSegmentSuppressedRecipientsMock = countSegmentSuppressedRecipients as jest.Mock;
const findSegmentRowForUpdateMock = findSegmentRowForUpdate as jest.Mock;
const updateSegmentRowMock = updateSegmentRow as jest.Mock;
const deleteSegmentRowMock = deleteSegmentRow as jest.Mock;
const countCampaignsUsingSegmentMock = countCampaignsUsingSegment as jest.Mock;
const listSegmentMemberRowsMock = listSegmentMemberRows as jest.Mock;
const findCustomerIdsMock = findCustomerIds as jest.Mock;
const addCustomersToSegmentMock = addCustomersToSegment as jest.Mock;
const removeCustomerFromSegmentMock = removeCustomerFromSegment as jest.Mock;

const SEGMENT_ID = '11111111-1111-4000-8000-000000000001';
const USER_ID = 'usr-agent-1';

const row = (): SegmentRow => ({
    segment_id: SEGMENT_ID,
    name: 'Gold Customers in Hanoi',
    description: 'Loyalty tier gold, city Hanoi',
    rules: { city: 'Hanoi', tier: 'gold' },
    created_at: '2026-10-01T03:00:00.000Z',
});

let tx: { query: jest.Mock };

beforeEach(() => {
    tx = { query: jest.fn() };

    runInTransactionMock.mockReset();
    runInTransactionMock.mockImplementation(async (fn) => fn(tx as unknown as Queryable));

    insertAuditRecordMock.mockReset();
    insertAuditRecordMock.mockResolvedValue(undefined);

    insertSegmentRowMock.mockReset();
    insertSegmentRowMock.mockResolvedValue(row());

    findSegmentRowByIdMock.mockReset();
    findSegmentRowByIdMock.mockResolvedValue(row());

    listSegmentRowsMock.mockReset();
    listSegmentRowsMock.mockResolvedValue([row()]);

    countSegmentRecipientsMock.mockReset();
    countSegmentRecipientsMock.mockResolvedValue(8420);

    countSegmentSuppressedRecipientsMock.mockReset();
    countSegmentSuppressedRecipientsMock.mockResolvedValue(142);

    findSegmentRowForUpdateMock.mockReset();
    findSegmentRowForUpdateMock.mockResolvedValue(row());

    updateSegmentRowMock.mockReset();
    updateSegmentRowMock.mockImplementation(async (_tx, _id, input) => ({
        ...row(),
        name: input.name ?? row().name,
    }));

    deleteSegmentRowMock.mockReset();
    deleteSegmentRowMock.mockResolvedValue(true);

    countCampaignsUsingSegmentMock.mockReset();
    countCampaignsUsingSegmentMock.mockResolvedValue(0);

    listSegmentMemberRowsMock.mockReset();
    listSegmentMemberRowsMock.mockResolvedValue({
        rows: [{
            customer_id: '22222222-2222-4222-8222-222222222222',
            email: 'member@example.com',
            first_name: 'Member',
            attributes: { tier: 'gold' },
            created_at: '2026-10-01T03:00:00.000Z',
        }],
        totalItems: 1,
    });

    findCustomerIdsMock.mockReset();
    findCustomerIdsMock.mockImplementation(async (_tx, ids) => ids);

    addCustomersToSegmentMock.mockReset();
    addCustomersToSegmentMock.mockImplementation(async (_tx, _id, ids) => ids);

    removeCustomerFromSegmentMock.mockReset();
    removeCustomerFromSegmentMock.mockResolvedValue(true);
});

describe('listSegments', () => {
    test('wraps the mapped rows in { data }', async () => {
        const result = await listSegments();

        expect(result.data[0]).toMatchObject({
            segmentId: SEGMENT_ID,
            name: 'Gold Customers in Hanoi',
            rules: { city: 'Hanoi', tier: 'gold' },
        });
    });
});

describe('createSegment', () => {
    test('inserts the rules tree and audits the creation', async () => {
        const created = await createSegment({
            name: 'Gold Customers in Hanoi',
            description: 'Loyalty tier gold, city Hanoi',
            rules: { city: 'Hanoi', tier: 'gold' },
            userId: USER_ID,
        });

        expect(insertSegmentRowMock).toHaveBeenCalledWith(tx, {
            name: 'Gold Customers in Hanoi',
            description: 'Loyalty tier gold, city Hanoi',
            rules: { city: 'Hanoi', tier: 'gold' },
        });
        expect(created.segment_id).toBe(SEGMENT_ID);

        const [auditTx, entry] = insertAuditRecordMock.mock.calls[0] as [
            Queryable,
            { action: string; changes: Record<string, unknown> },
        ];
        expect(auditTx).toBe(tx);
        expect(entry.action).toBe('create');
        expect(entry.changes.before).toBeNull();
        expect(entry.changes.after).toMatchObject({
            name: 'Gold Customers in Hanoi',
            rules: { city: 'Hanoi', tier: 'gold' },
        });
    });
});

describe('updateSegment', () => {
    test('updates fields and audits before/after snapshots', async () => {
        const updated = await updateSegment({
            segmentId: SEGMENT_ID,
            name: 'Updated name',
            userId: USER_ID,
        });

        expect(updated.name).toBe('Updated name');
        expect(updateSegmentRowMock).toHaveBeenCalledWith(tx, SEGMENT_ID, {
            name: 'Updated name',
            description: undefined,
            rules: undefined,
        });
        expect(insertAuditRecordMock).toHaveBeenCalledWith(tx, expect.objectContaining({
            action: 'update',
            entityType: 'segment',
            entityId: SEGMENT_ID,
        }));
    });

    test('404s when the segment does not exist', async () => {
        findSegmentRowForUpdateMock.mockResolvedValueOnce(null);

        await expect(updateSegment({ segmentId: SEGMENT_ID, name: 'Updated', userId: USER_ID }))
            .rejects.toMatchObject({ statusCode: 404, code: 'RESOURCE_NOT_FOUND' });
        expect(updateSegmentRowMock).not.toHaveBeenCalled();
    });

    test('fails loudly if the row disappears after it was locked', async () => {
        updateSegmentRowMock.mockResolvedValueOnce(null);

        await expect(updateSegment({ segmentId: SEGMENT_ID, name: 'Updated', userId: USER_ID }))
            .rejects.toThrow('segment UPDATE after row lock produced no row');
    });
});

describe('deleteSegment', () => {
    test('deletes an unused segment and audits it', async () => {
        await deleteSegment(SEGMENT_ID, USER_ID);

        expect(deleteSegmentRowMock).toHaveBeenCalledWith(tx, SEGMENT_ID);
        expect(insertAuditRecordMock).toHaveBeenCalledWith(tx, expect.objectContaining({
            action: 'delete',
            entityType: 'segment',
            changes: expect.objectContaining({ after: null }),
        }));
    });

    test('rejects deletion when a campaign references the segment', async () => {
        countCampaignsUsingSegmentMock.mockResolvedValue(2);

        await expect(deleteSegment(SEGMENT_ID, USER_ID)).rejects.toMatchObject({
            statusCode: 409,
            code: 'CONFLICT',
        });
        expect(deleteSegmentRowMock).not.toHaveBeenCalled();
    });

    test('404s when the segment does not exist', async () => {
        findSegmentRowForUpdateMock.mockResolvedValueOnce(null);

        await expect(deleteSegment(SEGMENT_ID, USER_ID)).rejects.toMatchObject({
            statusCode: 404,
            code: 'RESOURCE_NOT_FOUND',
        });
        expect(countCampaignsUsingSegmentMock).not.toHaveBeenCalled();
    });

    test('fails loudly if the locked segment cannot be deleted', async () => {
        deleteSegmentRowMock.mockResolvedValueOnce(false);

        await expect(deleteSegment(SEGMENT_ID, USER_ID))
            .rejects.toThrow('segment DELETE after row lock deleted no row');
    });
});

describe('listSegmentMembers', () => {
    test('applies the offset and maps members with the customer pagination shape', async () => {
        await expect(listSegmentMembers(SEGMENT_ID, {
            search: 'member',
            page: 2,
            limit: 20,
        })).resolves.toMatchObject({
            data: [{
                customerId: '22222222-2222-4222-8222-222222222222',
                email: 'member@example.com',
            }],
            pagination: { currentPage: 2, totalPages: 1, totalItems: 1 },
        });
        expect(listSegmentMemberRowsMock).toHaveBeenCalledWith(SEGMENT_ID, {
            search: 'member',
            limit: 20,
            offset: 20,
        });
    });

    test('404s when listing members for an unknown segment', async () => {
        findSegmentRowByIdMock.mockResolvedValueOnce(null);

        await expect(listSegmentMembers(SEGMENT_ID, { search: '', page: 1, limit: 20 }))
            .rejects.toMatchObject({ statusCode: 404, code: 'RESOURCE_NOT_FOUND' });
        expect(listSegmentMemberRowsMock).not.toHaveBeenCalled();
    });
});

describe('addSegmentCustomers', () => {
    test('adds members idempotently and audits actual additions', async () => {
        const customerId = '22222222-2222-4222-8222-222222222222';
        await expect(addSegmentCustomers(SEGMENT_ID, [customerId], USER_ID)).resolves.toEqual({
            addedCount: 1,
        });
        expect(addCustomersToSegmentMock).toHaveBeenCalledWith(tx, SEGMENT_ID, [customerId]);
        expect(insertAuditRecordMock).toHaveBeenCalledWith(tx, expect.objectContaining({
            action: 'update',
            changes: { addedCustomerIds: [customerId] },
        }));

        insertAuditRecordMock.mockClear();
        addCustomersToSegmentMock.mockResolvedValueOnce([]);
        await expect(addSegmentCustomers(SEGMENT_ID, [customerId], USER_ID)).resolves.toEqual({
            addedCount: 0,
        });
        expect(insertAuditRecordMock).not.toHaveBeenCalled();
    });

    test('404s for an unknown segment before looking up customers', async () => {
        findSegmentRowForUpdateMock.mockResolvedValueOnce(null);

        await expect(addSegmentCustomers(
            SEGMENT_ID,
            ['22222222-2222-4222-8222-222222222222'],
            USER_ID,
        )).rejects.toMatchObject({ statusCode: 404, code: 'RESOURCE_NOT_FOUND' });
        expect(findCustomerIdsMock).not.toHaveBeenCalled();
    });

    test('404s when any requested customer does not exist', async () => {
        const customerId = '22222222-2222-4222-8222-222222222222';
        findCustomerIdsMock.mockResolvedValueOnce([]);

        await expect(addSegmentCustomers(SEGMENT_ID, [customerId], USER_ID))
            .rejects.toMatchObject({ statusCode: 404, code: 'RESOURCE_NOT_FOUND' });
        expect(addCustomersToSegmentMock).not.toHaveBeenCalled();
    });
});

describe('removeSegmentCustomer', () => {
    test('removes membership and audits the change', async () => {
        const customerId = '22222222-2222-4222-8222-222222222222';
        await expect(removeSegmentCustomer(SEGMENT_ID, customerId, USER_ID)).resolves.toBe(true);
        expect(insertAuditRecordMock).toHaveBeenCalledWith(tx, expect.objectContaining({
            changes: { removedCustomerId: customerId },
        }));
    });

    test('404s when removing a member from an unknown segment', async () => {
        findSegmentRowForUpdateMock.mockResolvedValueOnce(null);

        await expect(removeSegmentCustomer(
            SEGMENT_ID,
            '22222222-2222-4222-8222-222222222222',
            USER_ID,
        )).rejects.toMatchObject({ statusCode: 404, code: 'RESOURCE_NOT_FOUND' });
        expect(removeCustomerFromSegmentMock).not.toHaveBeenCalled();
    });

    test('does not audit an already absent membership', async () => {
        removeCustomerFromSegmentMock.mockResolvedValueOnce(false);

        await expect(removeSegmentCustomer(
            SEGMENT_ID,
            '22222222-2222-4222-8222-222222222222',
            USER_ID,
        )).resolves.toBe(false);
        expect(insertAuditRecordMock).not.toHaveBeenCalled();
    });
});

describe('previewSegment', () => {
    test('subtracts suppressed members from the audience estimate', async () => {
        const preview = await previewSegment(SEGMENT_ID);

        expect(preview).toMatchObject({
            segmentId: SEGMENT_ID,
            segmentName: 'Gold Customers in Hanoi',
            estimatedRecipients: 8420,
            suppressedExcluded: 142,
            netAudience: 8278,
        });
        // calculatedAt is a fresh ISO 8601 UTC timestamp on every call.
        expect(preview.calculatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    });

    test('404 when the segment does not exist', async () => {
        findSegmentRowByIdMock.mockResolvedValue(null);

        await expect(previewSegment(SEGMENT_ID)).rejects.toMatchObject({
            statusCode: 404,
            code: 'RESOURCE_NOT_FOUND',
        });
        expect(countSegmentRecipientsMock).not.toHaveBeenCalled();
        expect(countSegmentSuppressedRecipientsMock).not.toHaveBeenCalled();
    });
});
