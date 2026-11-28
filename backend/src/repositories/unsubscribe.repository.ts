import type { Queryable } from '#db/connection';

import { runInTransaction } from '#db/connection';

export interface UnsubscribePersistenceResult {
    found: boolean;
    alreadyUnsubscribed: boolean;
}

export const suppressCustomerByUnsubscribeLink = async (input: {
    customerId: string;
    campaignId: string;
    method: 'GET' | 'POST';
}): Promise<UnsubscribePersistenceResult> =>
    runInTransaction(async (tx: Queryable) => {
        const customerResult = await tx.query(
            `SELECT customer_id, email
             FROM customers
             WHERE customer_id = $1`,
            [input.customerId],
        );

        const customer = customerResult.rows[0] as
            | { customer_id: string; email: string }
            | undefined;

        if (!customer) {
            return { found: false, alreadyUnsubscribed: false };
        }

        const normalizedEmail = customer.email.trim().toLowerCase();

        const insertSuppression = await tx.query(
            `INSERT INTO email_suppressions (email_normalized, reason)
             VALUES ($1, 'customer_requested')
             ON CONFLICT (email_normalized) DO NOTHING
             RETURNING email_normalized`,
            [normalizedEmail],
        );

        const newlySuppressed = insertSuppression.rows.length > 0;

        if (newlySuppressed) {
            await tx.query(
                `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, changes)
                 VALUES ($1, 'opt_out', 'customer_preference', $2, $3::jsonb)`,
                [
                    'customer:public-unsubscribe',
                    customer.customer_id,
                    JSON.stringify({
                        source: 'public_unsubscribe_link',
                        method: input.method,
                        campaign_id: input.campaignId,
                        reason: 'customer_requested',
                    }),
                ],
            );
        }

        return {
            found: true,
            alreadyUnsubscribed: !newlySuppressed,
        };
    });