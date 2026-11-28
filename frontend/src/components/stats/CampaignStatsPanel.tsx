import { useState } from "react"
import { type CampaignStats } from "@/api/stats"
import { CampaignDeliveryLogs } from "@/components/campaign/CampaignDeliveryLogs"
import { ErrorState } from "@/components/stats/ErrorState"
import { RateIndicator } from "@/components/stats/RateIndicator"
import { SendBreakdownBar } from "@/components/stats/SendBreakdownBar"
import { StatusPill } from "@/components/stats/StatusPill"
import { Icon } from "@/components/ui/Icon"
import { useCampaignStats } from "@/hooks/useStats"
import { formatDateTime, formatNumber, formatRate } from "@/utils/format"

type DetailTab = "stats" | "logs"

/** Reusable statistics + status history body for both Overview and Campaigns drill-downs. */
export function CampaignStatsContent({ campaignId }: { campaignId: string }) {
  const { data, error, loading, reload } = useCampaignStats(campaignId)

  if (loading && !data) {
    return (
      <p className="px-6 py-8 text-center text-xs text-[#625E6B]">
        Loading campaign statistics…
      </p>
    )
  }
  if (error) {
    return <ErrorState error={error} onRetry={reload} compact />
  }
  if (!data) {
    return null
  }
  return <PanelBody stats={data} />
}

/** Drill-down for one campaign: counters, rates vs thresholds, status history, and delivery logs. */
export function CampaignStatsPanel({
  campaignId,
  onClose,
}: {
  campaignId: string
  onClose: () => void
}) {
  const [tab, setTab] = useState<DetailTab>("stats")
  const { data } = useCampaignStats(campaignId)

  return (
    <section
      aria-label="Campaign details"
      className="mt-6 rounded-2xl border border-[#E3E1E7] bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEAEF] px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-[#302D37]">
            {data?.name ?? "Campaign details"}
          </h2>
          <p className="mt-1 text-xs text-[#625E6B]">
            Delivery results, status history, and per-recipient logs
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg bg-[#F0EFF2] p-0.5 text-xs font-semibold">
            <button
              className={`rounded-md px-3 py-1 transition ${
                tab === "stats"
                  ? "bg-white text-[#302D37] shadow-sm"
                  : "text-[#625E6B] hover:text-[#302D37]"
              }`}
              onClick={() => setTab("stats")}
              type="button"
            >
              Statistics & History
            </button>
            <button
              className={`rounded-md px-3 py-1 transition ${
                tab === "logs"
                  ? "bg-white text-[#302D37] shadow-sm"
                  : "text-[#625E6B] hover:text-[#302D37]"
              }`}
              onClick={() => setTab("logs")}
              type="button"
            >
              Delivery Logs
            </button>
          </div>
          <button
            aria-label="Close campaign details"
            className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#625E6B] hover:bg-[#F0EFF2]"
            onClick={onClose}
            type="button"
          >
            Close
          </button>
        </div>
      </div>

      {tab === "stats" ? (
        <CampaignStatsContent campaignId={campaignId} />
      ) : (
        <div className="px-5 py-5 sm:px-6">
          <CampaignDeliveryLogs campaignId={campaignId} />
        </div>
      )}
    </section>
  )
}

function PanelBody({ stats }: { stats: CampaignStats }) {
  const { counts, rates, alerts, thresholds, statusHistory } = stats
  const countItems: Array<[string, number]> = [
    ["Sent", counts.sent],
    ["Delivered", counts.delivered],
    ["Bounced", counts.bounced],
    ["Complained", counts.complained],
    ["Failed", counts.failed],
    ["Pending", counts.pending],
  ]

  return (
    <div className="grid gap-6 px-5 py-5 sm:px-6 lg:grid-cols-[1.2fr_1fr]">
      <div>
        <dl className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          {countItems.map(([label, value]) => (
            <div key={label}>
              <dt className="text-[11px] text-[#625E6B]">{label}</dt>
              <dd className="mt-1 text-base font-semibold text-[#302D37]">
                {formatNumber(value)}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-5">
          <SendBreakdownBar counts={counts} showLegend />
        </div>
        <div className="mt-5 grid grid-cols-3 gap-3">
          <div>
            <p className="text-[11px] text-[#625E6B]">Delivery rate</p>
            <p className="mt-1 text-xs font-semibold text-[#302D37]">
              {formatRate(rates.delivery)}
            </p>
          </div>
          <div>
            <p className="mb-1 text-[11px] text-[#625E6B]">Bounce rate</p>
            <RateIndicator
              level={alerts.bounce}
              rate={rates.bounce}
              threshold={thresholds.bounce}
            />
          </div>
          <div>
            <p className="mb-1 text-[11px] text-[#625E6B]">Complaint rate</p>
            <RateIndicator
              level={alerts.complaint}
              rate={rates.complaint}
              threshold={thresholds.complaint}
            />
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-xs font-semibold text-[#302D37]">Status history</h3>
        <ol className="mt-3 space-y-3 border-l border-[#E3E1E7] pl-4">
          {statusHistory.map((entry, index) => (
            <li
              className="relative"
              key={`${entry.status}-${entry.changedAt}-${index}`}
            >
              <span className="absolute -left-[21px] top-1 flex size-3 items-center justify-center rounded-full border border-[#E3E1E7] bg-white text-[#625E6B]">
                <Icon name="clock" size={8} />
              </span>
              <div className="flex items-center gap-2">
                <StatusPill status={entry.status} />
                <span className="text-[11px] text-[#625E6B]">
                  {formatDateTime(entry.changedAt)}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#625E6B]">
                {entry.changedBy === null
                  ? "By the system"
                  : `By user ${entry.changedBy.slice(-8)}`}
              </p>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-[11px] leading-4 text-[#625E6B]">
          Only user actions and the latest system change are recorded, so earlier
          automatic steps are not listed.
        </p>
      </div>
    </div>
  )
}
