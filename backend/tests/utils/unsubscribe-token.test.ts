import { createHmac } from 'node:crypto';

import {
    buildUnsubscribeUrl,
    DEFAULT_UNSUBSCRIBE_TTL_SECONDS,
    generateUnsubscribeToken,
    UnsubscribeTokenError,
    verifyUnsubscribeToken,
} from '#utils/unsubscribe-token';

const SECRET = 'super-secret-test-signing-key-123456';
const CUSTOMER_ID = '33333333-3333-4333-8333-333333333333';
const CAMPAIGN_ID = '11111111-1111-4111-8111-111111111111';

const sign = (payload: string, secret = SECRET): string =>
    createHmac('sha256', secret).update(payload).digest('base64url');

const encode = (value: unknown): string =>
    Buffer.from(JSON.stringify(value), 'utf8').toString('base64url');

const expectTokenError = (
    fn: () => unknown,
    code: UnsubscribeTokenError['code'],
    statusCode: 400 | 401,
): void => {
    try {
        fn();
        throw new Error('expected an UnsubscribeTokenError');
    } catch (error) {
        expect(error).toBeInstanceOf(UnsubscribeTokenError);
        expect((error as UnsubscribeTokenError).code).toBe(code);
        expect((error as UnsubscribeTokenError).statusCode).toBe(statusCode);
    }
};

describe('generateUnsubscribeToken', () => {
    it('uses a 90-day default expiry', () => {
        const token = generateUnsubscribeToken(
            { customerId: CUSTOMER_ID, campaignId: CAMPAIGN_ID, nowSeconds: 1_700_000_000 },
            SECRET,
        );

        const payload = verifyUnsubscribeToken(token, SECRET, 1_700_000_000);
        expect(payload.exp).toBe(1_700_000_000 + DEFAULT_UNSUBSCRIBE_TTL_SECONDS);
    });

    it.each(['', 'short', '   short-secret   '])(
        'rejects a signing secret shorter than 16 characters: %p',
        (secret) => {
            expect(() =>
                generateUnsubscribeToken(
                    { customerId: CUSTOMER_ID, campaignId: CAMPAIGN_ID },
                    secret,
                ),
            ).toThrow('Unsubscribe signing secret must be at least 16 characters');
        },
    );
});

describe('verifyUnsubscribeToken', () => {
    it('accepts a token just before expiry and rejects it after', () => {
        const token = generateUnsubscribeToken(
            {
                customerId: CUSTOMER_ID,
                campaignId: CAMPAIGN_ID,
                ttlSeconds: 60,
                nowSeconds: 1_700_000_000,
            },
            SECRET,
        );

        expect(verifyUnsubscribeToken(token, SECRET, 1_700_000_059).exp).toBe(
            1_700_000_060,
        );
        expectTokenError(
            () => verifyUnsubscribeToken(token, SECRET, 1_700_000_060),
            'expired',
            401,
        );
    });

    it.each(['', '   ', undefined as unknown as string])(
        'rejects a missing token %p as malformed',
        (token) => {
            expectTokenError(
                () => verifyUnsubscribeToken(token, SECRET),
                'malformed',
                400,
            );
        },
    );

    it.each(['abc', 'a.b.c', '.signature', 'payload.'])(
        'rejects the malformed token format %p',
        (token) => {
            expectTokenError(
                () => verifyUnsubscribeToken(token, SECRET),
                'malformed',
                400,
            );
        },
    );

    it('rejects a tampered signature as invalid', () => {
        const token = generateUnsubscribeToken(
            { customerId: CUSTOMER_ID, campaignId: CAMPAIGN_ID, nowSeconds: 1 },
            SECRET,
        );
        const [payload, signature = ''] = token.split('.');
        const tampered = `${payload}.${signature.slice(0, -1)}${signature.endsWith('A') ? 'B' : 'A'}`;

        expectTokenError(() => verifyUnsubscribeToken(tampered, SECRET), 'invalid_signature', 401);
    });

    it('rejects a signature of a different length as invalid', () => {
        const token = generateUnsubscribeToken(
            { customerId: CUSTOMER_ID, campaignId: CAMPAIGN_ID, nowSeconds: 1 },
            SECRET,
        );
        const [payload] = token.split('.');

        expectTokenError(
            () => verifyUnsubscribeToken(`${payload}.short`, SECRET),
            'invalid_signature',
            401,
        );
    });

    it('rejects a correctly signed but non-JSON payload as malformed', () => {
        const payload = Buffer.from('not-json', 'utf8').toString('base64url');

        expectTokenError(
            () => verifyUnsubscribeToken(`${payload}.${sign(payload)}`, SECRET),
            'malformed',
            400,
        );
    });

    it('rejects correctly signed payloads with invalid claims as malformed', () => {
        const payload = encode({
            customerId: 'not-a-uuid',
            campaignId: CAMPAIGN_ID,
            exp: 9_999_999_999,
        });

        expectTokenError(
            () => verifyUnsubscribeToken(`${payload}.${sign(payload)}`, SECRET),
            'malformed',
            400,
        );
    });
});

describe('buildUnsubscribeUrl', () => {
    it('trims trailing slashes and URL-encodes the token', () => {
        expect(
            buildUnsubscribeUrl('https://api.example.com///', 'a+b/c=='),
        ).toBe(
            'https://api.example.com/v1/public/unsubscribe?token=a%2Bb%2Fc%3D%3D',
        );
    });
});
