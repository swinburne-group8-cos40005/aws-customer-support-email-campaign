import type { DatabaseSession } from '#db/connection';

import { withDatabaseAdvisoryLock } from '#db/connection';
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

jest.mock('#db/connection', () => ({
    withDatabaseAdvisoryLock: jest.fn(),
}));

const CAMPAIGN_ID = '11111111-1111-4111-8111-111111111111';
const CUSTOMER_ID = '33333333-3333-4333-8333-333333333333';
const TEMPLATE_ID = '44444444-4444-4444-8444-444444444444';
const EMAIL_LOG_ID = '22222222-2222-4222-8222-222222222222';

type QueryResult = { rows: unknown[]; rowCount: number | null };

const buildSession = (...results: QueryResult[]): DatabaseSession => {
    const query = jest.fn();
    for (const result of results) {
        query.mockResolvedValueOnce(result);
    }
    return { query, transaction: jest.fn() } as unknown as DatabaseSession;
};

const result = (rows: unknown[] = []): QueryResult => ({
    rows,
    rowCount: rows.length,
});

const mockedAdvisoryLock = withDatabaseAdvisoryLock as jest.MockedFunction<
    typeof withDatabaseAdvisoryLock
>;

beforeEach(() => {
    jest.clearAllMocks();
});

describe('withEmailSendLock', () => {
    it('runs the operation under a campaign/customer advisory lock', async () => {
        const session = buildSession();
        const operation = jest.fn(async () => 'locked');

        mockedAdvisoryLock.mockImplementation(async (_key, run) => run(session));

        await expect(
            withEmailSendLock(CAMPAIGN_ID, CUSTOMER_ID, operation),
        ).resolves.toBe('locked');

        expect(mockedAdvisoryLock).toHaveBeenCalledWith(
            `worker-send:${CAMPAIGN_ID}:${CUSTOMER_ID}`,
            operation,
        );
    });
});

describe('findEmailLogById', () => {
    it('returns the row selected for the email log id', async () => {
        const row = { email_log_id: EMAIL_LOG_ID, send_status: 'queued' };
        const session = buildSession(result([row]));

        await expect(findEmailLogById(EMAIL_LOG_ID, session)).resolves.toBe(row);

        expect((session.query as jest.Mock).mock.calls[0]?.[0]).toContain(
            'FROM email_logs',
        );
        expect((session.query as jest.Mock).mock.calls[0]?.[1]).toEqual([EMAIL_LOG_ID]);
    });

    it('returns null when the log row does not exist', async () => {
        const session = buildSession(result());

        await expect(findEmailLogById(EMAIL_LOG_ID, session)).resolves.toBeNull();
    });
});

describe('hasAlreadySentForCampaignCustomer', () => {
    it('is true when any row for the pair already reached SES', async () => {
        const session = buildSession(result([{ '?column?': 1 }]));

        await expect(
            hasAlreadySentForCampaignCustomer(CAMPAIGN_ID, CUSTOMER_ID, session),
        ).resolves.toBe(true);

        expect((session.query as jest.Mock).mock.calls[0]?.[1]).toEqual([
            CAMPAIGN_ID,
            CUSTOMER_ID,
        ]);
    });

    it('is false when no row matches', async () => {
        const session = buildSession(result());

        await expect(
            hasAlreadySentForCampaignCustomer(CAMPAIGN_ID, CUSTOMER_ID, session),
        ).resolves.toBe(false);
    });
});

describe('findSuppressionReason', () => {
    it('returns null without querying when every address is blank', async () => {
        const session = buildSession();

        await expect(findSuppressionReason(['', '   '], session)).resolves.toBeNull();

        expect(session.query).not.toHaveBeenCalled();
    });

    it('normalizes, lowercases and de-duplicates addresses before querying', async () => {
        const session = buildSession(result([{ reason: 'hard_bounce' }]));

        await expect(
            findSuppressionReason(
                [' Alice@Example.com ', 'alice@example.com', 'BOB@example.com'],
                session,
            ),
        ).resolves.toBe('hard_bounce');

        expect((session.query as jest.Mock).mock.calls[0]?.[1]).toEqual([
            ['alice@example.com', 'bob@example.com'],
        ]);
    });

    it('returns null when the suppression table has no match', async () => {
        const session = buildSession(result());

        await expect(
            findSuppressionReason(['alice@example.com'], session),
        ).resolves.toBeNull();
    });
});

