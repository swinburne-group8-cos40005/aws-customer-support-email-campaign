import type { APIGatewayProxyResult } from 'aws-lambda';

import { mapErrorToResponse } from '#http/error-mapping';
import { NotFoundError } from '#utils/errors';




const parseError = (result: APIGatewayProxyResult): { code: string; message: string } =>
    (JSON.parse(result.body) as { error: { code: string; message: string } }).error;

const errorWithCode = (code: string): Error => Object.assign(new Error('database error'), { code });

describe('mapErrorToResponse', () => {
    let consoleError: jest.SpyInstance;

    beforeEach(() => {
        consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    });

    afterEach(() => {
        consoleError.mockRestore();
    });

    test('ApiError keeps its contract fields', () => {
        const result = mapErrorToResponse(new NotFoundError('template', '22222222-2222-4000-8000-000000000001'));

        expect(result.statusCode).toBe(404);
        expect(parseError(result).code).toBe('RESOURCE_NOT_FOUND');
    });

    test('unknown error maps to 500 INTERNAL_ERROR', () => {
        const result = mapErrorToResponse(new Error('boom'));

        expect(result.statusCode).toBe(500);
        expect(parseError(result)).toEqual({
            code: 'INTERNAL_ERROR',
            message: 'Unexpected server error.',
        });
    });

    test.each([
        'ECONNREFUSED',
        'ECONNRESET',
        'EHOSTUNREACH',
        'ENETUNREACH',
        'ETIMEDOUT',
        'EAI_AGAIN',
        'ENOTFOUND',
    ])('network code %s maps to 503 DB_UNAVAILABLE', (code) => {
        const result = mapErrorToResponse(errorWithCode(code));

        expect(result.statusCode).toBe(503);
        expect(parseError(result)).toEqual({
            code: 'DB_UNAVAILABLE',
            message: 'The database is temporarily unavailable; retry with backoff.',
        });
    });

    test.each(['08000', '08003', '08006', '08P01'])(
        'SQLSTATE connection exception %s maps to 503',
        (code) => {
            expect(mapErrorToResponse(errorWithCode(code)).statusCode).toBe(503);
        },
    );

    test.each(['57P01', '57P02', '57P03', '53300'])(
        'SQLSTATE server availability %s maps to 503',
        (code) => {
            expect(mapErrorToResponse(errorWithCode(code)).statusCode).toBe(503);
        },
    );

    test('pg connect timeout message maps to 503 even without a code', () => {
        const result = mapErrorToResponse(new Error('timeout exceeded when trying to connect'));

        expect(result.statusCode).toBe(503);
        expect(parseError(result).code).toBe('DB_UNAVAILABLE');
    });

    test('pg-pool socket timeout wrapper (with cause) maps to 503', () => {
        // Observed live: pg-pool wraps the socket failure this way when the
        // instance is stopped while the client is still connecting.
        const err = new Error('Connection terminated due to connection timeout', {
            cause: new Error('Connection terminated unexpectedly'),
        });

        const result = mapErrorToResponse(err);

        expect(result.statusCode).toBe(503);
        expect(parseError(result).code).toBe('DB_UNAVAILABLE');
    });

    test('connection dropped on an open socket maps to 503', () => {
        const result = mapErrorToResponse(new Error('Connection terminated unexpectedly'));

        expect(result.statusCode).toBe(503);
    });

    test('nested cause with a network code maps to 503', () => {
        const err = new Error('query failed', { cause: errorWithCode('ECONNRESET') });

        expect(mapErrorToResponse(err).statusCode).toBe(503);
    });

    test('nested non-availability cause stays 500', () => {
        const err = new Error('query failed', { cause: errorWithCode('23505') });

        expect(mapErrorToResponse(err).statusCode).toBe(500);
    });

    test('non-availability database error stays 500', () => {
        // 23505 = unique_violation: a real fault in the query, not an outage.
        const result = mapErrorToResponse(errorWithCode('23505'));

        expect(result.statusCode).toBe(500);
        expect(parseError(result).code).toBe('INTERNAL_ERROR');
    });

    test.each([null, undefined, 'connection refused'])(
        'non-error value %p maps to 500',
        (value) => {
            expect(mapErrorToResponse(value).statusCode).toBe(500);
        },
    );

    test('logs the underlying error when the database is unavailable', () => {
        const err = errorWithCode('ECONNREFUSED');

        mapErrorToResponse(err);

        expect(consoleError).toHaveBeenCalledWith('database unavailable', err);
    });
});
