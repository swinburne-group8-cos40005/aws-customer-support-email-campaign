import type {
    CreateCustomerInput,
    CustomerDetailRow,
    UpdateCustomerInput,
} from '#repositories/customer.repository';
import type { ListCustomersQuery } from '#schemas/customer.schema';

import { runInTransaction } from '#db/connection';

import { insertAuditRecord } from '#repositories/audit-log.repository';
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

import { ConflictError, NotFoundError } from '#utils/errors';




/**
 * The audit snapshot recorded before/after every customer mutation
 * (docs/audit-log-strategy.md §4). Attributes are included because they
 * drive segmentation and template rendering.
 *
 * @param row - Customer row before or after the mutation.
 *
 * @returns The snapshot stored in audit_logs.changes.
 *
 * @example
 * const snapshot = _toCustomerAuditSnapshot(row)
 * console.log(snapshot.email) // Output: 'hang.le@example.com'
 */
const _toCustomerAuditSnapshot = (row: CustomerDetailRow) => ({
    email: row.email,
    firstName: row.first_name,
    attributes: row.attributes,
});

/**
 * Detects PostgreSQL's unique-violation code without importing a driver
 * type into the service layer.
 *
 * @param err - Error thrown by the repository.
 *
 * @returns True for SQLSTATE 23505.
 *
 * @example
 * const clash = _isUniqueViolation({ code: '23505' })
 * console.log(clash) // Output: true
 */
const _isUniqueViolation = (err: unknown): boolean =>
    typeof err === 'object'
    && err !== null
    && 'code' in err
    && (err as { code?: unknown }).code === '23505';

/** GET /customers envelope — docs/api-contract.md §2.4. */
export interface CustomerListResult {
    data: ReturnType<typeof mapCustomerRowToResponse>[];
    pagination: {
        currentPage: number;
        totalPages: number;
        totalItems: number;
    };
}

/**
 * Lists one page of customers with an optional email/name search
 * (docs/api-contract.md §2.4).
 *
 * @param query - Validated search text plus 1-based page and limit.
 *
 * @returns The page's customers and the pagination summary.
 *
 * @example
 * const result = await listCustomers({ search: 'hang', page: 1, limit: 20 })
 * console.log(result.pagination.totalItems) // Output: 1
 */
export const listCustomers = async (query: ListCustomersQuery): Promise<CustomerListResult> => {
    const search = query.search?.trim() || undefined;
    const offset = (query.page - 1) * query.limit;

    const [totalItems, rows] = await Promise.all([
        countCustomerRows(search),
        listCustomerRows({ search, limit: query.limit, offset }),
    ]);

    return {
        data: rows.map(mapCustomerRowToResponse),
        pagination: {
            currentPage: query.page,
            totalPages: Math.ceil(totalItems / query.limit),
            totalItems,
        },
    };
};

/**
 * Reads one customer by id.
 *
 * @param customerId - Customer UUID from the path.
 *
 * @returns The customer in contract field names.
 *
 * @throws NotFoundError When the customer does not exist.
 *
 * @example
 * const customer = await getCustomer('00000000-0000-4000-8000-000000000006')
 * console.log(customer.email) // Output: 'hang.le@example.com'
 */
export const getCustomer = async (customerId: string) => {
    const row = await findCustomerDetailById(customerId);
    if (!row) {
        throw new NotFoundError('customer', customerId);
    }

    return mapCustomerRowToResponse(row);
};

/** POST /customers command: the validated body plus the caller's identity. */
export interface CreateCustomerCommand extends CreateCustomerInput {
    userId: string;
}

/**
 * Creates a customer and its `create` audit row in one transaction.
 * The email is already lowercased by the schema; `ON CONFLICT DO
 * NOTHING` turns a duplicate into a 409 without a pre-check race.
 *
 * @param command - Validated fields plus the caller's identity.
 *
 * @returns The stored customer row.
 *
 * @throws ConflictError When the email already exists.
 *
 * @example
 * const row = await createCustomer({
 *     email: 'hang.le@example.com',
 *     firstName: 'Hang',
 *     userId: '9f1c2a34-56b7-4c8d-9e0f-1a2b3c4d5e6f',
 * })
 * console.log(row.email) // Output: 'hang.le@example.com'
 */
