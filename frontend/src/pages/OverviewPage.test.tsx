import { act, render, screen } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { StatsOverview } from "@/api/stats"
import { useStatsOverview } from "@/hooks/useStats"
import { OverviewPage } from "@/pages/OverviewPage"

vi.mock("@/hooks/useStats", () => ({
  useStatsOverview: vi.fn(),
}))

const overview: StatsOverview = {
  generatedAt: "2026-12-04T04:30:00.000Z",
  totals: {
    sent: 100,
    delivered: 98,
    bounced: 1,
    complained: 0,
    failed: 1,
    pending: 0,
    campaigns: 3,
  },
  rates: { delivery: 0.98, bounce: 0.01, complaint: 0 },
  alerts: { bounce: "ok", complaint: "ok" },
  campaignsByStatus: {
    draft: 1,
    scheduled: 0,
    sending: 0,
    completed: 2,
    failed: 0,
    cancelled: 0,
  },
  thresholds: {
    bounce: { warning: 0.02, critical: 0.05 },
    complaint: { warning: 0.001, critical: 0.005 },
  },
  recentCampaigns: [],
}

const reload = vi.fn()

beforeEach(() => {
  vi.mocked(useStatsOverview).mockReturnValue({
    data: overview,
    error: null,
    loading: false,
    reload,
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe("OverviewPage", () => {
  it("shows the last update time and auto-refresh cadence", () => {
    render(<OverviewPage onCreate={vi.fn()} />)

    expect(
      screen.getByText(/Updated .*auto-refreshes every minute/),
    ).toBeInTheDocument()
  })

  it("reloads the dashboard after a minute", () => {
    vi.useFakeTimers()
    render(<OverviewPage onCreate={vi.fn()} />)

    act(() => vi.advanceTimersByTime(60_000))

    expect(reload).toHaveBeenCalledTimes(1)
  })
})
