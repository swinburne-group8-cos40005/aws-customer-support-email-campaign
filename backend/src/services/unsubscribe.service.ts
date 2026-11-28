import type { UnsubscribePersistenceResult } from '#repositories/unsubscribe.repository';

import { getUnsubscribeSigningSecret } from '#config/unsubscribe-secret';
import { suppressCustomerByUnsubscribeLink } from '#repositories/unsubscribe.repository';
import { verifyUnsubscribeToken } from '#utils/unsubscribe-token';

export interface UnsubscribeDependencies {
    getSigningSecret(): Promise<string>;
    suppressCustomer(input: {
        customerId: string;
        campaignId: string;
        method: 'GET' | 'POST';
    }): Promise<UnsubscribePersistenceResult>;
    nowSeconds?(): number;
}

const _defaultDependencies: UnsubscribeDependencies = {
    getSigningSecret: getUnsubscribeSigningSecret,
    suppressCustomer: suppressCustomerByUnsubscribeLink,
};

export interface UnsubscribeOutcome {
    status: 'unsubscribed';
    alreadyUnsubscribed: boolean;
}

export const processPublicUnsubscribe = async (
    token: string,
    method: 'GET' | 'POST',
    dependencies: UnsubscribeDependencies = _defaultDependencies,
): Promise<UnsubscribeOutcome> => {
    const secret = await dependencies.getSigningSecret();
    const now = dependencies.nowSeconds?.();
    const payload = verifyUnsubscribeToken(token, secret, now);

    const result = await dependencies.suppressCustomer({
        customerId: payload.customerId,
        campaignId: payload.campaignId,
        method,
    });

    // Do not reveal whether the customer_id still exists in the database.
    return {
        status: 'unsubscribed',
        alreadyUnsubscribed: result.found ? result.alreadyUnsubscribed : true,
    };
};