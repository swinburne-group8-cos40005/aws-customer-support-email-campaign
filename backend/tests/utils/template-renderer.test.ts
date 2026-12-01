import type { TemplateCustomerData } from '#utils/template-renderer';

import { renderEmailTemplate, renderTemplateString } from '#utils/template-renderer';

const customer: TemplateCustomerData = {
    email: 'alice@example.com',
    firstName: 'Alice',
    attributes: {
        company: 'Acme <Support> & "Co"',
        tier: 'gold',
        address: { city: 'Hanoi' },
        nested: { deep: { value: 42 } },
        tags: ['vip'],
        empty: null,
    },
};

describe('renderTemplateString', () => {
    it('replaces known placeholders and tolerates whitespace inside the braces', () => {
        expect(
            renderTemplateString('Hi {{ first_name }} <{{email}}> at {{company}}', customer),
        ).toBe('Hi Alice <alice@example.com> at Acme <Support> & "Co"');
    });

    it('falls back to the first_name attribute when firstName is null', () => {
        expect(
            renderTemplateString('{{first_name}}', {
                ...customer,
                firstName: null,
                attributes: { first_name: 'Alicia' },
            }),
        ).toBe('Alicia');
    });

    it('supports firstName as a spelling of the recipient name', () => {
        expect(renderTemplateString('{{firstName}}', customer)).toBe('Alice');
    });

    it('resolves nested attribute paths', () => {
        expect(renderTemplateString('{{address.city}}', customer)).toBe('Hanoi');
        expect(renderTemplateString('{{nested.deep.value}}', customer)).toBe('42');
    });

    it('prefers a literal attribute key that contains a dot', () => {
        expect(renderTemplateString('{{address.city}}', {
            ...customer,
            attributes: { 'address.city': 'Literal dot key' },
        })).toBe('Literal dot key');
    });

    it('renders unknown, null, and object values as empty strings', () => {
        expect(
            renderTemplateString(
                'a{{missing}}b{{empty}}c{{tags}}d{{address.missing}}e',
                customer,
            ),
        ).toBe('abcde');
    });

    it('escapes HTML only when asked', () => {
        expect(
            renderTemplateString('{{company}}', customer, { escapeHtml: true }),
        ).toBe('Acme &lt;Support&gt; &amp; &quot;Co&quot;');
        expect(renderTemplateString('{{company}}', customer)).toBe(
            'Acme <Support> & "Co"',
        );
    });

    it('escapes single quotes in HTML mode', () => {
        expect(
            renderTemplateString("{{name}}", {
                ...customer,
                attributes: { name: "O'Brien" },
            }, { escapeHtml: true }),
        ).toBe('O&#39;Brien');
    });

    it('collapses newlines and trims when stripNewlines is set', () => {
        expect(
            renderTemplateString('  Hello\r\n{{first_name}}\n ', customer, {
                stripNewlines: true,
            }),
        ).toBe('Hello Alice');
    });
});

describe('renderEmailTemplate', () => {
    it('renders the subject, plain body, and escaped HTML body', () => {
        expect(
            renderEmailTemplate(
                {
                    subjectTemplate: 'Hello {{first_name}}\n',
                    bodyText: 'Hi {{first_name}}, {{company}}',
                    bodyHtml: '<p>Hi {{first_name}} at {{company}}</p>',
                },
                customer,
            ),
        ).toEqual({
            subject: 'Hello Alice',
            bodyText: 'Hi Alice, Acme <Support> & "Co"',
            bodyHtml: '<p>Hi Alice at Acme &lt;Support&gt; &amp; &quot;Co&quot;</p>',
        });
    });

    it('keeps absent bodies as null rather than empty strings', () => {
        expect(
            renderEmailTemplate(
                { subjectTemplate: 'Hi', bodyText: null, bodyHtml: null },
                customer,
            ),
        ).toEqual({ subject: 'Hi', bodyText: null, bodyHtml: null });
    });
});
