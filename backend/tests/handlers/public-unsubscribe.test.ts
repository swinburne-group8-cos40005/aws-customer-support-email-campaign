import type { APIGatewayProxyEventV2 } from 'aws-lambda';
import type { UnsubscribeDependencies } from '#services/unsubscribe.service';

import { handlePublicUnsubscribe } from '#handlers/public-unsubscribe';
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
    method: 'GET' | 'POST';
    token?: string;
    accept?: string;
    body?: string;
    contentType?: string;
}): APIGatewayProxyEventV2 =>
    ({
        requestContext: { http: { method: input.method } },
        queryStringParameters: input.token ? { token: input.token } : undefined,
        headers: {
            ...(input.accept ? { accept: input.accept } : {}),
            ...(input.contentType ? { 'content-type': input.contentType } : {}),
        },
        body: input.body,
        isBase64Encoded: false,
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