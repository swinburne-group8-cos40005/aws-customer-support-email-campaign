export interface TemplateCustomerData {
    email: string;
    firstName: string | null;
    attributes: Record<string, unknown>;
}

export interface RenderedEmailContent {
    subject: string;
    bodyText: string | null;
    bodyHtml: string | null;
}

const PLACEHOLDER_PATTERN = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

const _escapeHtml = (value: string): string =>
    value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');

const _resolveNestedValue = (
    source: Record<string, unknown>,
    path: string,
): unknown => {
    if (Object.prototype.hasOwnProperty.call(source, path)) {
        return source[path];
    }

    const parts = path.split('.');
    let current: unknown = source;
    for (const part of parts) {
        if (
            current === null ||
            typeof current !== 'object' ||
            !Object.prototype.hasOwnProperty.call(current, part)
        ) {
            return undefined;
        }
        current = (current as Record<string, unknown>)[part];
    }
    return current;
};

const _lookupPlaceholder = (
    key: string,
    customer: TemplateCustomerData,
): string => {
    let raw: unknown;

    if (key === 'first_name' || key === 'firstName') {
        raw = customer.firstName ?? customer.attributes[key];
    } else if (key === 'email') {
        raw = customer.email;
    } else {
        raw = _resolveNestedValue(customer.attributes, key);
    }

    if (raw === null || raw === undefined) {
        return '';
    }
    if (typeof raw === 'object') {
        return '';
    }
    return String(raw);
};

export const renderTemplateString = (
    template: string,
    customer: TemplateCustomerData,
    options: { escapeHtml?: boolean; stripNewlines?: boolean } = {},
): string => {
    const rendered = template.replace(PLACEHOLDER_PATTERN, (_match, key: string) => {
        const value = _lookupPlaceholder(key, customer);
        return options.escapeHtml ? _escapeHtml(value) : value;
    });

    if (options.stripNewlines) {
        return rendered.replace(/[\r\n]+/g, ' ').trim();
    }
    return rendered;
};

export const renderEmailTemplate = (
    template: {
        subjectTemplate: string;
        bodyText: string | null;
        bodyHtml: string | null;
    },
    customer: TemplateCustomerData,
): RenderedEmailContent => {
    const subject = renderTemplateString(template.subjectTemplate, customer, {
        stripNewlines: true,
    });
    const bodyText =
        template.bodyText !== null
            ? renderTemplateString(template.bodyText, customer)
            : null;
    const bodyHtml =
        template.bodyHtml !== null
            ? renderTemplateString(template.bodyHtml, customer, {
                  escapeHtml: true,
              })
            : null;

    return { subject, bodyText, bodyHtml };
};