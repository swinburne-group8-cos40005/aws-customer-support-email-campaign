const mockSend = jest.fn();

jest.mock('@aws-sdk/client-ses', () => ({
    SESClient: jest.fn(() => ({ send: mockSend })),
    SendEmailCommand: jest.fn((input: unknown) => input),
}));

import { isPermanentSesError, sendEmailViaSes } from '#services/ses-sender';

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

describe('sendEmailViaSes', () => {
    it('sends text and HTML bodies with campaign tags', async () => {
        await expect(sendEmailViaSes(baseInput)).resolves.toEqual({
            messageId: 'ses-message-1',
        });

        expect(sentCommand()).toMatchObject({
            Source: 'noreply@emailsupport.id.vn',
            Destination: { ToAddresses: ['alice@example.com'] },
            ConfigurationSetName: 'csep-ses-config-dev',
            Message: {
                Subject: { Data: 'Hello Alice', Charset: 'UTF-8' },
                Body: {
                    Text: { Data: 'plain body', Charset: 'UTF-8' },
                    Html: { Data: '<p>html body</p>', Charset: 'UTF-8' },
                },
            },
            Tags: [
                { Name: 'campaign_id', Value: baseInput.campaignId },
                { Name: 'email_log_id', Value: baseInput.emailLogId },
            ],
        });
    });

    it('sends a text-only body when HTML is absent', async () => {
        await sendEmailViaSes({ ...baseInput, bodyHtml: null });

        const body = (sentCommand().Message as { Body: Record<string, unknown> }).Body;
        expect(body.Text).toEqual({ Data: 'plain body', Charset: 'UTF-8' });
        expect(body.Html).toBeUndefined();
    });

    it('sends an HTML-only body when text is absent', async () => {
        await sendEmailViaSes({ ...baseInput, bodyText: null });

        const body = (sentCommand().Message as { Body: Record<string, unknown> }).Body;
        expect(body.Html).toEqual({ Data: '<p>html body</p>', Charset: 'UTF-8' });
        expect(body.Text).toBeUndefined();
    });

    it('falls back to an empty text body when both bodies are absent', async () => {
        await sendEmailViaSes({ ...baseInput, bodyText: null, bodyHtml: null });

        const body = (sentCommand().Message as { Body: Record<string, unknown> }).Body;
        expect(body.Text).toEqual({ Data: '', Charset: 'UTF-8' });
        expect(body.Html).toBeUndefined();
    });

    it('throws when SES returns no MessageId', async () => {
        mockSend.mockResolvedValue({});

        await expect(sendEmailViaSes(baseInput)).rejects.toThrow(
            'SES SendEmail returned without a MessageId',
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
