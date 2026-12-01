import {
    GetSecretValueCommand,
    SecretsManagerClient,
} from '@aws-sdk/client-secrets-manager';

let secretsClient: SecretsManagerClient | null = null;
let cachedSecret: string | null = null;

const _getClient = (): SecretsManagerClient => {
    if (!secretsClient) {
        secretsClient = new SecretsManagerClient({});
    }
    return secretsClient;
};

const _extractSecretString = (raw: string): string => {
    try {
        const parsed = JSON.parse(raw) as { signingKey?: unknown };
        if (typeof parsed.signingKey === 'string' && parsed.signingKey.length > 0) {
            return parsed.signingKey;
        }
    } catch {
        // Plain secret string
    }
    return raw;
};

export const getUnsubscribeSigningSecret = async (): Promise<string> => {
    if (cachedSecret) {
        return cachedSecret;
    }

    const directSecret = process.env.UNSUBSCRIBE_SIGNING_SECRET?.trim();
    if (directSecret) {
        cachedSecret = directSecret;
        return cachedSecret;
    }

    const secretArn = process.env.UNSUBSCRIBE_SECRET_ARN?.trim();
    if (!secretArn) {
        throw new Error(
            'Missing UNSUBSCRIBE_SECRET_ARN (or UNSUBSCRIBE_SIGNING_SECRET for local dev)',
        );
    }

    const response = await _getClient().send(
        new GetSecretValueCommand({ SecretId: secretArn }),
    );
    if (!response.SecretString) {
        throw new Error('Unsubscribe signing secret has no SecretString value');
    }

    cachedSecret = _extractSecretString(response.SecretString);
    return cachedSecret;
};

export const clearCachedUnsubscribeSecret = (): void => {
    cachedSecret = null;
};