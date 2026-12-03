import { describe, expect, it } from "vitest"
import { type Campaign } from "@/lib/api"
import { sortCampaigns } from "@/utils/campaignSort"

function campaign(overrides: Partial<Campaign>): Campaign {
  return {
    campaignId: "id",
    name: "Campaign",
    templateId: "template",
    segmentId: "segment",
    status: "draft",
    scheduledAt: null,
    updatedAt: "2026-01-01T00:00:00Z",
    ...overrides,
  }
}

const campaigns: Campaign[] = [
  campaign({
    campaignId: "b",
    name: "Beta",
    status: "scheduled",
    updatedAt: "2026-03-01T00:00:00Z",
  }),
  campaign({
    campaignId: "a",
    name: "Alpha",
    status: "draft",
    updatedAt: "2026-02-01T00:00:00Z",
  }),
]

describe("sortCampaigns", () => {
  it("sorts by last updated in both directions", () => {
    expect(sortCampaigns(campaigns, "updated-desc").map((c) => c.name)).toEqual([
      "Beta",
      "Alpha",
    ])
    expect(sortCampaigns(campaigns, "updated-asc").map((c) => c.name)).toEqual([
      "Alpha",
      "Beta",
    ])
  })

  it("sorts by name in both directions", () => {
    expect(sortCampaigns(campaigns, "name-asc").map((c) => c.name)).toEqual([
      "Alpha",
      "Beta",
    ])
    expect(sortCampaigns(campaigns, "name-desc").map((c) => c.name)).toEqual([
      "Beta",
      "Alpha",
    ])
  })

  it("sorts by status and does not mutate the input", () => {
    expect(sortCampaigns(campaigns, "status-asc").map((c) => c.status)).toEqual([
      "draft",
      "scheduled",
    ])
    expect(campaigns.map((c) => c.name)).toEqual(["Beta", "Alpha"])
  })
})
