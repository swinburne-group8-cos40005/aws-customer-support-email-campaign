import type { SQSBatchItemFailure, SQSBatchResponse, SQSEvent } from 'aws-lambda';
import type { DatabaseSession } from '#db/connection';
import type {
    WorkerEmailLogRow,
    WorkerJobContext,
} from '#repositories/worker.repository';
import type { SendEmailInput, SendEmailOutput } from '#services/ses-sender';

import { z } from 'zod';

import { getUnsubscribeSigningSecret } from '#config/unsubscribe-secret';
import {
    findEmailLogById,
    findSuppressionReason,
    hasAlreadySentForCampaignCustomer,
    loadWorkerJobContext,
    markEmailLogPermanentFailure,
    markEmailLogSent,
    recordEmailLogTransientAttempt,
    withEmailSendLock,
} from '#repositories/worker.repository';
import {
    appendUnsubscribeFooter,
    isPermanentSesError,
    sendEmailViaSes,
} from '#services/ses-sender';
import { renderEmailTemplate } from '#utils/template-renderer';
import {
    buildUnsubscribeUrl,
    generateUnsubscribeToken,
} from '#utils/unsubscribe-token';

const workerJobSchema = z.object({
    campaignId: z.string().uuid(),
    emailLogId: z.string().uuid(),
    customerId: z.string().uuid(),
    recipientEmail: z.string().email(),
    templateId: z.string().uuid(),
    idempotencyKey: z.string().min(1),
});

export type WorkerEmailJob = z.infer<typeof workerJobSchema>;

export type WorkerJobOutcome =
    | { status: 'sent'; sesMessageId: string }
    | { status: 'skipped_duplicate' }
    | { status: 'skipped_suppressed'; reason: string }
    | { status: 'skipped_cancelled' }
    | { status: 'failed_permanent'; reason: string };

export interface WorkerDependencies {
    withEmailSendLock<T>(
        campaignId: string,
        customerId: string,
        operation: (session: DatabaseSession) => Promise<T>,
    ): Promise<T>;
    findEmailLogById(
        emailLogId: string,
        session: DatabaseSession,
    ): Promise<WorkerEmailLogRow | null>;
    hasAlreadySentForCampaignCustomer(
        campaignId: string,
        customerId: string,
        session: DatabaseSession,
    ): Promise<boolean>;
    findSuppressionReason(
        emails: string[],
        session: DatabaseSession,
    ): Promise<string | null>;
    loadWorkerJobContext(
        campaignId: string,
        templateId: string,
        customerId: string,
        session: DatabaseSession,
    ): Promise<WorkerJobContext | null>;
    markEmailLogSent(
        emailLogId: string,
        sesMessageId: string,
        session: DatabaseSession,
    ): Promise<void>;
    markEmailLogPermanentFailure(
        emailLogId: string,
        reason: string,
        incrementAttempt: boolean,
        session: DatabaseSession,
    ): Promise<void>;
    recordEmailLogTransientAttempt(
        emailLogId: string,
        errorMessage: string,
        session: DatabaseSession,
    ): Promise<void>;
    sendEmailViaSes(input: SendEmailInput): Promise<SendEmailOutput>;
    isPermanentSesError(error: unknown): boolean;
    createUnsubscribeUrl(
        customerId: string,
        campaignId: string,
    ): Promise<string | undefined>;
}

export const createUnsubscribeUrl = async (
    customerId: string,
    campaignId: string,
): Promise<string | undefined> => {
    const publicBaseUrl = process.env.PUBLIC_API_BASE_URL?.trim();
    if (!publicBaseUrl) {
        return undefined;
    }
    const secret = await getUnsubscribeSigningSecret();
    const token = generateUnsubscribeToken({ customerId, campaignId }, secret);
    return buildUnsubscribeUrl(publicBaseUrl, token);
};

const _defaultDependencies: WorkerDependencies = {
    withEmailSendLock,
    findEmailLogById,
    hasAlreadySentForCampaignCustomer,
    findSuppressionReason,
    loadWorkerJobContext,
    markEmailLogSent,
    markEmailLogPermanentFailure,
    recordEmailLogTransientAttempt,
    sendEmailViaSes,
    isPermanentSesError,
    createUnsubscribeUrl,
};

const ALREADY_TERMINAL_SENT_STATUSES = new Set([
    'sent',
    'delivered',
    'bounced',
    'complained',
]);

export const parseWorkerJob = (rawBody: string): WorkerEmailJob => {
    const parsedJson: unknown = JSON.parse(rawBody);
    return workerJobSchema.parse(parsedJson);
};

