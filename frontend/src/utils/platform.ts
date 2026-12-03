/**
 * Platform helpers for shortcut labels. `navigator.platform` is deprecated but
 * still the most reliable synchronous signal in the browsers we support; the
 * fallback keeps tests and non-browser rendering on the Ctrl label.
 */
export function isMacLike(): boolean {
  if (typeof navigator === "undefined") return false
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform)
}

/** Short label for the command palette shortcut ("⌘K" or "Ctrl K"). */
export function commandPaletteShortcutLabel(): string {
  return isMacLike() ? "⌘K" : "Ctrl K"
}
