/**
 * Unified HTTP client adapter for statistics and reporting endpoints.
 * Delegates authentication, single-flight token refresh, 503 retries, and error
 * envelope parsing to `@/lib/api`.
 */
import { ApiError, apiRequest } from "@/lib/api"

export { ApiError as ApiRequestError }

export function apiGet<T>(
  path: string,
  options: { query?: Record<string, string | number | undefined>; signal?: AbortSignal } = {},
): Promise<T> {
  return apiRequest<T>(path, {
    method: "GET",
    query: options.query,
    signal: options.signal,
  })
}
