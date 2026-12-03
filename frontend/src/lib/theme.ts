/** Where the explicit light/dark choice is stored between sessions. */
export const THEME_STORAGE_KEY = "postly.darkMode"

export type ThemeStorage = Pick<Storage, "getItem" | "setItem">

/**
 * Reads the stored theme choice.
 *
 * Returns `null` when the user has never toggled the theme, so the caller can
 * follow the operating-system preference instead of freezing the first value.
 * Storage failures (private browsing, quota, disabled cookies) are treated as
 * "no choice" rather than breaking the app.
 */
export function readStoredTheme(
  storage: ThemeStorage = window.localStorage,
): boolean | null {
  try {
    const value = storage.getItem(THEME_STORAGE_KEY)
    if (value === "true") return true
    if (value === "false") return false
    return null
  } catch {
    return null
  }
}

/** Whether the operating system currently asks for a dark colour scheme. */
export function prefersDarkMode(): boolean {
  if (typeof window === "undefined") return false
  if (typeof window.matchMedia !== "function") return false
  return window.matchMedia("(prefers-color-scheme: dark)").matches
}

/**
 * Initial theme: an explicit choice wins, otherwise the system preference.
 * Exported separately from the hook so the decision is unit-testable.
 */
export function resolveInitialTheme(
  storage: ThemeStorage = window.localStorage,
): boolean {
  return readStoredTheme(storage) ?? prefersDarkMode()
}

/** Applies the theme class and native control colour scheme to a root element. */
export function applyTheme(
  darkMode: boolean,
  root: HTMLElement = document.documentElement,
): void {
  root.classList.toggle("theme-dark", darkMode)
  root.style.colorScheme = darkMode ? "dark" : "light"
}

/** Persists an explicit choice; failures are non-fatal. */
export function persistTheme(
  darkMode: boolean,
  storage: ThemeStorage = window.localStorage,
): void {
  try {
    storage.setItem(THEME_STORAGE_KEY, String(darkMode))
  } catch {
    // Storage can be unavailable in private mode; the in-memory theme still works.
  }
}
