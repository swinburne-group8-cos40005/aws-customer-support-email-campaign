import { useCallback, useMemo, useState } from "react"
import { ErrorState } from "@/components/stats/ErrorState"
import { Button } from "@/components/ui/Button"
import { Icon } from "@/components/ui/Icon"
import { useApiResource } from "@/hooks/useApiResource"
import { campaignApi, type EmailSendStatus } from "@/lib/api"
import { formatDateTime } from "@/utils/format"

const LOG_STATUS_OPTIONS: Array<"all" | EmailSendStatus> = [
  "all",
  "delivered",
  "sent",
  "queued",
  "pending",
  "bounced",
  "complained",
  "failed",
]

const logStatusStyles: Record<EmailSendStatus, string> = {
  pending: "bg-[#F0EFF2] text-[#625E6B]",
  queued: "bg-[#E0ECFF] text-[#1D4ED8]",
  sent: "bg-[#FEF3C7] text-[#B45309]",
  delivered: "bg-[#DEF5E7] text-[#247A4D]",
  bounced: "bg-[#FEE2E2] text-[#B91C1C]",
  complained: "bg-[#FEE2E2] text-[#B91C1C]",
  failed: "bg-[#FEE2E2] text-[#B91C1C]",
}

/** Per-campaign recipient dispatch logs viewer (`GET /v1/campaigns/{id}/logs`). */
export function CampaignDeliveryLogs({ campaignId }: { campaignId: string }) {
  const [statusFilter, setStatusFilter] = useState<"all" | EmailSendStatus>("all")
  const [search, setSearch] = useState("")

  const loadLogs = useCallback(
    (signal: AbortSignal) => campaignApi.getCampaignLogs(campaignId, signal),
    [campaignId],
  )
  const { data, error, loading, reload } = useApiResource(loadLogs, Boolean(campaignId))

  const logs = data?.logs ?? []
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return logs.filter((entry) => {
      if (statusFilter !== "all" && entry.sendStatus !== statusFilter) return false
      if (query && !entry.recipientEmail.toLowerCase().includes(query)) return false
      return true
    })
  }, [logs, statusFilter, search])

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold text-[#302D37]">
            Recipient delivery logs ({logs.length})
          </p>
          <p className="mt-0.5 text-[11px] text-[#625E6B]">
            Newest dispatch attempts and SES delivery states first.
          </p>
        </div>
        <Button onClick={reload} variant="secondary">
          <Icon name="refresh" size={14} /> Refresh logs
        </Button>
      </div>

      {logs.length > 0 && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {LOG_STATUS_OPTIONS.map((status) => (
              <button
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize transition ${
                  statusFilter === status
                    ? "bg-[#DC2626] text-white"
                    : "bg-[#F0EFF2] text-[#625E6B] hover:bg-[#E6E4EB]"
                }`}
                key={status}
                onClick={() => setStatusFilter(status)}
                type="button"
              >
                {status}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-[230px]">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#625E6B]">
              <Icon name="search" size={14} />
            </span>
            <input
              aria-label="Filter recipients by email"
              className="h-9 w-full rounded-[9px] border border-[#E1DFE5] bg-white pl-8 pr-3 text-xs outline-none focus:border-[#EF4444]"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Filter recipient email"
              value={search}
            />
          </div>
        </div>
      )}

      {loading && !data && (
        <p className="py-8 text-center text-xs text-[#625E6B]">
          Loading delivery logs…
        </p>
      )}

      {error && (
        <ErrorState
          compact
          error={error}
          onRetry={reload}
          title="Could not load delivery logs"
        />
      )}

      {data && logs.length === 0 && (
        <p className="rounded-xl border border-dashed border-[#E3E1E7] px-5 py-8 text-center text-xs text-[#625E6B]">
          No delivery logs yet — recipient records appear once dispatch begins.
        </p>
      )}

      {data && logs.length > 0 && filtered.length === 0 && (
        <p className="rounded-xl border border-dashed border-[#E3E1E7] px-5 py-6 text-center text-xs text-[#625E6B]">
          No delivery logs match the current filter.
        </p>
      )}

      {filtered.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-[#ECEAEF]">
          <table className="w-full min-w-[600px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#ECEAEF] bg-[#FAF9FB] text-[10px] font-bold uppercase tracking-[0.08em] text-[#625E6B]">
                <th className="px-4 py-2.5">Recipient</th>
                <th className="px-4 py-2.5">Status</th>
                <th className="px-4 py-2.5">SES Message ID</th>
                <th className="px-4 py-2.5">Attempts</th>
                <th className="px-4 py-2.5">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEAEF]">
              {filtered.map((entry) => (
                <tr key={entry.emailLogId}>
                  <td className="px-4 py-3 font-medium text-[#373440]">
                    {entry.recipientEmail}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold capitalize ${logStatusStyles[entry.sendStatus]}`}
                    >
                      {entry.sendStatus}
                    </span>
                  </td>
                  <td
                    className="max-w-[180px] truncate px-4 py-3 font-mono text-[11px] text-[#625E6B]"
                    title={entry.sesMessageId ?? "Not yet assigned"}
                  >
                    {entry.sesMessageId ?? "—"}
                  </td>
                  <td className="px-4 py-3 text-[#625E6B]">
                    {entry.attemptCount}
                  </td>
                  <td className="px-4 py-3 text-[#625E6B]">
                    {formatDateTime(entry.updatedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