export const createCustomer = async (
    command: CreateCustomerCommand,
): Promise<CustomerDetailRow> => {
    return runInTransaction(async (tx) => {
        const row = await insertCustomerRow(tx, {
            email: command.email,
            firstName: command.firstName,
            attributes: command.attributes,
        });

        if (!row) {
            throw new ConflictError(
                `A customer with email ${command.email} already exists.`,
                { field: 'email', reason: 'email already exists' },
            );
        }

        await insertAuditRecord(tx, {
            userId: command.userId,
            action: 'create',
            entityType: 'customer',
            entityId: row.customer_id,
            changes: {
                before: null,
                after: _toCustomerAuditSnapshot(row),
            },
        });

        return row;
    });
};

/** PUT /customers/{id} command: the patch plus who is applying it. */
export interface UpdateCustomerCommand extends UpdateCustomerInput {
    customerId: string;
    userId: string;
}

/**
 * Applies a partial update to a customer, recording an `update` audit
 * row in the same transaction. A duplicate email answers 409 instead of
 * leaking SQLSTATE 23505.
 *
 * @param command - Customer id, the partial patch, and the caller's identity.
 *
 * @returns The updated customer row.
 *
 * @throws NotFoundError When the customer does not exist.
 * @throws ConflictError When the new email already belongs to another customer.
 *
 * @example
 * const row = await updateCustomer({
 *     customerId: '00000000-0000-4000-8000-000000000006',
 *     firstName: 'Hằng',
 *     userId: '9f1c2a34-56b7-4c8d-9e0f-1a2b3c4d5e6f',
 * })
 * console.log(row.first_name) // Output: 'Hằng'
 */
export const updateCustomer = async (
    command: UpdateCustomerCommand,
): Promise<CustomerDetailRow> => {
    return runInTransaction(async (tx) => {
        const existing = await findCustomerDetailForUpdate(tx, command.customerId);
        if (!existing) {
            throw new NotFoundError('customer', command.customerId);
        }

        let updated: CustomerDetailRow | null;
        try {
            updated = await updateCustomerRow(tx, command.customerId, {
                email: command.email,
                firstName: command.firstName,
                attributes: command.attributes,
            });
        } catch (err) {
            if (_isUniqueViolation(err)) {
                throw new ConflictError(
                    `A customer with email ${command.email} already exists.`,
                    { field: 'email', reason: 'email already exists' },
                );
            }
            throw err;
        }

        // The row is locked, so a null result here is a driver defect.
        if (!updated) {
            throw new Error('customer UPDATE after row lock produced no row');
        }

        await insertAuditRecord(tx, {
            userId: command.userId,
            action: 'update',
            entityType: 'customer',
            entityId: command.customerId,
            changes: {
                before: _toCustomerAuditSnapshot(existing),
                after: _toCustomerAuditSnapshot(updated),
            },
        });

        return updated;
    });
};

/**
 * Deletes a customer and records a `delete` audit row in the same
 * transaction. Delivery history survives because
 * `email_logs.customer_id` is ON DELETE SET NULL (db/schema.sql).
 *
 * @param customerId - Customer UUID from the path.
 * @param userId - Caller identity for the `delete` audit row.
 *
 * @throws NotFoundError When the customer does not exist.
 *
 * @example
 * await deleteCustomer('00000000-0000-4000-8000-000000000006', '9f1c2a34-56b7-4c8d-9e0f-1a2b3c4d5e6f')
 * console.log('deleted') // Output: 'deleted' — 204
 */
export const deleteCustomer = async (
    customerId: string,
    userId: string,
): Promise<void> => {
    await runInTransaction(async (tx) => {
        const existing = await findCustomerDetailForUpdate(tx, customerId);
        if (!existing) {
            throw new NotFoundError('customer', customerId);
        }

        const deleted = await deleteCustomerRow(tx, customerId);
        if (!deleted) {
            throw new Error('customer DELETE after row lock deleted no row');
        }

        await insertAuditRecord(tx, {
            userId,
            action: 'delete',
            entityType: 'customer',
            entityId: customerId,
            changes: {
                before: _toCustomerAuditSnapshot(existing),
                after: null,
            },
        });
    });
};

export { mapCustomerRowToResponse };
