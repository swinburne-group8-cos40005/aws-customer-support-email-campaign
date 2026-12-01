import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import type { UnsubscribeDependencies } from '#services/unsubscribe.service';

import { handlePublicUnsubscribe, handler as lambdaHandler } from '#handlers/public-unsubscribe';
import { clearCachedUnsubscribeSecret } from '#config/unsubscribe-secret';
import {
    appendUnsubscribeFooter,
    buildRawMimeMessage,
} from '#services/ses-sender';
import {
    buildUnsubscribeUrl,
    generateUnsubscribeToken,
    UnsubscribeTokenError,
    verifyUnsubscribeToken,
} from '#utils/unsubscribe-token';

const SECRET = 'super-secret-test-signing-key-123456';
const CUSTOMER_ID = '33333333-3333-4333-8333-333333333333';
const CAMPAIGN_ID = '11111111-1111-4111-8111-111111111111';

const makeEvent = (input: {
    method: string;
    token?: string;
    accept?: string;
    acceptHeader?: 'accept' | 'Accept';
    body?: string;
    contentType?: string;
    contentTypeHeader?: 'content-type' | 'Content-Type';
    isBase64Encoded?: boolean;
}): APIGatewayProxyEventV2 =>
    ({
        requestContext: { http: { method: input.method } },
        queryStringParameters: input.token ? { token: input.token } : undefined,
        headers: {
            ...(input.accept ? { [input.acceptHeader ?? 'accept']: input.accept } : {}),
            ...(input.contentType
                ? { [input.contentTypeHeader ?? 'content-type']: input.contentType }
                : {}),
        },
        body: input.body,
        isBase64Encoded: input.isBase64Encoded ?? false,
    }) as unknown as APIGatewayProxyEventV2;

describe('unsubscribe-token utility', () => {
    it('generates and verifies a valid signed token', () => {
        const token = generateUnsubscribeToken(
            {
                customerId: CUSTOMER_ID,
                campaignId: CAMPAIGN_ID,
                ttlSeconds: 3600,
                nowSeconds: 1_700_000_000,
            },
            SECRET,
        );

        const payload = verifyUnsubscribeToken(token, SECRET, 1_700_000_100);
        expect(payload).toEqual({
            customerId: CUSTOMER_ID,
            campaignId: CAMPAIGN_ID,
            exp: 1_700_003_600,
        });
    });

    it('rejects expired tokens with 401', () => {
        const token = generateUnsubscribeToken(
            {
                customerId: CUSTOMER_ID,
                campaignId: CAMPAIGN_ID,
                ttlSeconds: 60,
                nowSeconds: 1_700_000_000,
            },
            SECRET,
        );

        expect(() =>
            verifyUnsubscribeToken(token, SECRET, 1_700_000_061),
        ).toThrow(UnsubscribeTokenError);

        try {
            verifyUnsubscribeToken(token, SECRET, 1_700_000_061);
        } catch (err) {
            expect(err).toBeInstanceOf(UnsubscribeTokenError);
            expect((err as UnsubscribeTokenError).statusCode).toBe(401);
            expect((err as UnsubscribeTokenError).code).toBe('expired');
        }
    });

    it('rejects tampered payload or signature with 401', () => {
        const token = generateUnsubscribeToken(
            { customerId: CUSTOMER_ID, campaignId: CAMPAIGN_ID },
            SECRET,
        );
        const [payloadPart = '', sigPart = ''] = token.split('.');
        expect(sigPart.length).toBeGreaterThan(0);
        const flippedSig =
            (sigPart[0] === 'a' ? 'b' : 'a') + sigPart.slice(1);

        try {
            verifyUnsubscribeToken(`${payloadPart}.${flippedSig}`, SECRET);
            fail('Expected tampered token to throw');
        } catch (err) {
            expect(err).toBeInstanceOf(UnsubscribeTokenError);
            expect((err as UnsubscribeTokenError).statusCode).toBe(401);
            expect((err as UnsubscribeTokenError).code).toBe('invalid_signature');
        }
    });
});

