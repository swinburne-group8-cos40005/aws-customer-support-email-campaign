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

export interface SegmentMemberRow {
    customer_id: string;
    email: string;
    first_name: string | null;
    attributes: Record<string, unknown>;
    created_at: string;
}

const _SEGMENT_COLUMNS = `segment_id, name, description, rules, created_at`;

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

export const deleteSegmentRow = async (tx: Queryable, segmentId: string): Promise<boolean> => {
    const result = await tx.query(
        `DELETE FROM segments
         WHERE segment_id = $1`,
        [segmentId],
    );

    return (result.rowCount ?? 0) > 0;
};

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

export const listSegmentMemberRows = async (
    segmentId: string,
    search: string,
    page: number,
    limit: number,
): Promise<{ rows: SegmentMemberRow[]; totalItems: number }> => {
    const pattern = `%${search}%`;
    const [members, count] = await Promise.all([
        runReadQuery(
            `SELECT c.customer_id, c.email, c.first_name, c.attributes, c.created_at
             FROM customer_segments cs
             JOIN customers c ON c.customer_id = cs.customer_id
             WHERE cs.segment_id = $1
               AND ($2 = '' OR c.email ILIKE $3 OR c.first_name ILIKE $3)
             ORDER BY c.created_at DESC, c.customer_id DESC
             LIMIT $4 OFFSET $5`,
            [segmentId, search, pattern, limit, (page - 1) * limit],
        ),
        runReadQuery(
            `SELECT COUNT(*) AS count
             FROM customer_segments cs
             JOIN customers c ON c.customer_id = cs.customer_id
             WHERE cs.segment_id = $1
               AND ($2 = '' OR c.email ILIKE $3 OR c.first_name ILIKE $3)`,
            [segmentId, search, pattern],
        ),
    ]);

    return {
        rows: members.rows as unknown as SegmentMemberRow[],
        totalItems: Number(count.rows[0]?.count ?? 0),
    };
};

export const findCustomerIds = async (tx: Queryable, customerIds: string[]): Promise<string[]> => {
    const result = await tx.query(
        `SELECT customer_id
         FROM customers
         WHERE customer_id = ANY($1::uuid[])`,
        [customerIds],
    );

    return result.rows.map((row) => String(row.customer_id));
};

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
