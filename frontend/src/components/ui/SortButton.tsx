import { type SortDirection } from "@/utils/sort"

const GLYPH: Record<"none" | SortDirection, string> = {
  none: "↕",
  asc: "↑",
  desc: "↓",
}

/**
 * Header control for a sortable table column. The parent `<th>` owns
 * `aria-sort`; this button only needs the label and the current direction.
 */
export function SortButton({
  label,
  direction,
  onClick,
  align = "left",
}: {
  label: string
  direction: SortDirection | null
  onClick: () => void
  align?: "left" | "right"
}) {
  return (
    <button
      className={`inline-flex items-center gap-1 font-semibold transition hover:text-[#33313F] ${
        align === "right" ? "ml-auto" : ""
      }`}
      onClick={onClick}
      type="button"
    >
      {label}
      <span
        aria-hidden="true"
        className={direction ? "text-[#B91C1C]" : "text-[#B0ACB8]"}
      >
        {GLYPH[direction ?? "none"]}
      </span>
    </button>
  )
}
