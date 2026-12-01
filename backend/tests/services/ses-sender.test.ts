const mockSend = jest.fn();

jest.mock('@aws-sdk/client-ses', () => ({
    SESClient: jest.fn(() => ({ send: mockSend })),
    SendRawEmailCommand: jest.fn((input: unknown) => input),
}));

import {
    appendUnsubscribeFooter,
    buildRawMimeMessage,
    isPermanentSesError,
    sendEmailViaSes,
} from '#services/ses-sender';

const baseInput = {
    to: 'alice@example.com',
    subject: 'Hello Alice',
    bodyText: 'plain body',
    bodyHtml: '<p>html body</p>',
    campaignId: '11111111-1111-4111-8111-111111111111',
    emailLogId: '22222222-2222-4222-8222-222222222222',
};

const sentCommand = (): Record<string, unknown> => {
    const call = mockSend.mock.calls[0] as [Record<string, unknown>];
    return call[0];
};

const sentMime = (): string => {
    const raw = sentCommand().RawMessage as { Data: Buffer };
    return raw.Data.toString('utf8');
};

beforeEach(() => {
    mockSend.mockReset();
    mockSend.mockResolvedValue({ MessageId: 'ses-message-1' });
    process.env.SES_FROM_EMAIL = 'noreply@emailsupport.id.vn';
    process.env.SES_CONFIGURATION_SET = 'csep-ses-config-dev';
});

afterAll(() => {
    delete process.env.SES_FROM_EMAIL;
    delete process.env.SES_CONFIGURATION_SET;
});

describe('buildRawMimeMessage', () => {
    it('builds a multipart/alternative message with both bodies', () => {
        const mime = buildRawMimeMessage({
            from: 'noreply@emailsupport.id.vn',
            to: 'alice@example.com',
            subject: 'Hello Alice',
            bodyText: 'plain body',
            bodyHtml: '<p>html body</p>',
        });

        expect(mime).toContain('From: noreply@emailsupport.id.vn');
        expect(mime).toContain('To: alice@example.com');
        expect(mime).toContain('Subject: Hello Alice');
        expect(mime).toContain('MIME-Version: 1.0');
        expect(mime).toContain('Content-Type: multipart/alternative');
        expect(mime).toContain(
            Buffer.from('plain body', 'utf8').toString('base64'),
        );
        expect(mime).toContain(
            Buffer.from('<p>html body</p>', 'utf8').toString('base64'),
        );
    });

    it('builds a single text/plain part when HTML is absent', () => {
        const mime = buildRawMimeMessage({
            from: 'noreply@emailsupport.id.vn',
            to: 'alice@example.com',
            subject: 'Hi',
            bodyText: 'plain only',
            bodyHtml: null,
        });

        expect(mime).toContain('Content-Type: text/plain; charset=UTF-8');
        expect(mime).not.toContain('multipart/alternative');
        expect(mime).toContain(
            Buffer.from('plain only', 'utf8').toString('base64'),
        );
    });

    it('builds a single text/html part when text is absent', () => {
        const mime = buildRawMimeMessage({
            from: 'noreply@emailsupport.id.vn',
            to: 'alice@example.com',
            subject: 'Hi',
            bodyText: null,
            bodyHtml: '<p>html only</p>',
        });

        expect(mime).toContain('Content-Type: text/html; charset=UTF-8');
        expect(mime).not.toContain('multipart/alternative');
    });

    it('falls back to an empty text/plain part when both bodies are absent', () => {
        const mime = buildRawMimeMessage({
            from: 'noreply@emailsupport.id.vn',
            to: 'alice@example.com',
            subject: 'Hi',
            bodyText: null,
            bodyHtml: null,
        });

        expect(mime).toContain('Content-Type: text/plain; charset=UTF-8');
        expect(mime).toMatch(/Content-Transfer-Encoding: base64\r\n\r\n\r\n$/);
    });

    it('adds the one-click List-Unsubscribe headers when a URL is given', () => {
        const mime = buildRawMimeMessage({
            from: 'noreply@emailsupport.id.vn',
            to: 'alice@example.com',
            subject: 'Hi',
            bodyText: 'body',
            bodyHtml: null,
            unsubscribeUrl: 'https://api.example.com/v1/public/unsubscribe?token=abc',
        });

        expect(mime).toContain(
            'List-Unsubscribe: <https://api.example.com/v1/public/unsubscribe?token=abc>',
        );
        expect(mime).toContain('List-Unsubscribe-Post: List-Unsubscribe=One-Click');
    });

    it('omits the List-Unsubscribe headers without a URL', () => {
        const mime = buildRawMimeMessage({
            from: 'noreply@emailsupport.id.vn',
            to: 'alice@example.com',
            subject: 'Hi',
            bodyText: 'body',
            bodyHtml: null,
        });

        expect(mime).not.toContain('List-Unsubscribe');
    });

    it('RFC 2047-encodes non-ASCII subjects', () => {
        const mime = buildRawMimeMessage({
            from: 'noreply@emailsupport.id.vn',
            to: 'alice@example.com',
            subject: 'Xin chào bạn',
            bodyText: 'body',
            bodyHtml: null,
        });

        const expected = `=?UTF-8?B?${Buffer.from('Xin chào bạn', 'utf8').toString(
            'base64',
        )}?=`;
        expect(mime).toContain(`Subject: ${expected}`);
    });

    it('strips CR/LF from header values to prevent header injection', () => {
        const mime = buildRawMimeMessage({
            from: 'noreply@emailsupport.id.vn\r\nBcc: evil@example.com',
            to: 'alice@example.com',
            subject: 'Hi\r\nBcc: evil@example.com',
            bodyText: 'body',
            bodyHtml: null,
        });

        expect(mime).toContain('From: noreply@emailsupport.id.vn Bcc: evil@example.com');
        expect(mime).toContain('Subject: Hi Bcc: evil@example.com');
        expect(mime).not.toMatch(/\r\nBcc: evil@example\.com\r\n/);
    });

    it('wraps base64 bodies at 76 characters', () => {
        const longText = 'a'.repeat(300);
        const mime = buildRawMimeMessage({
            from: 'noreply@emailsupport.id.vn',
            to: 'alice@example.com',
            subject: 'Hi',
            bodyText: longText,
            bodyHtml: null,
        });

        const lines = mime.split('\r\n');
        const bodyLines = lines.slice(lines.findIndex((line) => line === ''));
        for (const line of bodyLines) {
            expect(line.length).toBeLessThanOrEqual(76);
        }
    });
});

