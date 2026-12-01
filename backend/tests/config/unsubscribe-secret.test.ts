const mockSend = jest.fn();

jest.mock('@aws-sdk/client-secrets-manager', () => ({
    SecretsManagerClient: jest.fn(() => ({ send: mockSend })),
    GetSecretValueCommand: jest.fn((input: unknown) => input),
}));

import {
    clearCachedUnsubscribeSecret,
    getUnsubscribeSigningSecret,
} from '#config/unsubscribe-secret';

beforeEach(() => {
    mockSend.mockReset();
    clearCachedUnsubscribeSecret();
    delete process.env.UNSUBSCRIBE_SIGNING_SECRET;
    delete process.env.UNSUBSCRIBE_SECRET_ARN;
});

afterAll(() => {
    clearCachedUnsubscribeSecret();
});

describe('getUnsubscribeSigningSecret', () => {
    it('prefers a direct secret and caches it without calling Secrets Manager', async () => {
        process.env.UNSUBSCRIBE_SIGNING_SECRET = '  direct-secret-123456  ';

        await expect(getUnsubscribeSigningSecret()).resolves.toBe(
            'direct-secret-123456',
        );
        await expect(getUnsubscribeSigningSecret()).resolves.toBe(
            'direct-secret-123456',
        );

        expect(mockSend).not.toHaveBeenCalled();
    });

    it('throws when neither the direct secret nor the ARN is configured', async () => {
        await expect(getUnsubscribeSigningSecret()).rejects.toThrow(
            'Missing UNSUBSCRIBE_SECRET_ARN (or UNSUBSCRIBE_SIGNING_SECRET for local dev)',
        );
    });

    it('reads and unwraps a JSON signingKey from Secrets Manager', async () => {
        process.env.UNSUBSCRIBE_SECRET_ARN = 'arn:aws:secretsmanager:test';
        mockSend.mockResolvedValue({
            SecretString: JSON.stringify({ signingKey: 'from-secrets-manager' }),
        });

        await expect(getUnsubscribeSigningSecret()).resolves.toBe(
            'from-secrets-manager',
        );

        expect(mockSend.mock.calls[0]?.[0]).toEqual({
            SecretId: 'arn:aws:secretsmanager:test',
        });
    });

    it('accepts a plain SecretString as the signing key', async () => {
        process.env.UNSUBSCRIBE_SECRET_ARN = 'arn:aws:secretsmanager:test';
        mockSend.mockResolvedValue({ SecretString: 'plain-secret-value' });

        await expect(getUnsubscribeSigningSecret()).resolves.toBe(
            'plain-secret-value',
        );
    });

    it('rejects a SecretString without a usable signingKey', async () => {
        process.env.UNSUBSCRIBE_SECRET_ARN = 'arn:aws:secretsmanager:test';
        mockSend.mockResolvedValue({ SecretString: JSON.stringify({ other: 'x' }) });

        // The JSON has no signingKey, so the raw string is used as the key.
        await expect(getUnsubscribeSigningSecret()).resolves.toBe(
            '{"other":"x"}',
        );
    });

    it('throws when Secrets Manager returns no SecretString', async () => {
        process.env.UNSUBSCRIBE_SECRET_ARN = 'arn:aws:secretsmanager:test';
        mockSend.mockResolvedValue({});

        await expect(getUnsubscribeSigningSecret()).rejects.toThrow(
            'Unsubscribe signing secret has no SecretString value',
        );
    });
});
