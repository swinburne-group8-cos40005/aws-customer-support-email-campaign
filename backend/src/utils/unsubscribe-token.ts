import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

export const DEFAULT_UNSUBSCRIBE_TTL_SECONDS = 90 * 24 * 60 * 60; // 90 days

const tokenPayloadSchema = z.object({
    customerId: z.string().uuid(),
    campaignId: z.string().uuid(),
    exp: z.number().int().positive(),
});

export type UnsubscribeTokenPayload = z.infer<typeof tokenPayloadSchema>;

export type UnsubscribeTokenErrorCode =
    | 'malformed'
    | 'invalid_signature'
    | 'expired';

export class UnsubscribeTokenError extends Error {
    public readonly code: UnsubscribeTokenErrorCode;
    public readonly statusCode: 400 | 401;

    constructor(code: UnsubscribeTokenErrorCode, message: string) {
        super(message);
        this.name = 'UnsubscribeTokenError';
        this.code = code;
        this.statusCode = code === 'malformed' ? 400 : 401;
    }
}

const _sign = (encodedPayload: string, secret: string): string =>
    createHmac('sha256', secret).update(encodedPayload).digest('base64url');

export const generateUnsubscribeToken = (
    input: {
        customerId: string;
        campaignId: string;
        ttlSeconds?: number;
        nowSeconds?: number;
    },
    secret: string,
): string => {
    if (!secret || secret.trim().length < 16) {
        throw new Error('Unsubscribe signing secret must be at least 16 characters');
    }

    const nowSeconds = input.nowSeconds ?? Math.floor(Date.now() / 1000);
    const ttlSeconds = input.ttlSeconds ?? DEFAULT_UNSUBSCRIBE_TTL_SECONDS;
    const payload = tokenPayloadSchema.parse({
        customerId: input.customerId,
        campaignId: input.campaignId,
        exp: nowSeconds + ttlSeconds,
    });

    const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const signature = _sign(encodedPayload, secret);
    return `${encodedPayload}.${signature}`;
};

export const verifyUnsubscribeToken = (
    token: string,
    secret: string,
    nowSeconds: number = Math.floor(Date.now() / 1000),
): UnsubscribeTokenPayload => {
    if (!token || typeof token !== 'string') {
        throw new UnsubscribeTokenError('malformed', 'Missing unsubscribe token');
    }

    const parts = token.trim().split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
        throw new UnsubscribeTokenError('malformed', 'Invalid unsubscribe token format');
    }

    const [encodedPayload, providedSignature] = parts;
    const expectedSignature = _sign(encodedPayload, secret);

    const providedBuf = Buffer.from(providedSignature, 'utf8');
    const expectedBuf = Buffer.from(expectedSignature, 'utf8');

    if (
        providedBuf.length !== expectedBuf.length ||
        !timingSafeEqual(providedBuf, expectedBuf)
    ) {
        throw new UnsubscribeTokenError('invalid_signature', 'Invalid unsubscribe token');
    }

    let decodedJson: unknown;
    try {
        decodedJson = JSON.parse(
            Buffer.from(encodedPayload, 'base64url').toString('utf8'),
        );
    } catch {
        throw new UnsubscribeTokenError('malformed', 'Malformed unsubscribe token payload');
    }

    const parsed = tokenPayloadSchema.safeParse(decodedJson);
    if (!parsed.success) {
        throw new UnsubscribeTokenError('malformed', 'Invalid unsubscribe token claims');
    }

    if (parsed.data.exp <= nowSeconds) {
        throw new UnsubscribeTokenError('expired', 'Unsubscribe token has expired');
    }

    return parsed.data;
};

export const buildUnsubscribeUrl = (baseUrl: string, token: string): string => {
    const normalizedBase = baseUrl.replace(/\/+$/, '');
    return `${normalizedBase}/v1/public/unsubscribe?token=${encodeURIComponent(token)}`;
};

