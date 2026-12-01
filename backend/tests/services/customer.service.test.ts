import type { Queryable } from '#db/connection';

import type { CustomerDetailRow } from '#repositories/customer.repository';

import { runInTransaction } from '#db/connection';

import {
    createCustomer,
    deleteCustomer,
    getCustomer,
    listCustomers,
    updateCustomer,
} from '#services/customer.service';

import { insertAuditRecord } from '#repositories/audit-log.repository';
import {
    countCustomerRows,
    deleteCustomerRow,
    findCustomerDetailById,
    findCustomerDetailForUpdate,
    insertCustomerRow,
    listCustomerRows,
    updateCustomerRow,
} from '#repositories/customer.repository';

import { ConflictError, NotFoundError } from '#utils/errors';




jest.mock('#db/connection', () => ({
    runInTransaction: jest.fn(),
}));

jest.mock('#repositories/customer.repository', () => ({
    countCustomerRows: jest.fn(),
    deleteCustomerRow: jest.fn(),
    findCustomerDetailById: jest.fn(),
    findCustomerDetailForUpdate: jest.fn(),
    insertCustomerRow: jest.fn(),
    listCustomerRows: jest.fn(),
    mapCustomerRowToResponse: jest.requireActual('#repositories/customer.repository')
        .mapCustomerRowToResponse,
    updateCustomerRow: jest.fn(),
}));

jest.mock('#repositories/audit-log.repository', () => ({
    insertAuditRecord: jest.fn(),
}));

const runInTransactionMock = runInTransaction as jest.Mock;
const insertAuditRecordMock = insertAuditRecord as jest.Mock;
const countCustomerRowsMock = countCustomerRows as jest.Mock;
const deleteCustomerRowMock = deleteCustomerRow as jest.Mock;
const findCustomerDetailByIdMock = findCustomerDetailById as jest.Mock;
const findCustomerDetailForUpdateMock = findCustomerDetailForUpdate as jest.Mock;
const insertCustomerRowMock = insertCustomerRow as jest.Mock;
const listCustomerRowsMock = listCustomerRows as jest.Mock;
const updateCustomerRowMock = updateCustomerRow as jest.Mock;

const CUSTOMER_ID = '00000000-0000-4000-8000-000000000006';
const USER_ID = 'usr-agent-1';

const customerRow = (overrides: Partial<CustomerDetailRow> = {}): CustomerDetailRow => ({
    customer_id: CUSTOMER_ID,
    email: 'hang.le@example.com',
    first_name: 'Hang',
    attributes: { city: 'Hanoi' },
    created_at: '2026-09-06T03:00:00.000Z',
    ...overrides,
});

let tx: { query: jest.Mock };

beforeEach(() => {
    tx = { query: jest.fn() };

    runInTransactionMock.mockReset();
    runInTransactionMock.mockImplementation(async (fn) => fn(tx as unknown as Queryable));

    insertAuditRecordMock.mockReset();
    insertAuditRecordMock.mockResolvedValue(undefined);

    countCustomerRowsMock.mockReset();
    countCustomerRowsMock.mockResolvedValue(2);

    deleteCustomerRowMock.mockReset();
    deleteCustomerRowMock.mockResolvedValue(true);

    findCustomerDetailByIdMock.mockReset();
    findCustomerDetailByIdMock.mockResolvedValue(customerRow());

    findCustomerDetailForUpdateMock.mockReset();
    findCustomerDetailForUpdateMock.mockResolvedValue(customerRow());

    insertCustomerRowMock.mockReset();
    insertCustomerRowMock.mockResolvedValue(customerRow());

    listCustomerRowsMock.mockReset();
    listCustomerRowsMock.mockResolvedValue([customerRow()]);

    updateCustomerRowMock.mockReset();
    updateCustomerRowMock.mockResolvedValue(customerRow({ first_name: 'Hằng' }));
});

describe('listCustomers', () => {
    test('trims the search, applies the offset, and maps rows', async () => {
        const result = await listCustomers({ search: '  hang  ', page: 2, limit: 20 });

        expect(countCustomerRowsMock).toHaveBeenCalledWith('hang');
        expect(listCustomerRowsMock).toHaveBeenCalledWith({
            search: 'hang',
            limit: 20,
            offset: 20,
        });
        expect(result.data[0]).toMatchObject({ customerId: CUSTOMER_ID });
        expect(result.pagination).toEqual({
            currentPage: 2,
            totalPages: 1,
            totalItems: 2,
        });
    });

    test('passes undefined for a blank search and rounds the page count up', async () => {
        countCustomerRowsMock.mockResolvedValue(21);

        const result = await listCustomers({ search: '   ', page: 1, limit: 20 });

        expect(listCustomerRowsMock).toHaveBeenCalledWith({
            search: undefined,
            limit: 20,
            offset: 0,
        });
        expect(result.pagination.totalPages).toBe(2);
    });
});

describe('getCustomer', () => {
    test('returns the mapped customer', async () => {
        const customer = await getCustomer(CUSTOMER_ID);

        expect(findCustomerDetailByIdMock).toHaveBeenCalledWith(CUSTOMER_ID);
        expect(customer).toMatchObject({
            customerId: CUSTOMER_ID,
            email: 'hang.le@example.com',
            firstName: 'Hang',
        });
    });

    test('throws NotFoundError when the customer is absent', async () => {
        findCustomerDetailByIdMock.mockResolvedValue(null);

        await expect(getCustomer(CUSTOMER_ID)).rejects.toBeInstanceOf(NotFoundError);
    });
});

