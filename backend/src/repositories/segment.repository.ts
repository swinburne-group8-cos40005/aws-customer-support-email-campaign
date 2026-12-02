import type { Queryable } from '#db/connection';
import { runReadQuery } from '#db/connection';




/** Shape of the `segments` table row this repository reads/writes. */
export interface SegmentRow {
    segment_id: string;
    name: string;
    description: string | null;
    rules: Record<string, unknown>;
    created_at: string;
}

export interface CreateSegmentInput {
    name: string;
    description?: string;
    rules: Record<string, unknown>;
}

export interface UpdateSegmentInput {
    name?: string;
    description?: string;
    rules?: Record<string, unknown>;
}

/** One customer in a segment, as GET /segments/{id}/customers returns it. */
export interface SegmentMemberRow {
    customer_id: string;
    email: string;
    first_name: string | null;
    attributes: Record<string, unknown>;
    created_at: string;
}

export interface ListSegmentMemberFilters {
    search: string;
    limit: number;
    offset: number;
}

const _SEGMENT_COLUMNS = `segment_id, name, description, rules, created_at`;

const _SEGMENT_MEMBER_COLUMNS = `c.customer_id, c.email, c.first_name, c.attributes,
                                 c.created_at`;

/**
 * Escapes the LIKE wildcards in a user search term so searching for a
 * literal `%` or `_` cannot widen the result set unexpectedly.
 *
 * @param search - Raw search text from the query string.
 *
 * @returns The `%term%` pattern with `\`, `%` and `_` escaped.
 *
 * @example
 * const pattern = _toLikePattern('50%')
 * console.log(pattern) // Output: '%50\\%%'
 */
