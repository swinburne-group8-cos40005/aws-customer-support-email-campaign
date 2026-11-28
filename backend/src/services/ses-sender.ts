import { SendRawEmailCommand, SESClient } from '@aws-sdk/client-ses';

export interface SendEmailInput {
    to: string;
    subject: string;
    bodyText: string | null;
    bodyHtml: string | null;
    campaignId: string;
    emailLogId: string;
    unsubscribeUrl?: string;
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

const _sanitizeHeaderValue = (value: string): string =>
    value.replace(/[\r\n]+/g, ' ').trim();

const _encodeUtf8Header = (value: string): string => {
    const clean = _sanitizeHeaderValue(value);
    if (/^[\x20-\x7E]*$/.test(clean)) {
        return clean;
    }
    return `=?UTF-8?B?${Buffer.from(clean, 'utf8').toString('base64')}?=`;
};

const _wrapBase64 = (content: string): string => {
    const encoded = Buffer.from(content, 'utf8').toString('base64');
    return encoded.replace(/.{1,76}/g, '$&\r\n').trimEnd();
};

export const appendUnsubscribeFooter = (input: {
    bodyText: string | null;
    bodyHtml: string | null;
    unsubscribeUrl: string;
}): { bodyText: string | null; bodyHtml: string | null } => {
    const safeUrl = _sanitizeHeaderValue(input.unsubscribeUrl);
    const htmlUrl = safeUrl.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

    const textFooter = `\n\n---\nTo unsubscribe from future campaign emails, visit: ${safeUrl}`;
    const htmlFooter =
        `<hr style="margin-top:24px;border:none;border-top:1px solid #e2e8f0" />` +
        `<p style="font-size:12px;color:#64748b">Don&#39;t want to receive these emails? ` +
        `<a href="${htmlUrl}">Unsubscribe in one click</a>.</p>`;

    const bodyText =
        input.bodyText !== null ? `${input.bodyText}${textFooter}` : null;

    let bodyHtml: string | null = null;
    if (input.bodyHtml !== null) {
        bodyHtml = /<\/body>/i.test(input.bodyHtml)
            ? input.bodyHtml.replace(/<\/body>/i, `${htmlFooter}</body>`)
            : `${input.bodyHtml}${htmlFooter}`;
    }

    if (bodyText === null && bodyHtml === null) {
        return { bodyText: textFooter.trimStart(), bodyHtml: null };
    }

    return { bodyText, bodyHtml };
};

export const buildRawMimeMessage = (input: {
    from: string;
    to: string;
    subject: string;
    bodyText: string | null;
    bodyHtml: string | null;
    unsubscribeUrl?: string;
}): string => {
    const headers = [
        `From: ${_sanitizeHeaderValue(input.from)}`,
        `To: ${_sanitizeHeaderValue(input.to)}`,
        `Subject: ${_encodeUtf8Header(input.subject)}`,
        'MIME-Version: 1.0',
    ];

    if (input.unsubscribeUrl) {
        const cleanUrl = _sanitizeHeaderValue(input.unsubscribeUrl);
        headers.push(`List-Unsubscribe: <${cleanUrl}>`);
        headers.push('List-Unsubscribe-Post: List-Unsubscribe=One-Click');
    }

    const hasText = input.bodyText !== null;
    const hasHtml = input.bodyHtml !== null;

    if (hasText && hasHtml) {
        const boundary = `----=_Part_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
        return [
            headers.join('\r\n'),
            '',
            `--${boundary}`,
            'Content-Type: text/plain; charset=UTF-8',
            'Content-Transfer-Encoding: base64',
            '',
            _wrapBase64(input.bodyText ?? ''),
            `--${boundary}`,
            'Content-Type: text/html; charset=UTF-8',
            'Content-Transfer-Encoding: base64',
            '',
            _wrapBase64(input.bodyHtml ?? ''),
            `--${boundary}--`,
            '',
        ].join('\r\n');
    }

    const contentType = hasHtml
        ? 'text/html; charset=UTF-8'
        : 'text/plain; charset=UTF-8';
    const content = hasHtml ? (input.bodyHtml ?? '') : (input.bodyText ?? '');

    headers.push(`Content-Type: ${contentType}`);
    headers.push('Content-Transfer-Encoding: base64');

    return `${headers.join('\r\n')}\r\n\r\n${_wrapBase64(content)}\r\n`;
};

export const isPermanentSesError = (error: unknown): boolean => {
    if (!error || typeof error !== 'object') {
        return false;
    }

    const err = error as { name?: string; Code?: string };
    return (
        (typeof err.name === 'string' && PERMANENT_SES_ERROR_NAMES.has(err.name)) ||
        (typeof err.Code === 'string' && PERMANENT_SES_ERROR_NAMES.has(err.Code))
    );
};

export const sendEmailViaSes = async (
    input: SendEmailInput,
): Promise<SendEmailOutput> => {
    const source = _requireEnv('SES_FROM_EMAIL');
    const configurationSetName = _requireEnv('SES_CONFIGURATION_SET');

    const rawMime = buildRawMimeMessage({
        from: source,
        to: input.to,
        subject: input.subject,
        bodyText: input.bodyText,
        bodyHtml: input.bodyHtml,
        unsubscribeUrl: input.unsubscribeUrl,
    });

    const response = await _getSesClient().send(
        new SendRawEmailCommand({
            Source: source,
            Destinations: [input.to],
            ConfigurationSetName: configurationSetName,
            RawMessage: {
                Data: Buffer.from(rawMime, 'utf8'),
            },
            Tags: [
                { Name: 'campaign_id', Value: input.campaignId },
                { Name: 'email_log_id', Value: input.emailLogId },
            ],
        }),
    );

    if (!response.MessageId) {
        throw new Error('SES SendRawEmail returned without a MessageId');
    }

    return { messageId: response.MessageId };
};