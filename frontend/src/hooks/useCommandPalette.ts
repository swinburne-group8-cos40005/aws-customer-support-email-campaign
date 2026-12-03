import { useCallback, useEffect, useState } from "react"

/**
 * Open/close state for the command palette plus the global Ctrl/Cmd+K toggle.
 *
 * The listener lives on `window` so the palette works from every screen,
 * including the campaign wizard where the section header is not rendered.
 */
export function useCommandPalette() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === "k"
      ) {
        event.preventDefault()
        setOpen((current) => !current)
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [])

  const close = useCallback(() => setOpen(false), [])

  return { open, setOpen, close }
}
