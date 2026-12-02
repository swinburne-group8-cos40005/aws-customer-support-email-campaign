import type {
    CreateSegmentInput,
    SegmentRow,
    UpdateSegmentInput,
} from '#repositories/segment.repository';
import type { ListSegmentMembersQuery } from '#schemas/segment.schema';

import { runInTransaction } from '#db/connection';

import { insertAuditRecord } from '#repositories/audit-log.repository';

import {
    addCustomersToSegment as addCustomersToSegmentRows,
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

import { ConflictError, NotFoundError } from '#utils/errors';




/**
 * The audit snapshot recorded before/after every segment mutation
 * (docs/audit-log-strategy.md §4).
 *
 * @param row - Segment row before or after the mutation.
 *
 * @returns The snapshot stored in audit_logs.changes.
 *
 * @example
 * const snapshot = _toSegmentAuditSnapshot(row)
 * console.log(snapshot.name) // Output: 'Gold Customers in Hanoi'
 */
const _toSegmentAuditSnapshot = (row: SegmentRow) => ({
    name: row.name,
    description: row.description,
    rules: row.rules,
});

/** POST /segments command: the validated rules plus the caller's identity. */
export interface CreateSegmentCommand extends CreateSegmentInput {
    userId: string;
}

/** PUT /segments/{id} command: the patch plus who is applying it. */
export interface UpdateSegmentCommand extends UpdateSegmentInput {
    segmentId: string;
    userId: string;
}

/** GET /segments envelope — docs/api-contract.md §2.3. */
export interface SegmentListResult {
    data: ReturnType<typeof mapSegmentRowToResponse>[];
}

/** GET /segments/{id}/customers envelope — docs/api-contract.md §2.3. */
export interface SegmentMemberListResult {
    data: ReturnType<typeof mapSegmentMemberRowToResponse>[];
    pagination: {
        currentPage: number;
        totalPages: number;
        totalItems: number;
    };
}

/** POST /segments/{id}/preview body — docs/api-contract.md §2.3. */
export interface SegmentPreviewResult {
    segmentId: string;
    segmentName: string;
    estimatedRecipients: number;
    suppressedExcluded: number;
    netAudience: number;
    calculatedAt: string;
}

/**
 * Lists every audience segment (docs/api-contract.md §2.3).
 *
 * @returns `{ data }` with the segments, newest first.
 *
 * @example
 * const result = await listSegments()
 * console.log(result.data.length) // Output: 3
 */
export const listSegments = async (): Promise<SegmentListResult> => {
    const rows = await listSegmentRows();

    return { data: rows.map(mapSegmentRowToResponse) };
};

/**
 * Creates a segment from its filter rules and writes the `create`
 * audit row in the same transaction.
 *
 * @param command - Validated name/description/rules plus the caller's identity.
 *
 * @returns The stored segment row.
 *
 * @example
 * const row = await createSegment({
 *     name: 'Gold Customers in Hanoi',
 *     rules: { city: 'Hanoi', tier: 'gold' },
 *     userId: '9f1c2a34-56b7-4c8d-9e0f-1a2b3c4d5e6f',
 * })
 * console.log(row.segment_id) // Output: '11111111-1111-4000-8000-000000000009'
 */
export const createSegment = async (command: CreateSegmentCommand): Promise<SegmentRow> => {
    return runInTransaction(async (tx) => {
        const row = await insertSegmentRow(tx, {
            name: command.name,
            description: command.description,
            rules: command.rules,
        });

        await insertAuditRecord(tx, {
            userId: command.userId,
            action: 'create',
            entityType: 'segment',
            entityId: row.segment_id,
            changes: {
                before: null,
                after: _toSegmentAuditSnapshot(row),
            },
        });

        return row;
    });
};

/**
 * Applies a partial update to a segment, recording an `update` audit
 * row in the same transaction.
 *
 * @param command - Segment id, the partial patch, and the caller's identity.
 *
 * @returns The updated segment row.
 *
 * @throws NotFoundError When the segment does not exist.
 *
 * @example
 * const row = await updateSegment({
 *     segmentId: '11111111-1111-4000-8000-000000000001',
 *     name: 'Gold Customers in Hanoi',
 *     userId: '9f1c2a34-56b7-4c8d-9e0f-1a2b3c4d5e6f',
 * })
 * console.log(row.name) // Output: 'Gold Customers in Hanoi'
 */
export const updateSegment = async (command: UpdateSegmentCommand): Promise<SegmentRow> => {
    return runInTransaction(async (tx) => {
        const existing = await findSegmentRowForUpdate(tx, command.segmentId);
        if (!existing) {
            throw new NotFoundError('segment', command.segmentId);
        }

        const updated = await updateSegmentRow(tx, command.segmentId, {
            name: command.name,
            description: command.description,
            rules: command.rules,
        });

        // The row is locked, so a null result here is a driver defect.
        if (!updated) {
            throw new Error('segment UPDATE after row lock produced no row');
        }

        await insertAuditRecord(tx, {
            userId: command.userId,
            action: 'update',
            entityType: 'segment',
            entityId: command.segmentId,
            changes: {
                before: _toSegmentAuditSnapshot(existing),
                after: _toSegmentAuditSnapshot(updated),
            },
        });

        return updated;
    });
};

/**
 * Deletes a segment and records a `delete` audit row in the same
 * transaction. Campaigns still referencing the segment block the delete
 * (409) so a campaign never loses its audience silently.
 *
 * @param segmentId - Segment UUID from the path.
 * @param userId - Caller identity for the `delete` audit row.
 *
 * @throws NotFoundError When the segment does not exist.
 * @throws ConflictError When a campaign still references the segment.
 *
 * @example
 * await deleteSegment('11111111-1111-4000-8000-000000000001', '9f1c2a34-56b7-4c8d-9e0f-1a2b3c4d5e6f')
 * console.log('deleted') // Output: 'deleted' — 204
 */
export const deleteSegment = async (
    segmentId: string,
    userId: string,
): Promise<void> => {
    await runInTransaction(async (tx) => {
        const existing = await findSegmentRowForUpdate(tx, segmentId);
        if (!existing) {
            throw new NotFoundError('segment', segmentId);
        }

        const usageCount = await countCampaignsUsingSegment(tx, segmentId);
        if (usageCount > 0) {
            throw new ConflictError(
                `Segment ${segmentId} is used by ${usageCount} campaign(s) and cannot be deleted.`,
                { field: 'segmentId', reason: 'segment is still referenced by campaigns' },
            );
        }

        const deleted = await deleteSegmentRow(tx, segmentId);
        if (!deleted) {
            throw new Error('segment DELETE after row lock deleted no row');
        }

        await insertAuditRecord(tx, {
            userId,
            action: 'delete',
            entityType: 'segment',
            entityId: segmentId,
            changes: {
                before: _toSegmentAuditSnapshot(existing),
                after: null,
            },
        });
    });
};

/**
 * Lists one page of a segment's members (docs/api-contract.md §2.3),
 * using the same pagination envelope as GET /customers.
 *
 * @param segmentId - Segment whose members to list.
 * @param query - Validated search text plus 1-based page and limit.
 *
 * @returns The page's customers and the pagination summary.
 *
 * @throws NotFoundError When the segment does not exist.
 *
 * @example
 * const result = await listSegmentMembers(segmentId, { search: '', page: 1, limit: 20 })
 * console.log(result.pagination.totalItems) // Output: 42
 */
export const listSegmentMembers = async (
    segmentId: string,
    query: ListSegmentMembersQuery,
): Promise<SegmentMemberListResult> => {
    const segment = await findSegmentRowById(segmentId);
    if (!segment) {
        throw new NotFoundError('segment', segmentId);
    }

    const result = await listSegmentMemberRows(segmentId, {
        search: query.search,
        limit: query.limit,
        offset: (query.page - 1) * query.limit,
    });

    return {
        data: result.rows.map(mapSegmentMemberRowToResponse),
        pagination: {
            currentPage: query.page,
            totalPages: Math.ceil(result.totalItems / query.limit),
            totalItems: result.totalItems,
        },
    };
};

/**
 * Adds existing customers to a segment and records the `update` audit
 * row in the same transaction. Existing memberships are ignored, so the
 * endpoint is idempotent and `addedCount` only counts new rows.
 *
 * @param segmentId - Segment to add the customers to.
 * @param customerIds - 1-100 unique customer UUIDs.
 * @param userId - Caller identity for the `update` audit row.
 *
 * @returns How many memberships were actually created.
 *
 * @throws NotFoundError When the segment or any customer does not exist.
 *
 * @example
 * const result = await addSegmentCustomers(segmentId, [customerId], userId)
 * console.log(result.addedCount) // Output: 1
 */
export const addSegmentCustomers = async (
    segmentId: string,
    customerIds: string[],
    userId: string,
): Promise<{ addedCount: number }> => {
    return runInTransaction(async (tx) => {
        const segment = await findSegmentRowForUpdate(tx, segmentId);
        if (!segment) {
            throw new NotFoundError('segment', segmentId);
        }

        const foundCustomerIds = await findCustomerIds(tx, customerIds);
        if (foundCustomerIds.length !== customerIds.length) {
            const found = new Set(foundCustomerIds);
            const missingId = customerIds.find((id) => !found.has(id))!;
            throw new NotFoundError('customer', missingId);
        }

        const addedCustomerIds = await addCustomersToSegmentRows(tx, segmentId, customerIds);
        if (addedCustomerIds.length > 0) {
            await insertAuditRecord(tx, {
                userId,
                action: 'update',
                entityType: 'segment',
                entityId: segmentId,
                changes: { addedCustomerIds },
            });
        }

        return { addedCount: addedCustomerIds.length };
    });
};

/**
 * Removes one customer from a segment and records the `update` audit
 * row in the same transaction. The customer row itself is untouched.
 *
 * @param segmentId - Segment to remove the customer from.
 * @param customerId - Customer UUID from the path.
 * @param userId - Caller identity for the `update` audit row.
 *
 * @returns True when a membership was removed, false when there was none.
 *
 * @throws NotFoundError When the segment does not exist.
 *
 * @example
 * const removed = await removeSegmentCustomer(segmentId, customerId, userId)
 * console.log(removed) // Output: true
 */
export const removeSegmentCustomer = async (
    segmentId: string,
    customerId: string,
    userId: string,
): Promise<boolean> => {
    return runInTransaction(async (tx) => {
        const segment = await findSegmentRowForUpdate(tx, segmentId);
        if (!segment) {
            throw new NotFoundError('segment', segmentId);
        }

        const removed = await removeCustomerFromSegment(tx, segmentId, customerId);
        if (removed) {
            await insertAuditRecord(tx, {
                userId,
                action: 'update',
                entityType: 'segment',
                entityId: segmentId,
                changes: { removedCustomerId: customerId },
            });
        }

        return removed;
    });
};

/**
 * Estimates the audience of a segment before a campaign is scheduled
 * (US01/US02, docs/api-contract.md §2.3):
 *
 *  - `estimatedRecipients` — members in `customer_segments`;
 *  - `suppressedExcluded` — members whose email is on `email_suppressions`;
 *  - `netAudience` — the difference, i.e. who would actually receive mail.
 *
 * Both counts read the same membership snapshot, so the subtraction is
 * meaningful rather than two unrelated numbers.
 *
 * @param segmentId - Segment UUID from the path.
 *
 * @returns The preview body in contract field names.
 *
 * @throws NotFoundError When the segment does not exist.
 *
 * @example
 * const preview = await previewSegment('11111111-1111-4000-8000-000000000001')
 * console.log(preview.netAudience) // Output: 8278
 */
export const previewSegment = async (segmentId: string): Promise<SegmentPreviewResult> => {
    const segment = await findSegmentRowById(segmentId);
    if (!segment) {
        throw new NotFoundError('segment', segmentId);
    }

    const [estimatedRecipients, suppressedExcluded] = await Promise.all([
        countSegmentRecipients(segmentId),
        countSegmentSuppressedRecipients(segmentId),
    ]);

    return {
        segmentId: segment.segment_id,
        segmentName: segment.name,
        estimatedRecipients,
        suppressedExcluded,
        netAudience: estimatedRecipients - suppressedExcluded,
        calculatedAt: new Date().toISOString(),
    };
};

export { mapSegmentRowToResponse };