describe('createCustomer', () => {
    test('inserts the customer and records a create audit row', async () => {
        const row = await createCustomer({
            email: 'hang.le@example.com',
            firstName: 'Hang',
            attributes: { city: 'Hanoi' },
            userId: USER_ID,
        });

        expect(insertCustomerRowMock).toHaveBeenCalledWith(tx, {
            email: 'hang.le@example.com',
            firstName: 'Hang',
            attributes: { city: 'Hanoi' },
        });
        expect(insertAuditRecordMock).toHaveBeenCalledWith(tx, {
            userId: USER_ID,
            action: 'create',
            entityType: 'customer',
            entityId: CUSTOMER_ID,
            changes: {
                before: null,
                after: {
                    email: 'hang.le@example.com',
                    firstName: 'Hang',
                    attributes: { city: 'Hanoi' },
                },
            },
        });
        expect(row.customer_id).toBe(CUSTOMER_ID);
    });

    test('answers ConflictError when the email already exists', async () => {
        insertCustomerRowMock.mockResolvedValue(null);

        await expect(
            createCustomer({ email: 'hang.le@example.com', userId: USER_ID }),
        ).rejects.toBeInstanceOf(ConflictError);
        expect(insertAuditRecordMock).not.toHaveBeenCalled();
    });
});

describe('updateCustomer', () => {
    test('updates the row and records a before/after audit snapshot', async () => {
        const row = await updateCustomer({
            customerId: CUSTOMER_ID,
            firstName: 'Hằng',
            userId: USER_ID,
        });

        expect(findCustomerDetailForUpdateMock).toHaveBeenCalledWith(tx, CUSTOMER_ID);
        expect(updateCustomerRowMock).toHaveBeenCalledWith(tx, CUSTOMER_ID, {
            email: undefined,
            firstName: 'Hằng',
            attributes: undefined,
        });
        expect(insertAuditRecordMock).toHaveBeenCalledWith(tx, {
            userId: USER_ID,
            action: 'update',
            entityType: 'customer',
            entityId: CUSTOMER_ID,
            changes: {
                before: {
                    email: 'hang.le@example.com',
                    firstName: 'Hang',
                    attributes: { city: 'Hanoi' },
                },
                after: {
                    email: 'hang.le@example.com',
                    firstName: 'Hằng',
                    attributes: { city: 'Hanoi' },
                },
            },
        });
        expect(row.first_name).toBe('Hằng');
    });

    test('throws NotFoundError when the customer is absent', async () => {
        findCustomerDetailForUpdateMock.mockResolvedValue(null);

        await expect(
            updateCustomer({ customerId: CUSTOMER_ID, firstName: 'Hằng', userId: USER_ID }),
        ).rejects.toBeInstanceOf(NotFoundError);
        expect(updateCustomerRowMock).not.toHaveBeenCalled();
    });

    test('maps SQLSTATE 23505 to ConflictError', async () => {
        updateCustomerRowMock.mockRejectedValue({ code: '23505' });

        await expect(
            updateCustomer({ customerId: CUSTOMER_ID, email: 'taken@example.com', userId: USER_ID }),
        ).rejects.toBeInstanceOf(ConflictError);
        expect(insertAuditRecordMock).not.toHaveBeenCalled();
    });

    test('rethrows an unrelated database error unchanged', async () => {
        const failure = new Error('connection reset');
        updateCustomerRowMock.mockRejectedValue(failure);

        await expect(
            updateCustomer({ customerId: CUSTOMER_ID, firstName: 'Hằng', userId: USER_ID }),
        ).rejects.toBe(failure);
    });

    test('rethrows a non-object rejection from the driver', async () => {
        updateCustomerRowMock.mockRejectedValue('boom');

        await expect(
            updateCustomer({ customerId: CUSTOMER_ID, firstName: 'Hằng', userId: USER_ID }),
        ).rejects.toBe('boom');
    });

    test('rethrows an object without a SQLSTATE code', async () => {
        const failure = { message: 'no code' };
        updateCustomerRowMock.mockRejectedValue(failure);

        await expect(
            updateCustomer({ customerId: CUSTOMER_ID, firstName: 'Hằng', userId: USER_ID }),
        ).rejects.toBe(failure);
    });

    test('fails loudly when the locked row disappears before UPDATE', async () => {
        updateCustomerRowMock.mockResolvedValue(null);

        await expect(
            updateCustomer({ customerId: CUSTOMER_ID, firstName: 'Hằng', userId: USER_ID }),
        ).rejects.toThrow('customer UPDATE after row lock produced no row');
    });
});

describe('deleteCustomer', () => {
    test('deletes the row and records a delete audit snapshot', async () => {
        await deleteCustomer(CUSTOMER_ID, USER_ID);

        expect(deleteCustomerRowMock).toHaveBeenCalledWith(tx, CUSTOMER_ID);
        expect(insertAuditRecordMock).toHaveBeenCalledWith(tx, {
            userId: USER_ID,
            action: 'delete',
            entityType: 'customer',
            entityId: CUSTOMER_ID,
            changes: {
                before: {
                    email: 'hang.le@example.com',
                    firstName: 'Hang',
                    attributes: { city: 'Hanoi' },
                },
                after: null,
            },
        });
    });

    test('throws NotFoundError when the customer is absent', async () => {
        findCustomerDetailForUpdateMock.mockResolvedValue(null);

        await expect(deleteCustomer(CUSTOMER_ID, USER_ID)).rejects.toBeInstanceOf(NotFoundError);
        expect(deleteCustomerRowMock).not.toHaveBeenCalled();
    });

    test('fails loudly when the locked row disappears before DELETE', async () => {
        deleteCustomerRowMock.mockResolvedValue(false);

        await expect(deleteCustomer(CUSTOMER_ID, USER_ID)).rejects.toThrow(
            'customer DELETE after row lock deleted no row',
        );
    });
});
