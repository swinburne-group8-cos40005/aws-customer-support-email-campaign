import { SendEmailCommand, SESClient } from '@aws-sdk/client-ses';

export interface SendEmailInput {
    to: string;
    subject: string;
    bodyText: string | null;
    bodyHtml: string | null;
    campaignId: string;
    emailLogId: string;
}

export interface SendEmailOutput {
    messageId: string;
}

const PERMANENT_SES_ERROR_NAMES = new Set([
    'MessageRejected',
    'InvalidParameterValue',
    'InvalidParameterValueException',
    'MailFromDomainNotVerifiedException',
    'AccountSendingPausedException',
    'ConfigurationSetDoesNotExistException',
]);

let sesClient: SESClient | null = null;

const _getSesClient = (): SESClient => {
    if (!sesClient) {
        sesClient = new SESClient({});
    }
    return sesClient;
};

const _requireEnv = (name: string): string => {
    const value = process.env[name]?.trim();
    if (!value) {
        throw new Error(`Missing required environment variable: ${name}`);
    }
    return value;
};

export const isPermanentSesError = (error: unknown): boolean => {
    if (!error || typeof error !== 'object') {
        return false;
    }

    const err = error as {
        name?: string;
        Code?: string;
        $metadata?: { httpStatusCode?: number };
    };

    if (err.name && PERMANENT_SES_ERROR_NAMES.has(err.name)) {
        return true;
    }
    if (err.Code && PERMANENT_SES_ERROR_NAMES.has(err.Code)) {
        return true;
    }
    return false;
};

export const sendEmailViaSes = async (
    input: SendEmailInput,
): Promise<SendEmailOutput> => {
    const source = _requireEnv('SES_FROM_EMAIL');
    const configurationSetName = _requireEnv('SES_CONFIGURATION_SET');

    const body: {
        Text?: { Data: string; Charset: string };
        Html?: { Data: string; Charset: string };
    } = {};

    if (input.bodyText !== null) {
        body.Text = { Data: input.bodyText, Charset: 'UTF-8' };
    }
    if (input.bodyHtml !== null) {
        body.Html = { Data: input.bodyHtml, Charset: 'UTF-8' };
    }
    if (!body.Text && !body.Html) {
        body.Text = { Data: '', Charset: 'UTF-8' };
    }

    const response = await _getSesClient().send(
        new SendEmailCommand({
            Source: source,
            Destination: {
                ToAddresses: [input.to],
            },
            ConfigurationSetName: configurationSetName,
            Message: {
                Subject: { Data: input.subject, Charset: 'UTF-8' },
                Body: body,
            },
            Tags: [
                { Name: 'campaign_id', Value: input.campaignId },
                { Name: 'email_log_id', Value: input.emailLogId },
            ],
        }),
    );

    if (!response.MessageId) {
        throw new Error('SES SendEmail returned without a MessageId');
    }

    return { messageId: response.MessageId };
};