import { useCallback, useEffect, useState } from "react"
import { type AppView } from "@/types"
import { isKnownHash, viewFromHash, viewToHash } from "@/lib/routing"

/**
 * Two-way binding between `location.hash` and the active workspace view.
 *
 * - Deep links (`#/customers`) and browser back/forward drive the view.
 * - `navigate` writes a history entry so Back returns to the previous screen.
 * - An unknown or missing hash is normalised with `replaceState`, so the first
 *   history entry always points at a real view without adding a duplicate.
 */
export function useHashNavigation() {
  const [view, setView] = useState<AppView>(() =>
    viewFromHash(window.location.hash),
  )

  useEffect(() => {
    if (!isKnownHash(window.location.hash)) {
      window.history.replaceState(
        null,
        "",
        viewToHash(viewFromHash(window.location.hash)),
      )
    }

    const handleHashChange = () => {
      setView(viewFromHash(window.location.hash))
    }

    window.addEventListener("hashchange", handleHashChange)
    return () => window.removeEventListener("hashchange", handleHashChange)
  }, [])

  const navigate = useCallback((nextView: AppView) => {
    setView(nextView)
    const nextHash = viewToHash(nextView)
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash
    }
  }, [])

  return { view, navigate }
}
