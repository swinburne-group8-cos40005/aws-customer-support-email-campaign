import type { APIGatewayProxyEventV2WithJWTAuthorizer } from 'aws-lambda';

import { handler as createCustomerHandler } from '#handlers/create-customer';
import { handler as deleteCustomerHandler } from '#handlers/delete-customer';
import { handler as getCustomerHandler } from '#handlers/get-customer';
import { handler as listCustomersHandler } from '#handlers/list-customers';
import { handler as updateCustomerHandler } from '#handlers/update-customer';

import {
    createCustomer,
    deleteCustomer,
    getCustomer,
    listCustomers,
    updateCustomer,
} from '#services/customer.service';

import { ConflictError, NotFoundError } from '#utils/errors';




jest.mock('#services/customer.service', () => ({
    ...jest.requireActual('#services/customer.service'),
    listCustomers: jest.fn(),
    getCustomer: jest.fn(),
    createCustomer: jest.fn(),
    updateCustomer: jest.fn(),
    deleteCustomer: jest.fn(),
}));

const listCustomersMock = listCustomers as jest.Mock;
const getCustomerMock = getCustomer as jest.Mock;
const createCustomerMock = createCustomer as jest.Mock;
const updateCustomerMock = updateCustomer as jest.Mock;
const deleteCustomerMock = deleteCustomer as jest.Mock;

const CUSTOMER_ID = '00000000-0000-4000-8000-000000000006';

const row = (overrides: Record<string, unknown> = {}) => ({
    customer_id: CUSTOMER_ID,
    email: 'hang.le@example.com',
    first_name: 'Hang',
    attributes: { city: 'Hanoi' },
    created_at: '2026-09-06T03:00:00.000Z',
    ...overrides,
});

const event = (
    method: string,
    path: string,
    options: {
        body?: string;
        pathParameters?: Record<string, string>;
        queryStringParameters?: Record<string, string>;
    } = {},
): APIGatewayProxyEventV2WithJWTAuthorizer =>
    ({
        version: '2.0',
        routeKey: `${method} ${path}`,
        rawPath: path,
        requestContext: {
            http: { method, path },
            authorizer: { jwt: { claims: { sub: 'usr-agent-1' } } },
        },
        pathParameters: options.pathParameters,
        queryStringParameters: options.queryStringParameters,
        body: options.body,
    }) as unknown as APIGatewayProxyEventV2WithJWTAuthorizer;

const parse = (res: { statusCode: number; body: string }) =>
    JSON.parse(res.body) as Record<string, any>;

beforeEach(() => {
    listCustomersMock.mockReset();
    listCustomersMock.mockResolvedValue({
        data: [{ customerId: CUSTOMER_ID }],
        pagination: { currentPage: 1, totalPages: 1, totalItems: 1 },
    });

    getCustomerMock.mockReset();
    getCustomerMock.mockResolvedValue({
        customerId: CUSTOMER_ID,
        email: 'hang.le@example.com',
    });

    createCustomerMock.mockReset();
    createCustomerMock.mockResolvedValue(row());

    updateCustomerMock.mockReset();
    updateCustomerMock.mockResolvedValue(row({ first_name: 'Hằng' }));

    deleteCustomerMock.mockReset();
    deleteCustomerMock.mockResolvedValue(undefined);
});

describe('GET /v1/customers (handler composition)', () => {
    test('200: parses search/page/limit and returns the page', async () => {
        const res = await listCustomersHandler(
            event('GET', '/v1/customers', {
                queryStringParameters: { search: 'hang', page: '2', limit: '10' },
            }),
        );

        expect(res.statusCode).toBe(200);
        expect(listCustomersMock).toHaveBeenCalledWith({ search: 'hang', page: 2, limit: 10 });
        expect(parse(res).pagination.totalItems).toBe(1);
    });

    test('400: limit above the 100 ceiling', async () => {
        const res = await listCustomersHandler(
            event('GET', '/v1/customers', { queryStringParameters: { limit: '101' } }),
        );

        expect(res.statusCode).toBe(400);
        expect(parse(res).error).toMatchObject({
            code: 'VALIDATION_ERROR',
            details: { field: 'limit' },
        });
    });

    test('500: unexpected failure maps to INTERNAL_ERROR', async () => {
        listCustomersMock.mockRejectedValue(new Error('connection refused'));

        const res = await listCustomersHandler(event('GET', '/v1/customers'));

        expect(res.statusCode).toBe(500);
        expect(parse(res).error.code).toBe('INTERNAL_ERROR');
    });
});

