export type CustomerAttributeValue = string | number | boolean

export type CustomerAttributes = Record<string, CustomerAttributeValue>

const ATTRIBUTE_KEY_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/
const MAX_ATTRIBUTES = 50
const MAX_ATTRIBUTE_VALUE_LENGTH = 500

export type AttributesParseResult =
  | { ok: true; value: CustomerAttributes }
  | { ok: false; error: string }

/**
 * Parses the JSON textarea used by the customer editor into the same
 * object shape the backend validates (`attributes` on `customers`).
 * Empty input means "no attributes".
 *
 * Kept in step with `customer.schema.ts` so the form reports the common
 * mistakes before the request is sent.
 */
export function parseAttributesJson(raw: string): AttributesParseResult {
  const trimmed = raw.trim()
  if (!trimmed) return { ok: true, value: {} }

  let parsed: unknown
  try {
    parsed = JSON.parse(trimmed)
  } catch {
    return { ok: false, error: "Attributes must be valid JSON." }
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, error: "Attributes must be a JSON object." }
  }

  const entries = Object.entries(parsed)
  if (entries.length > MAX_ATTRIBUTES) {
    return {
      ok: false,
      error: `Attributes must contain at most ${MAX_ATTRIBUTES} keys.`,
    }
  }

  const value: CustomerAttributes = {}
  for (const [key, entry] of entries) {
    if (!ATTRIBUTE_KEY_PATTERN.test(key)) {
      return {
        ok: false,
        error: `Invalid attribute key "${key}": use letters, digits or underscores, starting with a letter.`,
      }
    }

    if (typeof entry === "string") {
      if (entry.length > MAX_ATTRIBUTE_VALUE_LENGTH) {
        return {
          ok: false,
          error: `Attribute "${key}" must be at most ${MAX_ATTRIBUTE_VALUE_LENGTH} characters.`,
        }
      }
      value[key] = entry
      continue
    }

    if (typeof entry === "number") {
      if (!Number.isFinite(entry)) {
        return {
          ok: false,
          error: `Attribute "${key}" must be a finite number.`,
        }
      }
      value[key] = entry
      continue
    }

    if (typeof entry === "boolean") {
      value[key] = entry
      continue
    }

    return {
      ok: false,
      error: `Attribute "${key}" must be a string, number or boolean.`,
    }
  }

  return { ok: true, value }
}

/** Pretty-prints attributes for the editor; no attributes become an empty box. */
export function formatAttributesJson(
  attributes: CustomerAttributes | null | undefined,
): string {
  if (!attributes || Object.keys(attributes).length === 0) return ""
  return JSON.stringify(attributes, null, 2)
}
