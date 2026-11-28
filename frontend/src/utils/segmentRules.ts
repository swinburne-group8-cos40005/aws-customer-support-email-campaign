export const SEGMENT_RULE_FIELDS = ["city", "tier", "points", "email"] as const

export const SEGMENT_RULE_OPS = [
  { value: "eq", label: "equals (=)" },
  { value: "neq", label: "not equals (!=)" },
  { value: "gt", label: "greater than (>)" },
  { value: "gte", label: "at least (>=)" },
  { value: "lt", label: "less than (<)" },
  { value: "lte", label: "at most (<=)" },
  { value: "contains", label: "contains" },
] as const

const NUMERIC_OPS = new Set(["gt", "gte", "lt", "lte"])

/** Builds a backend-compatible `{ field, op, value }` rule object. */
export function buildSimpleRule(
  field: string,
  op: string,
  rawValue: string,
): Record<string, unknown> {
  const trimmedField = field.trim()
  const trimmedValue = rawValue.trim()
  if (!trimmedField || !trimmedValue) {
    throw new Error("Rule field and value are required.")
  }

  let value: string | number = trimmedValue
  if (
    (trimmedField === "points" || NUMERIC_OPS.has(op)) &&
    /^-?\d+(\.\d+)?$/.test(trimmedValue)
  ) {
    value = Number(trimmedValue)
  }

  return {
    field: trimmedField,
    op,
    value,
  }
}

/** Parses and validates raw JSON text as a non-null plain JSON object. */
export function parseRulesJson(
  raw: string,
): { ok: true; value: Record<string, unknown> } | { ok: false; error: string } {
  const trimmed = raw.trim()
  if (!trimmed) {
    return { ok: true, value: {} }
  }

  try {
    const parsed = JSON.parse(trimmed) as unknown
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ok: false, error: "Rules must be a JSON object (e.g. {\"tier\": \"gold\"})." }
    }
    return { ok: true, value: parsed as Record<string, unknown> }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? `Invalid JSON: ${err.message}` : "Invalid JSON rules.",
    }
  }
}

const OP_SYMBOLS: Record<string, string> = {
  eq: "=",
  neq: "!=",
  gt: ">",
  gte: ">=",
  lt: "<",
  lte: "<=",
  contains: "contains",
}

/** Formats segment rules concisely for display cards. */
export function formatRulesSummary(rules: Record<string, unknown> | undefined | null): string {
  if (!rules || Object.keys(rules).length === 0) {
    return "All / manual membership"
  }

  if (
    typeof rules.field === "string" &&
    typeof rules.op === "string" &&
    rules.value !== undefined
  ) {
    const opLabel = OP_SYMBOLS[rules.op] ?? rules.op
    return `${rules.field} ${opLabel} ${String(rules.value)}`
  }

  return JSON.stringify(rules)
}
