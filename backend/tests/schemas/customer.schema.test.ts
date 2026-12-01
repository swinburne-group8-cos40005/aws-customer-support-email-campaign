import {
    createCustomerSchema,
    customerAttributesSchema,
    listCustomersQuerySchema,
    updateCustomerSchema,
} from '#schemas/customer.schema';




describe('createCustomerSchema', () => {
    test('trims and lowercases the email and defaults optional fields away', () => {
        const body = createCustomerSchema.parse({ email: '  Hang.Le@Example.com ' });

        expect(body).toEqual({ email: 'hang.le@example.com' });
    });

    test('normalises an empty first name to null', () => {
        const body = createCustomerSchema.parse({
            email: 'hang.le@example.com',
            firstName: '   ',
        });

        expect(body.firstName).toBeNull();
    });

    test('rejects an invalid email address', () => {
        const result = createCustomerSchema.safeParse({ email: 'not-an-email' });

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error.issues[0]?.path).toEqual(['email']);
        }
    });

    test('rejects an attribute key that is not an identifier', () => {
        const result = createCustomerSchema.safeParse({
            email: 'hang.le@example.com',
            attributes: { 'city-name': 'Hanoi' },
        });

        expect(result.success).toBe(false);
    });
});

describe('customerAttributesSchema', () => {
    test('accepts strings, finite numbers and booleans', () => {
        const result = customerAttributesSchema.safeParse({
            city: 'Hanoi',
            points: 200,
            vip: true,
        });

        expect(result.success).toBe(true);
    });

    test('rejects non-finite numbers', () => {
        const result = customerAttributesSchema.safeParse({ points: Number.POSITIVE_INFINITY });

        expect(result.success).toBe(false);
    });

    test('rejects more than 50 keys', () => {
        const attributes = Object.fromEntries(
            Array.from({ length: 51 }, (_, index) => [`key${index}`, 'value']),
        );

        const result = customerAttributesSchema.safeParse(attributes);

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error.issues[0]?.message).toContain('at most 50 keys');
        }
    });
});

describe('updateCustomerSchema', () => {
    test('accepts an explicit null first name', () => {
        const body = updateCustomerSchema.parse({ firstName: null });

        expect(body).toEqual({ firstName: null });
    });

    test('rejects an empty patch', () => {
        const result = updateCustomerSchema.safeParse({});

        expect(result.success).toBe(false);
        if (!result.success) {
            expect(result.error.issues[0]?.message).toContain('At least one');
        }
    });
});

describe('listCustomersQuerySchema', () => {
    test('applies the pagination defaults and coerces numeric strings', () => {
        expect(listCustomersQuerySchema.parse({})).toEqual({ page: 1, limit: 20 });

        expect(listCustomersQuerySchema.parse({ page: '3', limit: '50' })).toEqual({
            page: 3,
            limit: 50,
        });
    });

    test('rejects page zero and a limit above 100', () => {
        expect(listCustomersQuerySchema.safeParse({ page: '0' }).success).toBe(false);
        expect(listCustomersQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    });
});
