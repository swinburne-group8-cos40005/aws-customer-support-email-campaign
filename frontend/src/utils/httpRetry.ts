/**
 * Deduplicates concurrent invocations of an async operation so simultaneous
 * callers share a single in-flight promise (e.g. Cognito refresh-token rotation).
 */
export function createSingleFlight<T>(fn: () => Promise<T>): () => Promise<T> {
  let inflight: Promise<T> | null = null

  return () => {
    if (!inflight) {
      inflight = fn().finally(() => {
        inflight = null
      })
    }
    return inflight
  }
}

/**
 * Normalizes API paths so callers may pass either "/campaigns" or "/v1/campaigns"
 * while always targeting a single "/v1/..." prefix.
 */
export function normalizeApiPath(path: string): string {
  const trimmed = path.trim()
  if (!trimmed) {
    throw new Error("API path must not be empty.")
  }

  const withLeadingSlash = trimmed.startsWith("/") ? trimmed : `/${trimmed}`
  if (withLeadingSlash === "/v1/v1" || withLeadingSlash.startsWith("/v1/v1/")) {
    throw new Error(`Invalid duplicate /v1 prefix in API path: ${path}`)
  }

  if (withLeadingSlash === "/v1" || withLeadingSlash.startsWith("/v1/")) {
    return withLeadingSlash
  }

  return `/v1${withLeadingSlash}`
}

/** Returns true when a response represents a transient database unavailability (503). */
export function isRetryableDbUnavailable(status: number, code?: string): boolean {
  return status === 503 || code === "DB_UNAVAILABLE"
}

/** Delays for `ms` milliseconds and rejects immediately with AbortError if aborted. */
export function sleepWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(new DOMException("The operation was aborted.", "AbortError"))
  }

  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort)
      resolve()
    }, ms)

    const onAbort = () => {
      clearTimeout(timer)
      reject(new DOMException("The operation was aborted.", "AbortError"))
    }

    signal?.addEventListener("abort", onAbort, { once: true })
  })
}

/**
 * Decodes the unverified middle payload segment of a JWT solely for client UI
 * display (such as showing the signed-in user's email). Never used for security checks.
 */
export function parseJwtPayload(token: string): Record<string, unknown> | null {
  const parts = token.split(".")
  if (parts.length !== 3 || !parts[1]) return null

  try {
    const base64Url = parts[1]
    const padded = base64Url
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(base64Url.length + ((4 - (base64Url.length % 4)) % 4), "=")

    const binary = atob(padded)
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    const decoded = new TextDecoder().decode(bytes)
    const parsed = JSON.parse(decoded) as unknown

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null
    }
    return parsed as Record<string, unknown>
  } catch {
    return null
  }
}
