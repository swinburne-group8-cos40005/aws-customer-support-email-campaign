import { useCallback, useEffect, useState } from "react"
import {
  applyTheme,
  persistTheme,
  prefersDarkMode,
  readStoredTheme,
  resolveInitialTheme,
} from "@/lib/theme"

/**
 * Workspace theme with two layers of persistence:
 *
 * - The explicit choice is stored in `localStorage`, so a reload keeps it.
 * - Until the user toggles, the theme follows `prefers-color-scheme` and keeps
 *   following live OS changes (no stored value = no override).
 *
 * The theme class goes on `<html>`, not the React root, so the pre-paint
 * script in `index.html` and the runtime hook agree on the same element.
 */
export function useTheme() {
  const [darkMode, setDarkMode] = useState<boolean>(() => resolveInitialTheme())

  useEffect(() => {
    applyTheme(darkMode)
  }, [darkMode])

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return
    }
    const media = window.matchMedia("(prefers-color-scheme: dark)")
    const handleChange = (event: MediaQueryListEvent) => {
      // An explicit choice must win over later OS changes.
      if (readStoredTheme() === null) setDarkMode(event.matches)
    }
    media.addEventListener?.("change", handleChange)
    return () => media.removeEventListener?.("change", handleChange)
  }, [])

  const toggleTheme = useCallback(() => {
    setDarkMode((current) => {
      const next = !current
      persistTheme(next)
      return next
    })
  }, [])

  return {
    darkMode,
    toggleTheme,
    /** Re-follow the system preference after an explicit choice. */
    useSystemTheme: useCallback(() => {
      setDarkMode(prefersDarkMode())
    }, []),
  }
}
