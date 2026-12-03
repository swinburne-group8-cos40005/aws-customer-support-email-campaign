import { type Campaign } from "@/lib/api"
import { compareDates, compareText } from "@/utils/sort"

export type CampaignSort =
  | "updated-desc"
  | "updated-asc"
  | "name-asc"
  | "name-desc"
  | "status-asc"

export const CAMPAIGN_SORT_OPTIONS: Array<{
  value: CampaignSort
  label: string
}> = [
  { value: "updated-desc", label: "Last updated (newest)" },
  { value: "updated-asc", label: "Last updated (oldest)" },
  { value: "name-asc", label: "Name (A–Z)" },
  { value: "name-desc", label: "Name (Z–A)" },
  { value: "status-asc", label: "Status (A–Z)" },
]

/**
 * Sorts the campaigns loaded on the current page. The API has no sort
 * parameter, so this is intentionally a page-local view rather than a global
 * ordering; the footer tells the user that.
 */
export function sortCampaigns(
  campaigns: Campaign[],
  sort: CampaignSort,
): Campaign[] {
  const rows = [...campaigns]
  rows.sort((a, b) => {
    switch (sort) {
      case "name-asc":
        return compareText(a.name, b.name)
      case "name-desc":
        return compareText(b.name, a.name)
      case "status-asc":
        return compareText(a.status, b.status)
      case "updated-asc":
        return compareDates(a.updatedAt ?? "", b.updatedAt ?? "")
      case "updated-desc":
        return compareDates(b.updatedAt ?? "", a.updatedAt ?? "")
    }
  })
  return rows
}
