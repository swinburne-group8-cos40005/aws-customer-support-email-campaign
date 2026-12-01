import type { Queryable } from '#db/connection';
import { runReadQuery } from '#db/connection';




/** Shape of the `customers` columns the preferences endpoints need. */
export interface CustomerRow {
    customer_id: string;
    email: string;
    created_at: string;
}

/** Shape of an `email_suppressions` row — opt-out is membership of this table. */
export interface SuppressionRow {
    email_normalized: string;
    reason: string;
    created_at: string;
}

/**
 * Reads one customer and locks it until the transaction ends, so a
 * concurrent preference change cannot interleave with this one. The
 * lock also pins the email address that is about to be normalised.
 *
 * @param tx - Open transaction performing the mutation.
 * @param customerId - Primary key to lock.
 *
 * @returns The stored row, or null when the customer does not exist.
 *
 * @example
 * const row = await findCustomerRowForUpdate(tx, customerId)
 * console.log(row?.email) // Output: 'hang.le@example.com'
 */
export const findCustomerRowForUpdate = async (
    tx: Queryable,
    customerId: string,
): Promise<CustomerRow | null> => {
    const result = await tx.query(
        `SELECT customer_id, email, created_at
         FROM customers
         WHERE customer_id = $1
         FOR UPDATE`,
        [customerId],
    );

    return (result.rows[0] as unknown as CustomerRow | undefined) ?? null;
};

/**
 * Reads one customer without locking — the GET preferences path.
 *
 * @param customerId - Primary key to look for.
 *
 * @returns The stored row, or null when it does not exist.
 *
 * @example
 * const row = await findCustomerRowById(customerId)
 * console.log(row?.email) // Output: 'hang.le@example.com'
 */
export const findCustomerRowById = async (customerId: string): Promise<CustomerRow | null> => {
    const result = await runReadQuery(
        `SELECT customer_id, email, created_at
         FROM customers
         WHERE customer_id = $1`,
        [customerId],
    );

    return (result.rows[0] as unknown as CustomerRow | undefined) ?? null;
};

/**
 * Looks up the suppression row for a normalised email. Opt-out has no
 * column on `customers` (db/schema.sql): membership of
 * `email_suppressions` *is* the opt-out state, which keeps one global
 * list for every sending path.
 *
 * @param emailNormalized - lower(trim(email)) of the customer.
 *
 * @returns The suppression row, or null when the address is not suppressed.
 *
 * @example
 * const row = await findSuppressionByEmail('hang.le@example.com')
 * console.log(row?.reason) // Output: 'bounce'
 */
export const findSuppressionByEmail = async (
    emailNormalized: string,
): Promise<SuppressionRow | null> => {
    const result = await runReadQuery(
        `SELECT email_normalized, reason, created_at
         FROM email_suppressions
         WHERE email_normalized = $1`,
        [emailNormalized],
    );

    return (result.rows[0] as unknown as SuppressionRow | undefined) ?? null;
};

/**
 * Reads one suppression row inside the preference transaction and locks
 * it until commit. The customer row is already locked by
 * findCustomerRowForUpdate, so this second lock keeps two different
 * callers from racing on the same address (two customers can share an
 * address only in theory, but the suppression table is global).
 *
 * @param tx - Open transaction holding the customer lock.
 * @param emailNormalized - lower(trim(email)) of the customer.
 *
 * @returns The suppression row, or null when the address is not suppressed.
 *
 * @example
 * const row = await findSuppressionRowForUpdate(tx, 'hang.le@example.com')
 * console.log(row?.reason) // Output: 'bounce'
 */
export const findSuppressionRowForUpdate = async (
    tx: Queryable,
    emailNormalized: string,
): Promise<SuppressionRow | null> => {
    const result = await tx.query(
        `SELECT email_normalized, reason, created_at
         FROM email_suppressions
         WHERE email_normalized = $1
         FOR UPDATE`,
        [emailNormalized],
    );

    return (result.rows[0] as unknown as SuppressionRow | undefined) ?? null;
};

/**
 * Adds or refreshes one suppression row. Re-opting out with a different
 * reason replaces the stored reason, so the list always says *why* the
 * address is blocked. `created_at` is preserved for an existing row
 * (ON CONFLICT leaves it untouched).
 *
 * @param tx - Open transaction holding the customer lock.
 * @param emailNormalized - lower(trim(email)) of the customer.
 * @param reason - Why the address is suppressed (table CHECK values).
 *
 * @returns The stored suppression row.
 *
 * @example
 * const row = await upsertSuppression(tx, 'hang.le@example.com', 'customer_requested')
 * console.log(row.reason) // Output: 'customer_requested'
 */
