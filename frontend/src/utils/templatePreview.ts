export const SAMPLE_CUSTOMER_CONTEXT: Record<string, string> = {
  first_name: "An",
  email: "an.lam@example.com",
  city: "Hanoi",
  tier: "gold",
  points: "250",
}

export const TEMPLATE_PLACEHOLDERS = [
  "{{first_name}}",
  "{{points}}",
  "{{city}}",
  "{{tier}}",
  "{{email}}",
] as const

/** Substitutes known `{{variable}}` placeholders with sample customer values. */
export function renderTemplateString(
  template: string,
  context: Record<string, string> = SAMPLE_CUSTOMER_CONTEXT,
): string {
  return template.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (match, key: string) => {
    return Object.prototype.hasOwnProperty.call(context, key) ? context[key] : match
  })
}

/** Converts HTML markup into clean plain text without requiring DOM APIs. */
export function stripHtmlToText(html: string): string {
  if (!html) return ""

  return html
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "• ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

/**
 * Strips potentially active script/embed constructs before placing HTML inside
 * an isolated sandboxed preview iframe (`sandbox=""`).
 */
export function sanitizePreviewHtml(html: string): string {
  if (!html) return ""

  return html
    .replace(/<(script|iframe|object|embed|link|meta)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<(iframe|object|embed|link|meta)\b[^>]*\/?>/gi, "")
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*'|javascript:[^\s>]+)/gi, '$1="#"')
}