describe('public-unsubscribe handler', () => {
    it('unsubscribes idempotently on first and repeat clicks without leaking customer details', async () => {
        const token = generateUnsubscribeToken(
            { customerId: CUSTOMER_ID, campaignId: CAMPAIGN_ID },
            SECRET,
        );

        let suppressed = false;
        const deps: UnsubscribeDependencies = {
            getSigningSecret: jest.fn(async () => SECRET),
            suppressCustomer: jest.fn(async () => {
                const alreadyUnsubscribed = suppressed;
                suppressed = true;
                return { found: true, alreadyUnsubscribed };
            }),
        };

        // First click: RFC 8058 POST
        const first = await handlePublicUnsubscribe(
            makeEvent({
                method: 'POST',
                token,
                contentType: 'application/x-www-form-urlencoded',
                body: 'List-Unsubscribe=One-Click',
            }),
            deps,
        );
        expect(first.statusCode).toBe(200);
        expect(JSON.parse(first.body as string)).toEqual({
            status: 'unsubscribed',
            alreadyUnsubscribed: false,
        });

        // Repeat click: browser GET
        const repeat = await handlePublicUnsubscribe(
            makeEvent({ method: 'GET', token, accept: 'text/html' }),
            deps,
        );
        expect(repeat.statusCode).toBe(200);
        expect(repeat.headers?.['content-type']).toContain('text/html');
        expect(repeat.body).not.toContain(CUSTOMER_ID);
    });

    it('returns 400 on missing/malformed token and 401 on tampered token', async () => {
        const deps: UnsubscribeDependencies = {
            getSigningSecret: jest.fn(async () => SECRET),
            suppressCustomer: jest.fn(),
        };

        const missing = await handlePublicUnsubscribe(
            makeEvent({ method: 'GET', accept: 'application/json' }),
            deps,
        );
        expect(missing.statusCode).toBe(400);

        const tampered = await handlePublicUnsubscribe(
            makeEvent({
                method: 'POST',
                token: 'invalid.signature',
                accept: 'application/json',
            }),
            deps,
        );
        expect(tampered.statusCode).toBe(401);
        expect(deps.suppressCustomer).not.toHaveBeenCalled();
    });
});

