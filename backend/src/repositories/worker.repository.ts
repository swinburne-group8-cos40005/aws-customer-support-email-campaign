import type { DatabaseSession } from '#db/connection';

import { withDatabaseAdvisoryLock } from '#db/connection';

export type EmailLogSendStatus =
    | 'pending'
    | 'queued'
    | 'sent'
    | 'delivered'
    | 'bounced'
    | 'complained'
    | 'failed';

export interface WorkerEmailLogRow {
    email_log_id: string;
    campaign_id: string;
    customer_id: string | null;
    recipient_email: string;
    send_status: EmailLogSendStatus;
    ses_message_id: string | null;
    idempotency_key: string;
    attempt_count: number;
}

export interface WorkerJobContext {
    campaignStatus: string;
    template: {
        templateId: string;
        subjectTemplate: string;
        bodyText: string | null;
        bodyHtml: string | null;
    };
    customer: {
        customerId: string;
        email: string;
        firstName: string | null;
        attributes: Record<string, unknown>;
    } | null;
}

export const withEmailSendLock = async <T>(
    campaignId: string,
    customerId: string,
    operation: (session: DatabaseSession) => Promise<T>,
): Promise<T> =>
    withDatabaseAdvisoryLock(`worker-send:${campaignId}:${customerId}`, operation);

export const findEmailLogById = async (
    emailLogId: string,
    session: DatabaseSession,
): Promise<WorkerEmailLogRow | null> => {
    const result = await session.query(
        `SELECT email_log_id, campaign_id, customer_id, recipient_email,
                send_status, ses_message_id, idempotency_key, attempt_count
         FROM email_logs
         WHERE email_log_id = $1`,
        [emailLogId],
    );
    return (result.rows[0] as unknown as WorkerEmailLogRow | undefined) ?? null;
};

/**
 * Defense-in-depth duplicate guard across (campaign_id, customer_id):
 * returns true if ANY log row for this pair has already been accepted by SES.
 */
export const hasAlreadySentForCampaignCustomer = async (
    campaignId: string,
    customerId: string,
    session: DatabaseSession,
): Promise<boolean> => {
    const result = await session.query(
        `SELECT 1
         FROM email_logs
         WHERE campaign_id = $1
           AND customer_id = $2
           AND (
               send_status IN ('sent', 'delivered', 'bounced', 'complained')
               OR ses_message_id IS NOT NULL
           )
         LIMIT 1`,
        [campaignId, customerId],
    );
    return result.rows.length > 0;
};

export const findSuppressionReason = async (
    emails: string[],
    session: DatabaseSession,
): Promise<string | null> => {
    const normalized = [
        ...new Set(
            emails
                .map((email) => email.trim().toLowerCase())
                .filter((email) => email.length > 0),
        ),
    ];
    if (normalized.length === 0) {
        return null;
    }

    const result = await session.query(
        `SELECT reason
         FROM email_suppressions
         WHERE email_normalized = ANY($1::varchar[])
         LIMIT 1`,
        [normalized],
    );
    const row = result.rows[0] as { reason?: string } | undefined;
    return row?.reason ?? null;
};

export const loadWorkerJobContext = async (
    campaignId: string,
    templateId: string,
    customerId: string,
    session: DatabaseSession,
): Promise<WorkerJobContext | null> => {
    const campaignResult = await session.query(
        `SELECT c.status AS campaign_status,
                t.template_id,
                t.subject_template,
                t.body_text,
                t.body_html
         FROM campaigns c
         JOIN templates t ON t.template_id = $2
         WHERE c.campaign_id = $1
           AND t.template_id = c.template_id`,
        [campaignId, templateId],
    );
    const row = campaignResult.rows[0];
    if (!row) {
        return null;
    }

    const customerResult = await session.query(
        `SELECT customer_id, email, first_name, attributes
         FROM customers
         WHERE customer_id = $1`,
        [customerId],
    );
    const customerRow = customerResult.rows[0];

    return {
        campaignStatus: String(row.campaign_status),
        template: {
            templateId: String(row.template_id),
            subjectTemplate: String(row.subject_template),
            bodyText: row.body_text === null ? null : String(row.body_text),
            bodyHtml: row.body_html === null ? null : String(row.body_html),
        },
        customer: customerRow
            ? {
                  customerId: String(customerRow.customer_id),
                  email: String(customerRow.email),
                  firstName:
                      customerRow.first_name === null
                          ? null
                          : String(customerRow.first_name),
                  attributes:
                      customerRow.attributes &&
                      typeof customerRow.attributes === 'object'
                          ? (customerRow.attributes as Record<string, unknown>)
                          : {},
              }
            : null,
    };
};

export const markEmailLogSent = async (
    emailLogId: string,
    sesMessageId: string,
    session: DatabaseSession,
): Promise<void> => {
    await session.query(
        `UPDATE email_logs
         SET send_status = 'sent',
             ses_message_id = $2,
             attempt_count = attempt_count + 1,
             last_error = NULL
         WHERE email_log_id = $1
           AND send_status IN ('pending', 'queued')`,
        [emailLogId, sesMessageId],
    );
};

export const markEmailLogPermanentFailure = async (
    emailLogId: string,
    reason: string,
    incrementAttempt: boolean,
    session: DatabaseSession,
): Promise<void> => {
    await session.query(
        `UPDATE email_logs
         SET send_status = 'failed',
             attempt_count = attempt_count + $3,
             last_error = $2
         WHERE email_log_id = $1
           AND send_status IN ('pending', 'queued')`,
        [emailLogId, reason.slice(0, 1000), incrementAttempt ? 1 : 0],
    );
};

export const recordEmailLogTransientAttempt = async (
    emailLogId: string,
    errorMessage: string,
    session: DatabaseSession,
): Promise<void> => {
    await session.query(
        `UPDATE email_logs
         SET attempt_count = attempt_count + 1,
             last_error = $2
         WHERE email_log_id = $1
           AND send_status IN ('pending', 'queued')`,
        [emailLogId, errorMessage.slice(0, 1000)],
    );
};