export const upsertSuppression = async (
    tx: Queryable,
    emailNormalized: string,
    reason: string,
): Promise<SuppressionRow> => {
    const result = await tx.query(
        `INSERT INTO email_suppressions (email_normalized, reason)
         VALUES ($1, $2)
         ON CONFLICT (email_normalized)
         DO UPDATE SET reason = EXCLUDED.reason
         RETURNING email_normalized, reason, created_at`,
        [emailNormalized, reason],
    );

    const row = result.rows[0];
    if (!row) {
        throw new Error('suppression UPSERT RETURNING produced no row');
    }

    return row as unknown as SuppressionRow;
};

/**
 * Removes the suppression row, which is what "opt back in" means for
 * this schema. Returns false when the address was not suppressed, so
 * the service can still report the resulting state honestly.
 *
 * @param tx - Open transaction holding the customer lock.
 * @param emailNormalized - lower(trim(email)) of the customer.
 *
 * @returns True when a suppression row was removed.
 *
 * @example
 * const removed = await deleteSuppression(tx, 'hang.le@example.com')
 * console.log(removed) // Output: true
 */
export const deleteSuppression = async (
    tx: Queryable,
    emailNormalized: string,
): Promise<boolean> => {
    const result = await tx.query(
        `DELETE FROM email_suppressions
         WHERE email_normalized = $1`,
        [emailNormalized],
    );

    return (result.rowCount ?? 0) > 0;
};

/** Shape of a customer row exposed by the directory CRUD endpoints. */
export interface CustomerDetailRow {
    customer_id: string;
    email: string;
    first_name: string | null;
    attributes: Record<string, unknown>;
    created_at: string;
}

export interface CreateCustomerInput {
    email: string;
    firstName?: string | null;
    attributes?: Record<string, unknown>;
}

export interface UpdateCustomerInput {
    email?: string;
    firstName?: string | null;
    attributes?: Record<string, unknown>;
}

export interface ListCustomerFilters {
    search?: string;
    limit: number;
    offset: number;
}

const _CUSTOMER_DETAIL_COLUMNS = `customer_id, email, first_name, attributes,
                                  created_at`;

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
 * Inserts one customer. `ON CONFLICT DO NOTHING` makes the duplicate
 * check race-safe: two concurrent requests for the same email can never
 * create two rows, and the loser gets `null` so the service can answer
 * 409 instead of a raw driver error.
 *
 * @param tx - Open transaction to run the INSERT on.
 * @param input - Validated customer fields; email is already lowercased.
 *
 * @returns The stored row, or null when the email already exists.
 *
 * @example
 * const row = await insertCustomerRow(tx, {
 *     email: 'hang.le@example.com',
 *     firstName: 'Hang',
 *     attributes: { city: 'Hanoi' },
 * })
 * console.log(row?.customer_id) // Output: '00000000-0000-4000-8000-000000000006'
 */
export const insertCustomerRow = async (
    tx: Queryable,
    input: CreateCustomerInput,
): Promise<CustomerDetailRow | null> => {
    const result = await tx.query(
        `INSERT INTO customers (email, first_name, attributes)
         VALUES ($1, $2, $3::jsonb)
         ON CONFLICT (email) DO NOTHING
         RETURNING ${_CUSTOMER_DETAIL_COLUMNS}`,
        [
            input.email,
            input.firstName ?? null,
            JSON.stringify(input.attributes ?? {}),
        ],
    );

    return (result.rows[0] as unknown as CustomerDetailRow | undefined) ?? null;
};

/**
 * Reads one customer for GET /v1/customers/{id} without locking.
 *
 * @param customerId - Primary key to look for.
 *
 * @returns The stored row, or null when it does not exist.
 *
 * @example
 * const row = await findCustomerDetailById(customerId)
 * console.log(row?.email) // Output: 'hang.le@example.com'
 */
export const findCustomerDetailById = async (
    customerId: string,
): Promise<CustomerDetailRow | null> => {
    const result = await runReadQuery(
        `SELECT ${_CUSTOMER_DETAIL_COLUMNS}
         FROM customers
         WHERE customer_id = $1`,
        [customerId],
    );

    return (result.rows[0] as unknown as CustomerDetailRow | undefined) ?? null;
};

/**
 * Reads one customer and locks it until the transaction ends, so two
 * writers cannot update or delete the same row concurrently.
 *
 * @param tx - Open transaction performing the mutation.
 * @param customerId - Primary key to lock.
 *
 * @returns The stored row, or null when the customer does not exist.
 *
 * @example
 * const row = await findCustomerDetailForUpdate(tx, customerId)
 * console.log(row?.attributes.city) // Output: 'Hanoi'
 */
export const findCustomerDetailForUpdate = async (
    tx: Queryable,
    customerId: string,
): Promise<CustomerDetailRow | null> => {
    const result = await tx.query(
        `SELECT ${_CUSTOMER_DETAIL_COLUMNS}
         FROM customers
         WHERE customer_id = $1
         FOR UPDATE`,
        [customerId],
    );

    return (result.rows[0] as unknown as CustomerDetailRow | undefined) ?? null;
};

