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

export const updateSegmentSchema = z.object({
    name: z.string().trim().min(1).max(150).optional(),
    description: z.string().max(2000).optional(),
    rules: z.record(z.unknown()).optional(),
}).refine((body) => Object.keys(body).length > 0, 'At least one field is required.');

export const addSegmentCustomersSchema = z.object({
    customerIds: z.array(z.string().uuid()).min(1).max(100).refine(
        (ids) => new Set(ids).size === ids.length,
        'customerIds must not contain duplicates.',
    ),
});

export const listSegmentMembersQuerySchema = z.object({
    search: z.string().trim().max(200).default(''),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateSegmentBody = z.infer<typeof createSegmentSchema>;