describe('POST /v1/customers (handler composition)', () => {
    test('201: lowercases the email and passes the caller identity', async () => {
        const res = await createCustomerHandler(
            event('POST', '/v1/customers', {
                body: JSON.stringify({
                    email: '  Hang.Le@Example.com ',
                    firstName: 'Hang',
                    attributes: { city: 'Hanoi' },
                }),
            }),
        );

        expect(res.statusCode).toBe(201);
        expect(createCustomerMock).toHaveBeenCalledWith({
            email: 'hang.le@example.com',
            firstName: 'Hang',
            attributes: { city: 'Hanoi' },
            userId: 'usr-agent-1',
        });
        expect(parse(res).customerId).toBe(CUSTOMER_ID);
    });

    test('400: missing email', async () => {
        const res = await createCustomerHandler(
            event('POST', '/v1/customers', { body: JSON.stringify({ firstName: 'Hang' }) }),
        );

        expect(res.statusCode).toBe(400);
        expect(parse(res).error.details).toMatchObject({ field: 'email' });
        expect(createCustomerMock).not.toHaveBeenCalled();
    });

    test('409: duplicate email', async () => {
        createCustomerMock.mockRejectedValue(
            new ConflictError('A customer with email hang.le@example.com already exists.'),
        );

        const res = await createCustomerHandler(
            event('POST', '/v1/customers', {
                body: JSON.stringify({ email: 'hang.le@example.com' }),
            }),
        );

        expect(res.statusCode).toBe(409);
        expect(parse(res).error.code).toBe('CONFLICT');
    });
});

describe('GET /v1/customers/{id} (handler composition)', () => {
    test('200: returns the customer', async () => {
        const res = await getCustomerHandler(
            event('GET', '/v1/customers/{id}', { pathParameters: { id: CUSTOMER_ID } }),
        );

        expect(res.statusCode).toBe(200);
        expect(getCustomerMock).toHaveBeenCalledWith(CUSTOMER_ID);
    });

    test('400: path id is not a UUID', async () => {
        const res = await getCustomerHandler(
            event('GET', '/v1/customers/{id}', { pathParameters: { id: 'nope' } }),
        );

        expect(res.statusCode).toBe(400);
        expect(parse(res).error.details).toMatchObject({ field: 'id' });
    });

    test('404: customer does not exist', async () => {
        getCustomerMock.mockRejectedValue(new NotFoundError('customer', CUSTOMER_ID));

        const res = await getCustomerHandler(
            event('GET', '/v1/customers/{id}', { pathParameters: { id: CUSTOMER_ID } }),
        );

        expect(res.statusCode).toBe(404);
        expect(parse(res).error.details).toMatchObject({ field: 'customerId' });
    });
});

describe('PUT /v1/customers/{id} (handler composition)', () => {
    test('200: validates the patch and returns the updated customer', async () => {
        const res = await updateCustomerHandler(
            event('PUT', '/v1/customers/{id}', {
                pathParameters: { id: CUSTOMER_ID },
                body: JSON.stringify({ firstName: 'Hằng' }),
            }),
        );

        expect(res.statusCode).toBe(200);
        expect(updateCustomerMock).toHaveBeenCalledWith({
            customerId: CUSTOMER_ID,
            firstName: 'Hằng',
            userId: 'usr-agent-1',
        });
        expect(parse(res).firstName).toBe('Hằng');
    });

    test('400: empty patch is rejected', async () => {
        const res = await updateCustomerHandler(
            event('PUT', '/v1/customers/{id}', {
                pathParameters: { id: CUSTOMER_ID },
                body: JSON.stringify({}),
            }),
        );

        expect(res.statusCode).toBe(400);
        expect(updateCustomerMock).not.toHaveBeenCalled();
    });

    test('409: the new email belongs to another customer', async () => {
        updateCustomerMock.mockRejectedValue(
            new ConflictError('A customer with email taken@example.com already exists.'),
        );

        const res = await updateCustomerHandler(
            event('PUT', '/v1/customers/{id}', {
                pathParameters: { id: CUSTOMER_ID },
                body: JSON.stringify({ email: 'taken@example.com' }),
            }),
        );

        expect(res.statusCode).toBe(409);
        expect(parse(res).error.code).toBe('CONFLICT');
    });

    test('404: customer does not exist', async () => {
        updateCustomerMock.mockRejectedValue(new NotFoundError('customer', CUSTOMER_ID));

        const res = await updateCustomerHandler(
            event('PUT', '/v1/customers/{id}', {
                pathParameters: { id: CUSTOMER_ID },
                body: JSON.stringify({ firstName: 'Hằng' }),
            }),
        );

        expect(res.statusCode).toBe(404);
    });
});

describe('DELETE /v1/customers/{id} (handler composition)', () => {
    test('204: deletes the customer', async () => {
        const res = await deleteCustomerHandler(
            event('DELETE', '/v1/customers/{id}', { pathParameters: { id: CUSTOMER_ID } }),
        );

        expect(res.statusCode).toBe(204);
        expect(res.body).toBe('');
        expect(deleteCustomerMock).toHaveBeenCalledWith(CUSTOMER_ID, 'usr-agent-1');
    });

    test('404: customer does not exist', async () => {
        deleteCustomerMock.mockRejectedValue(new NotFoundError('customer', CUSTOMER_ID));

        const res = await deleteCustomerHandler(
            event('DELETE', '/v1/customers/{id}', { pathParameters: { id: CUSTOMER_ID } }),
        );

        expect(res.statusCode).toBe(404);
    });
});
