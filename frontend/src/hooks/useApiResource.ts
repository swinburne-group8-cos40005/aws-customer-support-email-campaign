import { useCallback, useEffect, useState } from "react"
import { ApiError } from "@/lib/api"

export type ApiResource<T> = {
  data: T | null
  error: ApiError | null
  loading: boolean
  reload: () => void
}

/**
 * Loads one API resource and exposes loading / error / reload.
 * `load` must be stable (wrap it in useCallback); a change refetches and
 * aborts the request still in flight. `enabled: false` keeps it idle.
 */
export function useApiResource<T>(
  load: (signal: AbortSignal) => Promise<T>,
  enabled = true,
): ApiResource<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<ApiError | null>(null)
  const [loading, setLoading] = useState(enabled)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    if (!enabled) {
      setLoading(false)
      setError(null)
      return
    }
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    load(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return
        setData(result)
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return
        setError(
          err instanceof ApiError
            ? err
            : new ApiError(
                err instanceof Error ? err.message : "Something went wrong while loading the data.",
                "UNKNOWN",
                0,
              ),
        )
        setLoading(false)
      })
    return () => controller.abort()
  }, [load, enabled, reloadKey])

  const reload = useCallback(() => setReloadKey((key) => key + 1), [])

  return { data, error, loading, reload }
}