export const processWorkerJob = async (
    job: WorkerEmailJob,
    dependencies: WorkerDependencies = _defaultDependencies,
): Promise<WorkerJobOutcome> =>
    dependencies.withEmailSendLock(job.campaignId, job.customerId, async (session) => {
        const logRow = await dependencies.findEmailLogById(job.emailLogId, session);
        if (!logRow) {
            return {
                status: 'failed_permanent',
                reason: `Email log ${job.emailLogId} not found`,
            };
        }

        // 1. Duplicate-send guard (log row + (campaign_id, customer_id) pair)
        if (
            ALREADY_TERMINAL_SENT_STATUSES.has(logRow.send_status) ||
            logRow.ses_message_id !== null ||
            (await dependencies.hasAlreadySentForCampaignCustomer(
                job.campaignId,
                job.customerId,
                session,
            ))
        ) {
            console.info('Worker skipped duplicate send', {
                campaignId: job.campaignId,
                emailLogId: job.emailLogId,
                customerId: job.customerId,
            });
            return { status: 'skipped_duplicate' };
        }

        if (logRow.send_status === 'failed') {
            return {
                status: 'failed_permanent',
                reason: 'Email log already marked permanently failed',
            };
        }

        // 2. Load campaign, template, and customer profile
        const context = await dependencies.loadWorkerJobContext(
            job.campaignId,
            job.templateId,
            job.customerId,
            session,
        );
        if (!context) {
            const reason = 'Campaign or template not found';
            await dependencies.markEmailLogPermanentFailure(
                job.emailLogId,
                reason,
                false,
                session,
            );
            return { status: 'failed_permanent', reason };
        }

        if (context.campaignStatus === 'cancelled') {
            await dependencies.markEmailLogPermanentFailure(
                job.emailLogId,
                'Campaign cancelled before send',
                false,
                session,
            );
            return { status: 'skipped_cancelled' };
        }

        // 3. Defense-in-depth pre-send suppression check (recipient + current customer email)
        const emailsToCheck = [job.recipientEmail];
        if (context.customer?.email) {
            emailsToCheck.push(context.customer.email);
        }

        const suppressionReason = await dependencies.findSuppressionReason(
            emailsToCheck,
            session,
        );
        if (suppressionReason) {
            await dependencies.markEmailLogPermanentFailure(
                job.emailLogId,
                `Suppressed: ${suppressionReason}`,
                false,
                session,
            );
            console.info('Worker skipped suppressed recipient', {
                campaignId: job.campaignId,
                emailLogId: job.emailLogId,
                reason: suppressionReason,
            });
            return { status: 'skipped_suppressed', reason: suppressionReason };
        }

        // 4. Render personalized template
        const rendered = renderEmailTemplate(context.template, {
            email: context.customer?.email ?? job.recipientEmail,
            firstName: context.customer?.firstName ?? null,
            attributes: context.customer?.attributes ?? {},
        });

        // 5. Deliver through Amazon SES and persist outcome
        try {
            const unsubscribeUrl = await dependencies.createUnsubscribeUrl(
                job.customerId,
                job.campaignId,
            );

            const finalBodies = unsubscribeUrl
                ? appendUnsubscribeFooter({
                      bodyText: rendered.bodyText,
                      bodyHtml: rendered.bodyHtml,
                      unsubscribeUrl,
                  })
                : { bodyText: rendered.bodyText, bodyHtml: rendered.bodyHtml };

            const { messageId } = await dependencies.sendEmailViaSes({
                to: job.recipientEmail,
                subject: rendered.subject,
                bodyText: finalBodies.bodyText,
                bodyHtml: finalBodies.bodyHtml,
                campaignId: job.campaignId,
                emailLogId: job.emailLogId,
                unsubscribeUrl,
            });
            await dependencies.markEmailLogSent(job.emailLogId, messageId, session);
            return { status: 'sent', sesMessageId: messageId };
        } catch (error) {
            const errorMessage =
                error instanceof Error ? error.message : String(error);

            if (dependencies.isPermanentSesError(error)) {
                await dependencies.markEmailLogPermanentFailure(
                    job.emailLogId,
                    errorMessage,
                    true,
                    session,
                );
                console.warn('Worker permanent SES failure', {
                    campaignId: job.campaignId,
                    emailLogId: job.emailLogId,
                    error: errorMessage,
                });
                return { status: 'failed_permanent', reason: errorMessage };
            }

            await dependencies.recordEmailLogTransientAttempt(
                job.emailLogId,
                errorMessage,
                session,
            );
            throw error;
        }
    });

export const processWorkerBatch = async (
    event: SQSEvent,
    dependencies: WorkerDependencies = _defaultDependencies,
): Promise<SQSBatchResponse> => {
    const batchItemFailures: SQSBatchItemFailure[] = [];

    for (const record of event.Records) {
        try {
            const job = parseWorkerJob(record.body);
            await processWorkerJob(job, dependencies);
        } catch (error) {
            console.error('Worker failed to process SQS record; returning for retry', {
                messageId: record.messageId,
                error: error instanceof Error ? error.message : String(error),
            });
            batchItemFailures.push({ itemIdentifier: record.messageId });
        }
    }

    return { batchItemFailures };
};