import type { APIGatewayProxyEventV2 } from 'aws-lambda';

import { buildHealthResponse, handler } from '#handlers/health';

const makeEvent = (): APIGatewayProxyEventV2 =>
    ({
        requestContext: {
            http: { method: 'GET', path: '/v1/health' },
        },
    }) as unknown as APIGatewayProxyEventV2;

describe('GET /v1/health', () => {
    const originalEnv = { ...process.env };

    afterEach(() => {
        process.env = { ...originalEnv };
        jest.restoreAllMocks();
    });

    it('returns a liveness payload with the deployed environment and version', () => {
        process.env.ENVIRONMENT_NAME = 'dev';
        process.env.SERVICE_VERSION = 'v2026.12.03-abc1234';

        const response = buildHealthResponse(new Date('2026-12-03T11:45:00.000Z'));

        expect(response.statusCode).toBe(200);
        expect(response.headers).toEqual({
            'content-type': 'application/json',
            'cache-control': 'no-store',
        });
        expect(JSON.parse(response.body)).toEqual({
            status: 'ok',
            service: 'csep-api',
            environment: 'dev',
            version: 'v2026.12.03-abc1234',
            timestamp: '2026-12-03T11:45:00.000Z',
        });
    });

    it('falls back to unknown when the deployment metadata is missing', () => {
        delete process.env.ENVIRONMENT_NAME;
        delete process.env.SERVICE_VERSION;

        const body = JSON.parse(
            buildHealthResponse(new Date('2026-12-03T11:45:00.000Z')).body,
        );

        expect(body.environment).toBe('unknown');
        expect(body.version).toBe('unknown');
    });

    it('treats blank deployment metadata as unknown', () => {
        process.env.ENVIRONMENT_NAME = '   ';
        process.env.SERVICE_VERSION = '';

        const body = JSON.parse(
            buildHealthResponse(new Date('2026-12-03T11:45:00.000Z')).body,
        );

        expect(body.environment).toBe('unknown');
        expect(body.version).toBe('unknown');
    });

    it('logs one request summary line per invocation', async () => {
        process.env.ENVIRONMENT_NAME = 'dev';
        process.env.SERVICE_VERSION = 'v2026.12.03-abc1234';
        const log = jest.spyOn(console, 'log').mockImplementation(() => undefined);

        const response = await handler(makeEvent() as never);

        expect(response.statusCode).toBe(200);
        expect(log).toHaveBeenCalledWith(
            expect.stringMatching(/^GET \/v1\/health -> 200 \(\d+ms\)$/),
        );
    });
});
