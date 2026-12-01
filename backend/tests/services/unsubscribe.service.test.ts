import type { UnsubscribeDependencies } from '#services/unsubscribe.service';

import { processPublicUnsubscribe } from '#services/unsubscribe.service';
import { clearCachedUnsubscribeSecret } from '#config/unsubscribe-secret';
import { generateUnsubscribeToken, UnsubscribeTokenError } from '#utils/unsubscribe-token';

const SECRET = 'super-secret-test-signing-key-123456';
const CUSTOMER_ID = '33333333-3333-4333-8333-333333333333';
const CAMPAIGN_ID = '11111111-1111-4111-8111-111111111111';

const buildDeps = (
    overrides: Partial<UnsubscribeDependencies> = {},
): UnsubscribeDependencies => ({
    getSigningSecret: jest.fn(async () => SECRET),
    suppressCustomer: jest.fn(async () => ({
        found: true,
        alreadyUnsubscribed: false,
    })),
    ...overrides,
});

describe('processPublicUnsubscribe', () => {
    it('reports an existing suppression as already unsubscribed', async () => {
        const deps = buildDeps({
            suppressCustomer: jest.fn(async () => ({
                found: true,
                alreadyUnsubscribed: true,
            })),
        });
        const token = generateUnsubscribeToken(
            { customerId: CUSTOMER_ID, campaignId: CAMPAIGN_ID },
            SECRET,
        );

        await expect(processPublicUnsubscribe(token, 'GET', deps)).resolves.toEqual({
            status: 'unsubscribed',
            alreadyUnsubscribed: true,
        });
    });

    it('does not leak whether the customer still exists', async () => {
        const deps = buildDeps({
            suppressCustomer: jest.fn(async () => ({
                found: false,
                alreadyUnsubscribed: false,
            })),
        });
        const token = generateUnsubscribeToken(
            { customerId: CUSTOMER_ID, campaignId: CAMPAIGN_ID },
            SECRET,
        );

        await expect(processPublicUnsubscribe(token, 'POST', deps)).resolves.toEqual({
            status: 'unsubscribed',
            alreadyUnsubscribed: true,
        });
    });

    it('uses the injected clock when verifying expiry', async () => {
        const token = generateUnsubscribeToken(
            {
                customerId: CUSTOMER_ID,
                campaignId: CAMPAIGN_ID,
                nowSeconds: 1_700_000_000,
                ttlSeconds: 60,
            },
            SECRET,
        );
        const deps = buildDeps({ nowSeconds: () => 1_700_000_030 });

        await expect(processPublicUnsubscribe(token, 'GET', deps)).resolves.toEqual({
            status: 'unsubscribed',
            alreadyUnsubscribed: false,
        });
        expect(deps.suppressCustomer).toHaveBeenCalledWith({
            customerId: CUSTOMER_ID,
            campaignId: CAMPAIGN_ID,
            method: 'GET',
        });
    });
});

describe('processPublicUnsubscribe default dependencies', () => {
    afterEach(() => {
        delete process.env.UNSUBSCRIBE_SIGNING_SECRET;
        clearCachedUnsubscribeSecret();
    });

    it('loads the signing secret from the environment and rejects a bad token', async () => {
        process.env.UNSUBSCRIBE_SIGNING_SECRET = SECRET;
        clearCachedUnsubscribeSecret();

        await expect(processPublicUnsubscribe('bad.signature', 'GET')).rejects.toBeInstanceOf(
            UnsubscribeTokenError,
        );
    });
});