describe('Worker RFC 8058 email injection', () => {
    it('appends unsubscribe footer and emits List-Unsubscribe + List-Unsubscribe-Post headers', () => {
        const url = buildUnsubscribeUrl('https://api.example.com', 'tok.sig');
        const bodies = appendUnsubscribeFooter({
            bodyText: 'Hello Alice',
            bodyHtml: '<html><body><p>Hello Alice</p></body></html>',
            unsubscribeUrl: url,
        });

        expect(bodies.bodyText).toContain(url);
        expect(bodies.bodyHtml).toContain(`href="${url}"`);

        const mime = buildRawMimeMessage({
            from: 'noreply@emailsupport.id.vn',
            to: 'alice@example.com',
            subject: 'Support Update',
            bodyText: bodies.bodyText,
            bodyHtml: bodies.bodyHtml,
            unsubscribeUrl: url,
        });

        expect(mime).toContain(`List-Unsubscribe: <${url}>`);
        expect(mime).toContain('List-Unsubscribe-Post: List-Unsubscribe=One-Click');
    });
});
describe('public-unsubscribe extraction, method and failure paths', () => {
    const tokenFor = (): string =>
        generateUnsubscribeToken(
            { customerId: CUSTOMER_ID, campaignId: CAMPAIGN_ID },
            SECRET,
        );

    const okDeps = (
        overrides: Partial<UnsubscribeDependencies> = {},
    ): UnsubscribeDependencies => ({
        getSigningSecret: jest.fn(async () => SECRET),
        suppressCustomer: jest.fn(async () => ({
            found: true,
            alreadyUnsubscribed: false,
        })),
        ...overrides,
    });

    it('reads the token from a plain form-encoded body', async () => {
        const response = await handlePublicUnsubscribe(
            makeEvent({
                method: 'POST',
                contentType: 'application/x-www-form-urlencoded',
                body: `token=${encodeURIComponent(tokenFor())}`,
            }),
            okDeps(),
        );

        expect(response.statusCode).toBe(200);
    });

    it('decodes a base64-encoded form body and the capitalized Content-Type header', async () => {
        const response = await handlePublicUnsubscribe(
            makeEvent({
                method: 'POST',
                contentType: 'application/x-www-form-urlencoded',
                contentTypeHeader: 'Content-Type',
                body: Buffer.from(`token=${encodeURIComponent(tokenFor())}`).toString(
                    'base64',
                ),
                isBase64Encoded: true,
            }),
            okDeps(),
        );

        expect(response.statusCode).toBe(200);
    });

    it('reads the token from a JSON body', async () => {
        const response = await handlePublicUnsubscribe(
            makeEvent({
                method: 'POST',
                contentType: 'application/json; charset=utf-8',
                body: JSON.stringify({ token: tokenFor() }),
            }),
            okDeps(),
        );

        expect(response.statusCode).toBe(200);
    });

    it('rejects a JSON body whose token is not a string', async () => {
        const response = await handlePublicUnsubscribe(
            makeEvent({
                method: 'POST',
                contentType: 'application/json',
                body: JSON.stringify({ token: 123 }),
            }),
            okDeps(),
        );

        expect(response.statusCode).toBe(400);
    });

    it('rejects an unreadable body with no content type', async () => {
        const response = await handlePublicUnsubscribe(
            makeEvent({ method: 'GET', body: 'token=unreadable' }),
            okDeps(),
        );

        expect(response.statusCode).toBe(400);
    });

    it('returns 405 for methods other than GET and POST', async () => {
        const response = await handlePublicUnsubscribe(
            makeEvent({ method: 'PUT' }),
            okDeps(),
        );

        expect(response.statusCode).toBe(405);
        expect(response.body).toContain('Method not allowed');
    });

    it('renders the HTML error page for an invalid token when HTML is accepted', async () => {
        const response = await handlePublicUnsubscribe(
            makeEvent({
                method: 'GET',
                token: 'bad.signature',
                accept: 'text/html,application/xhtml+xml',
                acceptHeader: 'Accept',
            }),
            okDeps(),
        );

        expect(response.statusCode).toBe(401);
        expect(response.headers?.['content-type']).toContain('text/html');
        expect(response.body).toContain('Unsubscribe link invalid or expired');
    });

    it('returns 500 when persistence throws an Error', async () => {
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

        const response = await handlePublicUnsubscribe(
            makeEvent({ method: 'GET', token: tokenFor(), accept: 'application/json' }),
            okDeps({
                suppressCustomer: jest.fn(async () => {
                    throw new Error('database down');
                }),
            }),
        );

        expect(response.statusCode).toBe(500);
        expect(consoleError).toHaveBeenCalledWith('Public unsubscribe failed', {
            error: 'database down',
        });
        consoleError.mockRestore();
    });

    it('returns 500 and stringifies a non-Error throw', async () => {
        const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

        const response = await handlePublicUnsubscribe(
            makeEvent({ method: 'POST', token: tokenFor(), accept: 'application/json' }),
            okDeps({
                suppressCustomer: jest.fn(async () => {
                    throw 'boom';
                }),
            }),
        );

        expect(response.statusCode).toBe(500);
        expect(consoleError).toHaveBeenCalledWith('Public unsubscribe failed', {
            error: 'boom',
        });
        consoleError.mockRestore();
    });

    it('wires the Lambda entry point to the default dependencies', async () => {
        process.env.UNSUBSCRIBE_SIGNING_SECRET = SECRET;
        clearCachedUnsubscribeSecret();

        const response = await lambdaHandler(
            makeEvent({ method: 'GET', accept: 'application/json' }),
        );

        expect(response.statusCode).toBe(400);

        delete process.env.UNSUBSCRIBE_SIGNING_SECRET;
        clearCachedUnsubscribeSecret();
    });
});