describe('appendUnsubscribeFooter', () => {
    const url = 'https://api.example.com/v1/public/unsubscribe?token=a&b=1';

    it('appends a text footer and an HTML footer with an escaped link', () => {
        const result = appendUnsubscribeFooter({
            bodyText: 'hello',
            bodyHtml: '<p>hello</p>',
            unsubscribeUrl: url,
        });

        expect(result.bodyText).toContain('To unsubscribe from future campaign emails');
        expect(result.bodyText).toContain(url);
        expect(result.bodyHtml).toContain('href="https://api.example.com/v1/public/unsubscribe?token=a&amp;b=1"');
        expect(result.bodyHtml).toContain('Unsubscribe in one click');
    });

    it('inserts the HTML footer before </body> when present', () => {
        const result = appendUnsubscribeFooter({
            bodyText: null,
            bodyHtml: '<html><body><p>hello</p></body></html>',
            unsubscribeUrl: url,
        });

        expect(result.bodyHtml).toMatch(/Unsubscribe in one click<\/a>\.<\/p><\/body>/);
    });

    it('keeps absent bodies null and falls back to a text-only footer', () => {
        const bothAbsent = appendUnsubscribeFooter({
            bodyText: null,
            bodyHtml: null,
            unsubscribeUrl: url,
        });
        expect(bothAbsent.bodyHtml).toBeNull();
        expect(bothAbsent.bodyText).toContain('To unsubscribe from future campaign emails');

        const htmlOnly = appendUnsubscribeFooter({
            bodyText: null,
            bodyHtml: '<p>hello</p>',
            unsubscribeUrl: url,
        });
        expect(htmlOnly.bodyText).toBeNull();
        expect(htmlOnly.bodyHtml).toContain('Unsubscribe in one click');
    });

    it('strips CR/LF from the URL before embedding it', () => {
        const result = appendUnsubscribeFooter({
            bodyText: 'hello',
            bodyHtml: null,
            unsubscribeUrl: 'https://api.example.com/x\r\nBcc: evil@example.com',
        });

        expect(result.bodyText).not.toContain('\r');
        expect(result.bodyText).not.toContain('\nBcc:');
        expect(result.bodyText).toContain('https://api.example.com/x Bcc: evil@example.com');
    });
});

describe('sendEmailViaSes', () => {
    it('sends a raw MIME message with campaign tags', async () => {
        await expect(
            sendEmailViaSes({
                ...baseInput,
                unsubscribeUrl: 'https://api.example.com/v1/public/unsubscribe?token=abc',
            }),
        ).resolves.toEqual({ messageId: 'ses-message-1' });

        expect(sentCommand()).toMatchObject({
            Source: 'noreply@emailsupport.id.vn',
            Destinations: ['alice@example.com'],
            ConfigurationSetName: 'csep-ses-config-dev',
            Tags: [
                { Name: 'campaign_id', Value: baseInput.campaignId },
                { Name: 'email_log_id', Value: baseInput.emailLogId },
            ],
        });
        expect(sentCommand().RawMessage).toBeInstanceOf(Object);
        expect(sentMime()).toContain('List-Unsubscribe:');
        expect(sentMime()).toContain('multipart/alternative');
    });

    it('omits the unsubscribe headers when the worker has no public base URL', async () => {
        await sendEmailViaSes(baseInput);

        expect(sentMime()).not.toContain('List-Unsubscribe');
    });

    it('throws when SES returns no MessageId', async () => {
        mockSend.mockResolvedValue({});

        await expect(sendEmailViaSes(baseInput)).rejects.toThrow(
            'SES SendRawEmail returned without a MessageId',
        );
    });

    it.each(['SES_FROM_EMAIL', 'SES_CONFIGURATION_SET'])(
        'throws before sending when %s is missing',
        async (name) => {
            delete process.env[name];

            await expect(sendEmailViaSes(baseInput)).rejects.toThrow(
                `Missing required environment variable: ${name}`,
            );
            expect(mockSend).not.toHaveBeenCalled();
        },
    );
});

describe('isPermanentSesError', () => {
    it.each([
        'MessageRejected',
        'InvalidParameterValue',
        'InvalidParameterValueException',
        'MailFromDomainNotVerifiedException',
        'AccountSendingPausedException',
        'ConfigurationSetDoesNotExistException',
    ])('treats %s (name) as permanent', (name) => {
        expect(isPermanentSesError(Object.assign(new Error('nope'), { name }))).toBe(
            true,
        );
    });

    it('reads the legacy Code field as well as name', () => {
        expect(isPermanentSesError({ Code: 'MessageRejected' })).toBe(true);
    });

    it.each([null, undefined, 'MessageRejected', {}, { name: 'Throttling' }])(
        'treats %p as transient',
        (value) => {
            expect(isPermanentSesError(value)).toBe(false);
        },
    );
});
