import { z } from 'zod';




/**
 * Attribute keys become JSONB keys and template placeholders, so they
 * share one conservative identifier shape.
 */
const customerAttributeKeySchema = z
    .string()
    .min(1, 'attribute keys must not be empty.')
    .max(64, 'attribute keys must be at most 64 characters.')
    .regex(
        /^[A-Za-z][A-Za-z0-9_]*$/,
        'attribute keys must start with a letter and contain only letters, digits or underscores.',
    );

const customerAttributeValueSchema = z.union([
    z
        .string({ invalid_type_error: 'attribute values must be strings, numbers or booleans.' })
        .max(500, 'attribute values must be at most 500 characters.'),
    z.number({ invalid_type_error: 'attribute values must be strings, numbers or booleans.' })
        .finite('attribute values must be finite numbers.'),
    z.boolean({ invalid_type_error: 'attribute values must be strings, numbers or booleans.' }),
]);

/**
 * The `attributes` JSON object stored on `customers` (db/schema.sql).
 * Capped at 50 keys so one request cannot bloat the row or an audit
 * snapshot.
 */
export const customerAttributesSchema = z
    .record(customerAttributeKeySchema, customerAttributeValueSchema)
    .refine((attributes) => Object.keys(attributes).length <= 50, {
        message: 'attributes must contain at most 50 keys.',
        path: ['attributes'],
    });

export type CustomerAttributes = z.infer<typeof customerAttributesSchema>;

/**
 * Emails are stored lowercase so the UNIQUE constraint on
 * `customers.email` behaves case-insensitively and the suppression
 * lookup (`lower(trim(email))`) agrees with the stored value.
 */
const customerEmailSchema = z
    .string({ invalid_type_error: 'email must be a string.' })
    .trim()
    .min(1, 'email is required.')
    .max(255, 'email must be at most 255 characters.')
    .email('email must be a valid email address.')
    .toLowerCase();

/**
 * An empty first name is normalised to null: the column is optional,
 * and `''` would otherwise render as an empty placeholder.
 */
const customerFirstNameSchema = z
    .string({ invalid_type_error: 'firstName must be a string.' })
    .trim()
    .max(100, 'firstName must be at most 100 characters.')
    .transform((value) => (value === '' ? null : value))
    .nullable();

/**
 * Request body for POST /v1/customers — docs/api-contract.md §2.4.
 */
export const createCustomerSchema = z.object({
    email: customerEmailSchema,
    firstName: customerFirstNameSchema.optional(),
    attributes: customerAttributesSchema.optional(),
});

export type CreateCustomerBody = z.infer<typeof createCustomerSchema>;

/**
 * Request body for PUT /v1/customers/{id} — docs/api-contract.md §2.4.
 * Every field is optional (partial update) but an empty body is
 * rejected: a no-op write would still emit an audit row.
 */
export const updateCustomerSchema = z
    .object({
        email: customerEmailSchema.optional(),
        firstName: customerFirstNameSchema.optional(),
        attributes: customerAttributesSchema.optional(),
    })
    .refine(
        (body) => body.email !== undefined
            || body.firstName !== undefined
            || body.attributes !== undefined,
        {
            message: 'At least one of email, firstName or attributes is required.',
            path: ['body'],
        },
    );

export type UpdateCustomerBody = z.infer<typeof updateCustomerSchema>;

/**
 * Query string for GET /v1/customers — docs/api-contract.md §2.4.
 * Mirrors the campaign list's pagination block.
 */
export const listCustomersQuerySchema = z.object({
    search: z
        .string({ invalid_type_error: 'search must be a string.' })
        .trim()
        .max(255, 'search must be at most 255 characters.')
        .optional(),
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

export type ListCustomersQuery = z.infer<typeof listCustomersQuerySchema>;
