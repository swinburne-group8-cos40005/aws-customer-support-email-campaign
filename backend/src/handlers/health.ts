import type { APIGatewayProxyResult } from 'aws-lambda';

import type { ApiEvent } from '#http/auth';

import { logRequestSummary } from '#http/request-logging';

const SERVICE_NAME = 'csep-api';

const _readEnv = (name: string): string => process.env[name]?.trim() || 'unknown';

/**
 * Builds the liveness payload returned by `GET /v1/health`.
 *
 * Deliberately does not touch the database: the dev RDS instance is stopped
 * between sessions, so a DB probe would report the API as down while it is
 * actually healthy. The smoke test uses this endpoint to prove API Gateway →
 * Lambda wiring, not data availability.
 *
 * @param now - Clock override for deterministic tests.
 *
 * @returns `200` with `status`, `service`, `environment`, `version` and
 *          `timestamp`.
 *
 * @example
 * const response = buildHealthResponse(new Date('2026-12-03T00:00:00.000Z'))
 * console.log(JSON.parse(response.body).status) // Output: ok
 */
export const buildHealthResponse = (
    now: Date = new Date(),
): APIGatewayProxyResult => ({
    statusCode: 200,
    headers: {
        'content-type': 'application/json',
        'cache-control': 'no-store',
    },
    body: JSON.stringify({
        status: 'ok',
        service: SERVICE_NAME,
        environment: _readEnv('ENVIRONMENT_NAME'),
        version: _readEnv('SERVICE_VERSION'),
        timestamp: now.toISOString(),
    }),
});

/**
 * Lambda entry point wired to GET /v1/health in infra/api.yaml
 * (Handler: health.handler). The route has `AuthorizationType: NONE`, so the
 * post-deploy smoke test can call it without a Cognito token.
 *
 * @param event - HTTP API v2 event forwarded by API Gateway.
 *
 * @returns The health response; never rejects.
 *
 * @example
 * const response = await handler(event)
 * console.log(response.statusCode) // Output: 200
 */
export const handler = async (event: ApiEvent): Promise<APIGatewayProxyResult> => {
    const startedAtMs = Date.now();
    const response = buildHealthResponse();
    logRequestSummary(event, response, startedAtMs);
    return response;
};
