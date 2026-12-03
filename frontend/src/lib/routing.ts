import { type AppView } from "@/types"

/**
 * Canonical hash for each workspace view. Paths are plural where the view is a
 * collection (`#/campaigns`, `#/templates`) so deep links read naturally and
 * stay stable if the sidebar label changes.
 */
export const HASH_BY_VIEW: Record<AppView, string> = {
  overview: "#/overview",
  campaign: "#/campaigns",
  templates: "#/templates",
  audience: "#/audience",
  customers: "#/customers",
  "audit-logs": "#/audit-logs",
  settings: "#/settings",
  help: "#/help",
}

export const DEFAULT_VIEW: AppView = "overview"

const VIEW_BY_HASH = new Map<string, AppView>(
  Object.entries(HASH_BY_VIEW).map(([view, hash]) => [hash, view as AppView]),
)

/** The deep-link hash for a view. */
export function viewToHash(view: AppView): string {
  return HASH_BY_VIEW[view]
}

/**
 * Resolves a `location.hash` to a view. Unknown, empty or malformed hashes fall
 * back to the default view so a bad link still lands on a working screen.
 * Accepts hashes with or without a trailing slash and ignores query strings.
 */
export function viewFromHash(hash: string): AppView {
  const normalized = `#/${hash
    .replace(/^#\/?/, "")
    .split(/[?#]/)[0]
    .replace(/\/+$/, "")}`
  return VIEW_BY_HASH.get(normalized) ?? DEFAULT_VIEW
}

/**
 * Whether a hash already points at a known view. The caller uses this to decide
 * between `pushState` (user navigation) and `replaceState` (URL clean-up).
 */
export function isKnownHash(hash: string): boolean {
  return VIEW_BY_HASH.has(hash)
}
