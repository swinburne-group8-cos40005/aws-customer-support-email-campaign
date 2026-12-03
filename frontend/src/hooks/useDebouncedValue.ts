import { useEffect, useState } from "react"

/**
 * Delays a fast-changing value (usually a search box) until it has been stable
 * for `delayMs`. The timer restarts on every change and is cleared on unmount.
 */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value)

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs)
    return () => clearTimeout(timer)
  }, [value, delayMs])

  return debounced
}
