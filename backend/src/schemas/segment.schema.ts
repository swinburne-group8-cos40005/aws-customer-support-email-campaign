import { z } from 'zod';




/**
 * Request body for POST /v1/segments — docs/api-contract.md §2.3.
 * `rules` is the audience filter tree the dispatcher evaluates at
 * dispatch time (db/schema.sql); the API validates that it is a JSON
 * object and otherwise stores it verbatim, because the rule vocabulary
 * belongs to the segment domain, not to this endpoint.
 */
export const createSegmentSchema = z.object({
    name: z
        .string({ invalid_type_error: 'name must be a string.' })
        .trim()
        .min(1, 'name is required.')
        .max(150, 'name must be at most 150 characters.'),
    description: z
        .string({ invalid_type_error: 'description must be a string.' })
        .max(2000, 'description must be at most 2000 characters.')
        .optional(),
    rules: z
        .record(z.unknown())
        .default({}),
});

export type CreateSegmentBody = z.infer<typeof createSegmentSchema>;

/**
 * Request body for PUT /v1/segments/{id} — docs/api-contract.md §2.3.
 * Every field is optional (partial update) but an empty body is
 * rejected: a request that changes nothing is a client bug, not a no-op
 * write that would still emit an audit row.
 */
export const updateSegmentSchema = z
    .object({
        name: z
            .string({ invalid_type_error: 'name must be a string.' })
            .trim()
            .min(1, 'name is required.')
            .max(150, 'name must be at most 150 characters.')
            .optional(),
        description: z
            .string({ invalid_type_error: 'description must be a string.' })
            .max(2000, 'description must be at most 2000 characters.')
            .optional(),
        rules: z
            .record(z.unknown())
            .optional(),
    })
    .refine(
        (body) => body.name !== undefined
            || body.description !== undefined
            || body.rules !== undefined,
        {
            message: 'At least one of name, description or rules is required.',
            path: ['body'],
        },
    );

export type UpdateSegmentBody = z.infer<typeof updateSegmentSchema>;

/**
 * Request body for POST /v1/segments/{id}/customers —
 * docs/api-contract.md §2.3. Ids must be unique so `addedCount` reports
 * how many memberships were actually created, not how many were sent.
 */
export const addSegmentCustomersSchema = z.object({
    customerIds: z
        .array(
            z.string({ invalid_type_error: 'customerIds must contain strings.' })
                .uuid('customerIds must contain UUIDs.'),
            { invalid_type_error: 'customerIds must be an array.' },
        )
        .min(1, 'customerIds must contain at least 1 id.')
        .max(100, 'customerIds must contain at most 100 ids.')
        .refine(
            (ids) => new Set(ids).size === ids.length,
            'customerIds must not contain duplicates.',
        ),
});

export type AddSegmentCustomersBody = z.infer<typeof addSegmentCustomersSchema>;

/**
 * Query parameters for GET /v1/segments/{id}/customers —
 * docs/api-contract.md §2.3. API Gateway hands every value over as a
 * string, hence `coerce`; `limit` is capped at 100 so one request can
 * never ask for the whole membership.
 */
export const listSegmentMembersQuerySchema = z.object({
    search: z
        .string({ invalid_type_error: 'search must be a string.' })
        .trim()
        .max(200, 'search must be at most 200 characters.')
        .default(''),
    page: z.coerce
        .number({ invalid_type_error: 'page must be a number.' })
        .int('page must be an integer.')
        .min(1, 'page must be at least 1.')
        .default(1),
    limit: z.coerce
        .number({ invalid_type_error: 'limit must be a number.' })
        .int('limit must be an integer.')
        .min(1, 'limit must be at least 1.')
        .max(100, 'limit must be at most 100.')
        .default(20),
});

export type ListSegmentMembersQuery = z.infer<typeof listSegmentMembersQuerySchema>;