describe('loadWorkerJobContext', () => {
    it('maps campaign, template and customer fields', async () => {
        const session = buildSession(
            result([
                {
                    campaign_status: 'sending',
                    template_id: TEMPLATE_ID,
                    subject_template: 'Hi {{first_name}}',
                    body_text: 'plain',
                    body_html: '<p>html</p>',
                },
            ]),
            result([
                {
                    customer_id: CUSTOMER_ID,
                    email: 'alice@example.com',
                    first_name: 'Alice',
                    attributes: { tier: 'gold' },
                },
            ]),
        );

        await expect(
            loadWorkerJobContext(CAMPAIGN_ID, TEMPLATE_ID, CUSTOMER_ID, session),
        ).resolves.toEqual({
            campaignStatus: 'sending',
            template: {
                templateId: TEMPLATE_ID,
                subjectTemplate: 'Hi {{first_name}}',
                bodyText: 'plain',
                bodyHtml: '<p>html</p>',
            },
            customer: {
                customerId: CUSTOMER_ID,
                email: 'alice@example.com',
                firstName: 'Alice',
                attributes: { tier: 'gold' },
            },
        });

        // The join keeps the template on the campaign's own template_id.
        expect((session.query as jest.Mock).mock.calls[0]?.[0]).toContain(
            'AND t.template_id = c.template_id',
        );
    });

    it('returns null when the campaign or template does not exist', async () => {
        const session = buildSession(result());

        await expect(
            loadWorkerJobContext(CAMPAIGN_ID, TEMPLATE_ID, CUSTOMER_ID, session),
        ).resolves.toBeNull();

        expect(session.query).toHaveBeenCalledTimes(1);
    });

    it('keeps nullable fields and tolerates a missing customer row', async () => {
        const session = buildSession(
            result([
                {
                    campaign_status: 'sending',
                    template_id: TEMPLATE_ID,
                    subject_template: 'Hello',
                    body_text: null,
                    body_html: null,
                },
            ]),
            result([]),
        );

        await expect(
            loadWorkerJobContext(CAMPAIGN_ID, TEMPLATE_ID, CUSTOMER_ID, session),
        ).resolves.toEqual({
            campaignStatus: 'sending',
            template: {
                templateId: TEMPLATE_ID,
                subjectTemplate: 'Hello',
                bodyText: null,
                bodyHtml: null,
            },
            customer: null,
        });
    });

    it('falls back to an empty attribute bag when stored attributes are not an object', async () => {
        const session = buildSession(
            result([
                {
                    campaign_status: 'sending',
                    template_id: TEMPLATE_ID,
                    subject_template: 'Hello',
                    body_text: 'body',
                    body_html: null,
                },
            ]),
            result([
                {
                    customer_id: CUSTOMER_ID,
                    email: 'alice@example.com',
                    first_name: null,
                    attributes: 'legacy-string',
                },
            ]),
        );

        const context = await loadWorkerJobContext(
            CAMPAIGN_ID,
            TEMPLATE_ID,
            CUSTOMER_ID,
            session,
        );

        expect(context?.customer).toEqual({
            customerId: CUSTOMER_ID,
            email: 'alice@example.com',
            firstName: null,
            attributes: {},
        });
    });
});

describe('email log mutations', () => {
    it('marks a log sent and clears the previous error', async () => {
        const session = buildSession(result());

        await markEmailLogSent(EMAIL_LOG_ID, 'ses-msg-1', session);

        const [sql, values] = (session.query as jest.Mock).mock.calls[0] as [
            string,
            unknown[],
        ];
        expect(sql).toContain("send_status = 'sent'");
        expect(values).toEqual([EMAIL_LOG_ID, 'ses-msg-1']);
    });

    it('marks a permanent failure, optionally incrementing the attempt count', async () => {
        const session = buildSession(result(), result());

        await markEmailLogPermanentFailure(EMAIL_LOG_ID, 'rejected', true, session);
        await markEmailLogPermanentFailure(EMAIL_LOG_ID, 'cancelled', false, session);

        expect((session.query as jest.Mock).mock.calls[0]?.[1]).toEqual([
            EMAIL_LOG_ID,
            'rejected',
            1,
        ]);
        expect((session.query as jest.Mock).mock.calls[1]?.[1]).toEqual([
            EMAIL_LOG_ID,
            'cancelled',
            0,
        ]);
    });

    it('truncates long error messages to the column limits', async () => {
        const session = buildSession(result(), result());
        const longMessage = 'x'.repeat(1500);

        await markEmailLogPermanentFailure(EMAIL_LOG_ID, longMessage, false, session);
        await recordEmailLogTransientAttempt(EMAIL_LOG_ID, longMessage, session);

        expect((session.query as jest.Mock).mock.calls[0]?.[1]?.[1]).toHaveLength(1000);
        expect((session.query as jest.Mock).mock.calls[1]?.[1]?.[1]).toHaveLength(1000);
    });

    it('records a transient attempt without changing the send status', async () => {
        const session = buildSession(result());

        await recordEmailLogTransientAttempt(EMAIL_LOG_ID, 'throttled', session);

        const [sql, values] = (session.query as jest.Mock).mock.calls[0] as [
            string,
            unknown[],
        ];
        expect(sql).toContain('attempt_count = attempt_count + 1');
        expect(sql).not.toContain('send_status =');
        expect(values).toEqual([EMAIL_LOG_ID, 'throttled']);
    });
});
