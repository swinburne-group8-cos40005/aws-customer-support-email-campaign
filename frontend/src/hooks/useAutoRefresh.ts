import { useEffect, useRef } from "react"

export const DEFAULT_AUTO_REFRESH_MS = 60_000

/**
 * Calls `onRefresh` on an interval, but only while the document is visible so
 * background tabs do not keep polling the API. Returning to the tab refreshes
 * immediately, then resumes the timer with fresh data on screen.
 */
export function useAutoRefresh(
  onRefresh: () => void,
  { intervalMs = DEFAULT_AUTO_REFRESH_MS, enabled = true }: {
    intervalMs?: number
    enabled?: boolean
  } = {},
) {
  const onRefreshRef = useRef(onRefresh)
  onRefreshRef.current = onRefresh

  useEffect(() => {
    if (!enabled || typeof document === "undefined") return

    let timer: ReturnType<typeof setInterval> | undefined

    function stop() {
      if (timer !== undefined) {
        clearInterval(timer)
        timer = undefined
      }
    }

    function start() {
      stop()
      if (document.visibilityState !== "visible") return
      timer = setInterval(() => onRefreshRef.current(), intervalMs)
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        onRefreshRef.current()
      }
      start()
    }

    start()
    document.addEventListener("visibilitychange", handleVisibilityChange)

    return () => {
      stop()
      document.removeEventListener("visibilitychange", handleVisibilityChange)
    }
  }, [enabled, intervalMs])
}