const _toLikePattern = (search: string): string =>
    `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

/**
 * Inserts one audience segment. `rules` is stored as JSONB so the
 * dispatcher can evaluate the filter tree at dispatch time
 * (db/schema.sql); the API only guarantees it is a JSON object.
 *
 * @param tx - Open transaction to run the INSERT on.
 * @param input - Validated segment fields.
 *
 * @returns The stored row as promised by the RETURNING clause.
 *
 * @throws Error When RETURNING yields no row — a driver/PG defect.
 *
 * @example
 * const row = await insertSegmentRow(tx, {
 *     name: 'Gold Customers in Hanoi',
 *     rules: { city: 'Hanoi', tier: 'gold' },
 * })
 * console.log(row.name) // Output: 'Gold Customers in Hanoi'
 */
export const insertSegmentRow = async (
    tx: Queryable,
    input: CreateSegmentInput,
): Promise<SegmentRow> => {
    const result = await tx.query(
        `INSERT INTO segments (name, description, rules)
         VALUES ($1, $2, $3::jsonb)
         RETURNING ${_SEGMENT_COLUMNS}`,
        [input.name, input.description ?? null, JSON.stringify(input.rules)],
    );

    const row = result.rows[0];
    if (!row) {
        throw new Error('segment INSERT RETURNING produced no row');
    }

    return row as unknown as SegmentRow;
};

/**
 * Reads one segment without locking — the preview endpoint's existence
 * check and (later) the campaign detail path.
 *
 * @param segmentId - Primary key to look for.
 *
 * @returns The stored row, or null when it does not exist.
 *
 * @example
 * const row = await findSegmentRowById(segmentId)
 * console.log(row?.name) // Output: 'Gold Customers in Hanoi'
 */
export const findSegmentRowById = async (segmentId: string): Promise<SegmentRow | null> => {
    const result = await runReadQuery(
        `SELECT ${_SEGMENT_COLUMNS}
         FROM segments
         WHERE segment_id = $1`,
        [segmentId],
    );

    return (result.rows[0] as unknown as SegmentRow | undefined) ?? null;
};

/**
 * Reads one segment and locks it until the transaction ends, so two
 * writers cannot update or delete the same row concurrently.
 *
 * @param tx - Open transaction performing the mutation.
 * @param segmentId - Primary key to lock.
 *
 * @returns The stored row, or null when the segment does not exist.
 *
 * @example
 * const row = await findSegmentRowForUpdate(tx, segmentId)
 * console.log(row?.name) // Output: 'Gold Customers in Hanoi'
 */
export const findSegmentRowForUpdate = async (
    tx: Queryable,
    segmentId: string,
): Promise<SegmentRow | null> => {
    const result = await tx.query(
        `SELECT ${_SEGMENT_COLUMNS}
         FROM segments
         WHERE segment_id = $1
         FOR UPDATE`,
        [segmentId],
    );

    return (result.rows[0] as unknown as SegmentRow | undefined) ?? null;
};

/**
 * Lists every segment, newest first (docs/api-contract.md §2.3 asks for
 * the segment list, no pagination block).
 *
 * @returns Every segment row, possibly empty.
 *
 * @example
 * const rows = await listSegmentRows()
 * console.log(rows.length) // Output: 3
 */
export const listSegmentRows = async (): Promise<SegmentRow[]> => {
    const result = await runReadQuery(
        `SELECT ${_SEGMENT_COLUMNS}
         FROM segments
         ORDER BY created_at DESC, segment_id DESC`,
    );

    return result.rows as unknown as SegmentRow[];
};

/**
 * Applies a partial update to a segment. Omitted fields keep their
 * stored value, and a supplied `rules` object replaces the whole JSON
 * document.
 *
 * @param tx - Open transaction holding the row lock.
 * @param segmentId - Primary key to update.
 * @param input - Fields to change; undefined entries are left untouched.
 *
 * @returns The updated row, or null when the segment disappeared.
 *
 * @example
 * const row = await updateSegmentRow(tx, segmentId, { name: 'Gold customers' })
 * console.log(row?.name) // Output: 'Gold customers'
 */
export const updateSegmentRow = async (
    tx: Queryable,
    segmentId: string,
    input: UpdateSegmentInput,
): Promise<SegmentRow | null> => {
    const result = await tx.query(
        `UPDATE segments
         SET name = COALESCE($2::varchar, name),
             description = COALESCE($3::text, description),
             rules = COALESCE($4::jsonb, rules)
         WHERE segment_id = $1
         RETURNING ${_SEGMENT_COLUMNS}`,
        [
            segmentId,
            input.name ?? null,
            input.description ?? null,
            input.rules === undefined ? null : JSON.stringify(input.rules),
        ],
    );

    return (result.rows[0] as unknown as SegmentRow | undefined) ?? null;
};

/**
 * Deletes one segment. Campaigns reference `segments` with
 * `ON DELETE RESTRICT`-style protection in the service layer, so the
 * caller checks `countCampaignsUsingSegment` first.
 *
 * @param tx - Open transaction holding the row lock.
 * @param segmentId - Primary key to delete.
 *
 * @returns True when a row was deleted.
 *
 * @example
 * const deleted = await deleteSegmentRow(tx, segmentId)
 * console.log(deleted) // Output: true
 */
export const deleteSegmentRow = async (
    tx: Queryable,
    segmentId: string,
): Promise<boolean> => {
    const result = await tx.query(
        `DELETE FROM segments
         WHERE segment_id = $1`,
        [segmentId],
    );

    return (result.rowCount ?? 0) > 0;
};

/**
 * Counts the campaigns still pointing at a segment, so DELETE can answer
 * 409 instead of leaving a campaign without an audience.
 *
 * @param tx - Open transaction holding the row lock.
 * @param segmentId - Segment to look for in campaigns.
 *
 * @returns Number of referencing campaigns.
 *
 * @example
 * const usage = await countCampaignsUsingSegment(tx, segmentId)
 * console.log(usage) // Output: 0
 */
export const countCampaignsUsingSegment = async (
    tx: Queryable,
    segmentId: string,
): Promise<number> => {
    const result = await tx.query(
        `SELECT COUNT(*) AS count
         FROM campaigns
         WHERE segment_id = $1`,
        [segmentId],
    );

    const row = result.rows[0];
    return row ? Number(row.count) : 0;
};

/**
 * Reads one page of a segment's members, newest first. The optional
 * search matches email or first name case-insensitively, with LIKE
 * wildcards escaped like the customer directory's search.
 *
 * @param segmentId - Segment whose members to read.
 * @param filters - Escaped search term plus the LIMIT/OFFSET window.
 *
 * @returns At most `filters.limit` rows and the total matching count.
 *
 * @example
 * const page = await listSegmentMemberRows(segmentId, {
 *     search: 'hang', limit: 20, offset: 0,
 * })
 * console.log(page.totalItems) // Output: 1
 */
export const listSegmentMemberRows = async (
    segmentId: string,
    filters: ListSegmentMemberFilters,
): Promise<{ rows: SegmentMemberRow[]; totalItems: number }> => {
    const searchPattern = _toLikePattern(filters.search);

    const [members, count] = await Promise.all([
        runReadQuery(
            `SELECT ${_SEGMENT_MEMBER_COLUMNS}
             FROM customer_segments cs
             JOIN customers c ON c.customer_id = cs.customer_id
             WHERE cs.segment_id = $1
               AND (
                   $2 = ''
                   OR c.email ILIKE $3 ESCAPE '\\'
                   OR c.first_name ILIKE $3 ESCAPE '\\'
               )
             ORDER BY c.created_at DESC, c.customer_id DESC
             LIMIT $4 OFFSET $5`,
            [segmentId, filters.search, searchPattern, filters.limit, filters.offset],
        ),
        runReadQuery(
            `SELECT COUNT(*) AS count
             FROM customer_segments cs
             JOIN customers c ON c.customer_id = cs.customer_id
             WHERE cs.segment_id = $1
               AND (
                   $2 = ''
                   OR c.email ILIKE $3 ESCAPE '\\'
                   OR c.first_name ILIKE $3 ESCAPE '\\'
               )`,
            [segmentId, filters.search, searchPattern],
        ),
    ]);

    return {
        rows: members.rows as unknown as SegmentMemberRow[],
        totalItems: Number(count.rows[0]?.count ?? 0),
    };
};

/**
 * Returns which of the requested customer ids exist, so the service can
 * answer 404 for the first missing one instead of a foreign-key error.
 *
 * @param tx - Open transaction performing the membership change.
 * @param customerIds - Customer UUIDs to look up.
 *
 * @returns The subset of ids that exist in `customers`.
 *
 * @example
 * const found = await findCustomerIds(tx, [customerId])
 * console.log(found.length) // Output: 1
 */
export const findCustomerIds = async (
    tx: Queryable,
    customerIds: string[],
): Promise<string[]> => {
    const result = await tx.query(
        `SELECT customer_id
         FROM customers
         WHERE customer_id = ANY($1::uuid[])`,
        [customerIds],
    );

    return result.rows.map((row) => String(row.customer_id));
};

/**
 * Inserts the segment/customer pairs that do not exist yet. `ON
 * CONFLICT DO NOTHING` makes the endpoint idempotent, and RETURNING
 * reports only the rows this call actually created.
 *
 * @param tx - Open transaction holding the segment lock.
 * @param segmentId - Segment to add the customers to.
 * @param customerIds - Customer UUIDs already validated to exist.
 *
 * @returns The customer ids whose membership was created.
 *
 * @example
 * const added = await addCustomersToSegment(tx, segmentId, [customerId])
 * console.log(added.length) // Output: 1
 */
export const addCustomersToSegment = async (
    tx: Queryable,
    segmentId: string,
    customerIds: string[],
): Promise<string[]> => {
    const result = await tx.query(
        `INSERT INTO customer_segments (segment_id, customer_id)
         SELECT $1, customer_id
         FROM unnest($2::uuid[]) AS ids(customer_id)
         ON CONFLICT (customer_id, segment_id) DO NOTHING
         RETURNING customer_id`,
        [segmentId, customerIds],
    );

    return result.rows.map((row) => String(row.customer_id));
};

/**
 * Removes one membership. The customer row itself is untouched, so a
 * customer can belong to other segments and stay in the directory.
 *
 * @param tx - Open transaction holding the segment lock.
 * @param segmentId - Segment to remove the customer from.
 * @param customerId - Customer whose membership to delete.
 *
 * @returns True when a membership row was deleted.
 *
 * @example
 * const removed = await removeCustomerFromSegment(tx, segmentId, customerId)
 * console.log(removed) // Output: true
 */
export const removeCustomerFromSegment = async (
    tx: Queryable,
    segmentId: string,
    customerId: string,
): Promise<boolean> => {
    const result = await tx.query(
        `DELETE FROM customer_segments
         WHERE segment_id = $1 AND customer_id = $2`,
        [segmentId, customerId],
    );

    return (result.rowCount ?? 0) > 0;
};

/**
 * Counts the customers assigned to a segment. Membership lives in
 * `customer_segments` (db/schema.sql) — a raw count is the preview
 * endpoint's "estimatedRecipients".
 *
 * @param segmentId - Segment whose members to count.
 *
 * @returns Number of customer_segments rows for the segment.
 *
 * @example
 * const estimated = await countSegmentRecipients(segmentId)
 * console.log(estimated) // Output: 8420
 */
export const countSegmentRecipients = async (segmentId: string): Promise<number> => {
    const result = await runReadQuery(
        `SELECT COUNT(*) AS count
         FROM customer_segments
         WHERE segment_id = $1`,
        [segmentId],
    );

    const row = result.rows[0];
    return row ? Number(row.count) : 0;
};

/**
 * Counts how many of a segment's members are on the global suppression
 * list — the preview's "suppressedExcluded". Emails are compared on the
 * same normalised form the table is keyed on (db/schema.sql).
 *
 * @param segmentId - Segment whose suppressed members to count.
 *
 * @returns Number of members whose email is suppressed.
 *
 * @example
 * const excluded = await countSegmentSuppressedRecipients(segmentId)
 * console.log(excluded) // Output: 142
 */
export const countSegmentSuppressedRecipients = async (segmentId: string): Promise<number> => {
    const result = await runReadQuery(
        `SELECT COUNT(*) AS count
         FROM customer_segments cs
         JOIN customers c ON c.customer_id = cs.customer_id
         JOIN email_suppressions s ON s.email_normalized = lower(trim(c.email))
         WHERE cs.segment_id = $1`,
        [segmentId],
    );

    const row = result.rows[0];
    return row ? Number(row.count) : 0;
};

/**
 * Maps a segment row onto the camelCase contract body
 * (docs/api-contract.md §2.3).
 *
 * @param row - Row read from the segments table.
 *
 * @returns Segment fields exactly as the contract names them.
 *
 * @example
 * const body = mapSegmentRowToResponse(row)
 * console.log(body.rules) // Output: { city: 'Hanoi', tier: 'gold' }
 */
export const mapSegmentRowToResponse = (row: SegmentRow) => ({
    segmentId: row.segment_id,
    name: row.name,
    description: row.description,
    rules: row.rules,
    createdAt: row.created_at,
});

/**
 * Maps a member row onto the same customer body GET /customers returns,
 * so the Audience member list and the Customers page agree.
 *
 * @param row - Joined customer_segments/customers row.
 *
 * @returns Customer fields exactly as the contract names them.
 *
 * @example
 * const body = mapSegmentMemberRowToResponse(row)
 * console.log(body.email) // Output: 'hang.le@example.com'
 */
export const mapSegmentMemberRowToResponse = (row: SegmentMemberRow) => ({
    customerId: row.customer_id,
    email: row.email,
    firstName: row.first_name,
    attributes: row.attributes,
    createdAt: row.created_at,
});
