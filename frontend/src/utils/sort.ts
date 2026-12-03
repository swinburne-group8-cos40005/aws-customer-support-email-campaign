export type SortDirection = "asc" | "desc"

/**
 * Toggles a column sort: the same column flips direction, a new column starts
 * ascending. Kept generic so callers keep their key union instead of casting.
 */
export function toggleSort<Key extends string>(
  currentKey: Key,
  currentDirection: SortDirection,
  nextKey: Key,
): { key: Key; direction: SortDirection } {
  if (currentKey !== nextKey) return { key: nextKey, direction: "asc" }
  return {
    key: nextKey,
    direction: currentDirection === "asc" ? "desc" : "asc",
  }
}

/** Case-insensitive text comparison that stays stable across browsers. */
export function compareText(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: "base" })
}

/** Compares ISO timestamps; unparseable values sort before valid ones. */
export function compareDates(a: string, b: string): number {
  const left = Date.parse(a)
  const right = Date.parse(b)
  if (Number.isNaN(left) && Number.isNaN(right)) return 0
  if (Number.isNaN(left)) return -1
  if (Number.isNaN(right)) return 1
  return left - right
}