/**
 * Reads one page of customers, newest first. The optional search
 * matches email or first name case-insensitively.
 *
 * @param filters - Escaped search term plus the LIMIT/OFFSET window.
 *
 * @returns At most `filters.limit` rows.
 *
 * @example
 * const rows = await listCustomerRows({ search: 'hang', limit: 20, offset: 0 })
 * console.log(rows[0]?.email) // Output: 'hang.le@example.com'
 */
export const listCustomerRows = async (
    filters: ListCustomerFilters,
): Promise<CustomerDetailRow[]> => {
    const searchPattern = filters.search ? _toLikePattern(filters.search) : null;

    const result = await runReadQuery(
        `SELECT ${_CUSTOMER_DETAIL_COLUMNS}
         FROM customers
         WHERE (
             $1::text IS NULL
             OR email ILIKE $1 ESCAPE '\\'
             OR first_name ILIKE $1 ESCAPE '\\'
         )
         ORDER BY created_at DESC, customer_id DESC
         LIMIT $2 OFFSET $3`,
        [searchPattern, filters.limit, filters.offset],
    );

    return result.rows as unknown as CustomerDetailRow[];
};

/**
 * Counts customers matching the same optional search as
 * listCustomerRows, so pagination totals and rows never disagree.
 *
 * @param search - Trimmed search text, or undefined for the whole table.
 *
 * @returns Number of matching rows.
 *
 * @example
 * const total = await countCustomerRows('hang')
 * console.log(total) // Output: 1
 */
export const countCustomerRows = async (search?: string): Promise<number> => {
    const searchPattern = search ? _toLikePattern(search) : null;

    const result = await runReadQuery(
        `SELECT COUNT(*) AS count
         FROM customers
         WHERE (
             $1::text IS NULL
             OR email ILIKE $1 ESCAPE '\\'
             OR first_name ILIKE $1 ESCAPE '\\'
         )`,
        [searchPattern],
    );

    const row = result.rows[0];
    return row ? Number(row.count) : 0;
};

/**
 * Applies a partial update to a customer. Omitted fields keep their
 * stored value; an explicit `firstName: null` clears the column, and a
 * supplied `attributes` object replaces the whole JSON document.
 *
 * @param tx - Open transaction holding the row lock.
 * @param customerId - Primary key to update.
 * @param input - Fields to change; undefined entries are left untouched.
 *
 * @returns The updated row, or null when the customer disappeared.
 *
 * @throws Error With code 23505 when the new email already exists.
 *
 * @example
 * const row = await updateCustomerRow(tx, customerId, { firstName: 'Hằng' })
 * console.log(row?.first_name) // Output: 'Hằng'
 */
export const updateCustomerRow = async (
    tx: Queryable,
    customerId: string,
    input: UpdateCustomerInput,
): Promise<CustomerDetailRow | null> => {
    const result = await tx.query(
        `UPDATE customers
         SET email = COALESCE($2::varchar, email),
             first_name = CASE WHEN $3::boolean THEN $4::varchar ELSE first_name END,
             attributes = CASE WHEN $5::boolean THEN $6::jsonb ELSE attributes END
         WHERE customer_id = $1
         RETURNING ${_CUSTOMER_DETAIL_COLUMNS}`,
        [
            customerId,
            input.email ?? null,
            input.firstName !== undefined,
            input.firstName ?? null,
            input.attributes !== undefined,
            input.attributes === undefined ? null : JSON.stringify(input.attributes),
        ],
    );

    return (result.rows[0] as unknown as CustomerDetailRow | undefined) ?? null;
};

/**
 * Deletes one customer. `email_logs.customer_id` is ON DELETE SET NULL
 * (db/schema.sql), so delivery history keeps its recipient email while
 * losing the now-deleted customer link.
 *
 * @param tx - Open transaction holding the row lock.
 * @param customerId - Primary key to delete.
 *
 * @returns True when a row was deleted.
 *
 * @example
 * const deleted = await deleteCustomerRow(tx, customerId)
 * console.log(deleted) // Output: true
 */
export const deleteCustomerRow = async (
    tx: Queryable,
    customerId: string,
): Promise<boolean> => {
    const result = await tx.query(
        `DELETE FROM customers
         WHERE customer_id = $1`,
        [customerId],
    );

    return (result.rowCount ?? 0) > 0;
};

/**
 * Maps a customer row onto the camelCase contract body
 * (docs/api-contract.md §2.4).
 *
 * @param row - Row read from the customers table.
 *
 * @returns Customer fields exactly as the contract names them.
 *
 * @example
 * const body = mapCustomerRowToResponse(row)
 * console.log(body.firstName) // Output: 'Hang'
 */
export const mapCustomerRowToResponse = (row: CustomerDetailRow) => ({
    customerId: row.customer_id,
    email: row.email,
    firstName: row.first_name,
    attributes: row.attributes,
    createdAt: row.created_at,
});
