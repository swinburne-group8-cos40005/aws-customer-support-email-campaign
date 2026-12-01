import type { APIGatewayProxyResult } from 'aws-lambda';

import { ApiError } from '#utils/errors';
import { buildErrorResponse } from '#utils/http';




/**
 * Errors that mean "the database cannot be reached right now" rather than
 * "the request is wrong". `docs/api-contract.md` §1.4 promises these as
 * `503 DB_UNAVAILABLE`; without this mapping they surface as a generic 500
 * (or, when the connect timeout equals the Lambda timeout, as a silent
 * `Status: timeout` in CloudWatch with no application error at all).
 *
 * - network codes from Node (ECONNREFUSED, ETIMEDOUT, ...)
 * - SQLSTATE class 08 — connection exception
 * - SQLSTATE 57P01/57P02/57P03 — admin/crash shutdown, cannot connect now
 * - SQLSTATE 53300 — too many connections
 */
const DATABASE_UNAVAILABLE_CODES = new Set([
    'ECONNREFUSED',
    'ECONNRESET',
    'EHOSTUNREACH',
    'ENETUNREACH',
    'ETIMEDOUT',
    'EAI_AGAIN',
    'ENOTFOUND',
    '53300',
    '57P01',
    '57P02',
    '57P03',
]);

const isDatabaseUnavailable = (err: unknown): boolean => {
    if (typeof err !== 'object' || err === null) {
        return false;
    }

    const { code, message } = err as { code?: unknown; message?: unknown };

    if (typeof code === 'string') {
        if (DATABASE_UNAVAILABLE_CODES.has(code)) {
            return true;
        }
        // SQLSTATE class 08: connection exception (08000, 08003, 08006, ...).
        if (/^08[0-9A-Z]{3}$/.test(code)) {
            return true;
        }
    }

    // pg's Pool raises this when a connect exceeds connectionTimeoutMillis.
    return (
        typeof message === 'string' &&
        /timeout exceeded when trying to connect/i.test(message)
    );
};

/**
 * Error-mapping step of the request pipeline: converts anything the
 * controller threw into the contract's error envelope
 * (docs/api-contract.md §1.3). ApiError (and subclasses) map
 * field-for-field; a database that cannot be reached maps to the
 * documented 503 DB_UNAVAILABLE; anything else is a bug — logged with
 * stack for CloudWatch, answered with a generic 500 so internals never
 * leak. Never throws, so the handler can log and answer unconditionally.
 *
 * @param err - Whatever the pipeline steps threw.
 *
 * @returns A complete error response per the contract envelope.
 *
 * @example
 * const response = mapErrorToResponse(new NotFoundError('template', TEMPLATE_ID))
 * console.log(response.statusCode) // Output: 404
 * console.log(JSON.parse(response.body).error.code) // Output: 'RESOURCE_NOT_FOUND'
 */
export const mapErrorToResponse = (err: unknown): APIGatewayProxyResult => {
    if (err instanceof ApiError) {
        return buildErrorResponse(err.statusCode, err.code, err.message, err.details);
    }

    if (isDatabaseUnavailable(err)) {
        console.error('database unavailable', err);
        return buildErrorResponse(
            503,
            'DB_UNAVAILABLE',
            'The database is temporarily unavailable; retry with backoff.',
        );
    }

    console.error('unhandled error', err);
    return buildErrorResponse(500, 'INTERNAL_ERROR', 'Unexpected server error.');
};
