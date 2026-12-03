import { useCallback, useEffect, useState } from "react"
import { CampaignDeliveryLogs } from "@/components/campaign/CampaignDeliveryLogs"
import { CampaignStatsContent } from "@/components/stats/CampaignStatsPanel"
import { ErrorState } from "@/components/stats/ErrorState"
import { StatusPill } from "@/components/stats/StatusPill"
import { Button } from "@/components/ui/Button"
import { CopyButton } from "@/components/ui/CopyButton"
import { Icon } from "@/components/ui/Icon"
import { useToast } from "@/components/ui/Toast"
import { useApiResource } from "@/hooks/useApiResource"
import { campaignApi, type Campaign } from "@/lib/api"
import {
  getDefaultScheduleDateTime,
  getLocalTimezoneLabel,
  localDateTimeToUtcIso,
  validateScheduleLeadTime,
} from "@/utils/dates"
import { formatDateTime } from "@/utils/format"

type DetailTab = "overview" | "stats" | "logs"

/**
 * Campaign detail drawer/panel wiring `GET /v1/campaigns/{id}`, lifecycle
 * actions (`schedule`, `send`, `cancel`, `delete`), stats, and delivery logs.
 */
export function CampaignDetailPanel({
  campaignId,
  onClose,
  onEditDraft,
  onMutated,
  onDeleted,
}: {
  campaignId: string
  onClose: () => void
  onEditDraft: (campaign: Campaign) => void
  onMutated: () => void
  onDeleted: () => void
}) {
  const { notify } = useToast()
  const [tab, setTab] = useState<DetailTab>("overview")
  const [actionBusy, setActionBusy] = useState(false)
  const [actionError, setActionError] = useState("")
  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [scheduleDate, setScheduleDate] = useState(
    () => getDefaultScheduleDateTime(30).date,
  )
  const [scheduleTime, setScheduleTime] = useState(
    () => getDefaultScheduleDateTime(30).time,
  )
  const [confirmSend, setConfirmSend] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    setActionError("")
    setScheduleOpen(false)
    setConfirmSend(false)
    setConfirmCancel(false)
    setConfirmDelete(false)
  }, [campaignId])

  const loadDetail = useCallback(
    (signal: AbortSignal) => campaignApi.getCampaign(campaignId, signal),
    [campaignId],
  )
  const { data: detail, error, loading, reload } = useApiResource(
    loadDetail,
    Boolean(campaignId),
  )

  const canCancelSchedule =
    detail?.status === "scheduled" &&
    Boolean(detail.scheduledAt) &&
    Date.parse(detail.scheduledAt ?? "") > Date.now()

  let schedulePreviewIso = ""
  let scheduleValidationError = ""
  if (scheduleOpen) {
    try {
      schedulePreviewIso = localDateTimeToUtcIso(scheduleDate, scheduleTime)
      scheduleValidationError = validateScheduleLeadTime(schedulePreviewIso) ?? ""
    } catch (err) {
      scheduleValidationError =
        err instanceof Error ? err.message : "Choose a valid date and time."
    }
  }

  async function runLifecycleAction(
    fn: () => Promise<void>,
    successTitle: string,
  ) {
    setActionBusy(true)
    setActionError("")
    try {
      await fn()
      notify({ title: successTitle })
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not complete this action.",
      )
    } finally {
      setActionBusy(false)
    }
  }

  return (
    <section
      aria-label="Campaign detail"
      className="mt-6 rounded-2xl border border-[#E3E1E7] bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEAEF] px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="truncate text-sm font-semibold text-[#302D37]">
              {detail?.name ?? "Campaign details"}
            </h2>
            {detail && <StatusPill status={detail.status} />}
          </div>
          <div className="mt-1 flex items-center gap-1">
            <p className="min-w-0 truncate text-[11px] font-mono text-[#625E6B]">
              ID: {campaignId}
            </p>
            <CopyButton label="Campaign ID" size={12} value={campaignId} />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-[#F0EFF2] p-0.5 text-xs font-semibold">
            {(
              [
                ["overview", "Overview & Actions"],
                ["stats", "Statistics"],
                ["logs", "Delivery Logs"],
              ] as const
            ).map(([key, label]) => (
              <button
                className={`rounded-md px-3 py-1 transition ${
                  tab === key
                    ? "bg-white text-[#302D37] shadow-sm"
                    : "text-[#625E6B] hover:text-[#302D37]"
                }`}
                key={key}
                onClick={() => setTab(key)}
                type="button"
              >
                {label}
              </button>
            ))}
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

      {tab === "overview" && (
        <div className="p-5 sm:p-6">
          {loading && !detail && (
            <p className="py-6 text-center text-xs text-[#625E6B]">
              Loading campaign details…
            </p>
          )}
          {error && (
            <ErrorState
              compact
              error={error}
              onRetry={reload}
              title="Could not load campaign details"
            />
          )}
          {detail && (
            <div className="space-y-5">
              {actionError && (
                <p
                  className="rounded-xl bg-[#FEE2E2] px-4 py-3 text-xs font-medium text-[#B91C1C]"
                  role="alert"
                >
                  {actionError}
                </p>
              )}

              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-xl border border-[#ECEAEF] p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#625E6B]">
                    Template
                  </p>
                  <p className="mt-1.5 text-sm font-semibold text-[#302D37]">
                    {detail.template.name}
                  </p>
                  <p className="mt-1 text-xs text-[#625E6B]">
                    {detail.template.subjectTemplate}
                  </p>
                </div>

                <div className="rounded-xl border border-[#ECEAEF] p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#625E6B]">
                    Audience segment
                  </p>
                  <p className="mt-1.5 text-sm font-semibold text-[#302D37]">
                    {detail.segment.name}
                  </p>
                  <p className="mt-1 truncate font-mono text-[11px] text-[#625E6B]">
                    {detail.segment.segmentId}
                  </p>
                </div>

                <div className="rounded-xl border border-[#ECEAEF] p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#625E6B]">
                    Dispatch & Timing
                  </p>
                  <p className="mt-1.5 text-xs font-semibold capitalize text-[#302D37]">
                    Mode: {detail.dispatchMode ?? "scheduled"}
                  </p>
                  <p className="mt-1 text-xs text-[#625E6B]">
                    Scheduled:{" "}
                    {detail.scheduledAt
                      ? formatDateTime(detail.scheduledAt)
                      : "Not scheduled"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#625E6B]">
                    Updated {formatDateTime(detail.updatedAt ?? null)}
                  </p>
                </div>
              </div>

              {detail.status === "draft" && (
                <div className="space-y-4 rounded-xl border border-[#ECEAEF] bg-[#FAF9FB] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[#302D37]">
                        Draft actions
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#625E6B]">
                        Edit in the wizard, schedule a future dispatch, send
                        immediately, or delete this draft.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        disabled={actionBusy}
                        onClick={() => onEditDraft(detail)}
                        variant="secondary"
                      >
                        <Icon name="edit" size={14} /> Edit in wizard
                      </Button>
                      <Button
                        disabled={actionBusy}
                        onClick={() => {
                          setScheduleOpen((open) => !open)
                          setConfirmSend(false)
                          setConfirmDelete(false)
                        }}
                        variant="secondary"
                      >
                        <Icon name="clock" size={14} /> Schedule
                      </Button>
                      <Button
                        disabled={actionBusy}
                        onClick={() => {
                          setConfirmSend(true)
                          setScheduleOpen(false)
                          setConfirmDelete(false)
                        }}
                      >
                        <Icon name="paper-plane" size={14} /> Send now
                      </Button>
                      <Button
                        disabled={actionBusy}
                        onClick={() => {
                          setConfirmDelete(true)
                          setScheduleOpen(false)
                          setConfirmSend(false)
                        }}
                        variant="ghost"
                      >
                        <Icon name="trash" size={14} /> Delete
                      </Button>
                    </div>
                  </div>

                  {scheduleOpen && (
                    <div className="rounded-xl border border-[#E3E1E7] bg-white p-4">
                      <p className="text-xs font-semibold text-[#302D37]">
                        Schedule dispatch ({getLocalTimezoneLabel()})
                      </p>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2">
                        <label className="text-xs text-[#625E6B]">
                          Date
                          <input
                            className="field mt-1"
                            onChange={(event) =>
                              setScheduleDate(event.target.value)
                            }
                            type="date"
                            value={scheduleDate}
                          />
                        </label>
                        <label className="text-xs text-[#625E6B]">
                          Time
                          <input
                            className="field mt-1"
                            onChange={(event) =>
                              setScheduleTime(event.target.value)
                            }
                            type="time"
                            value={scheduleTime}
                          />
                        </label>
                      </div>
                      {scheduleValidationError ? (
                        <p className="mt-2 text-xs text-[#B91C1C]">
                          {scheduleValidationError}
                        </p>
                      ) : (
                        <p className="mt-2 text-[11px] text-[#625E6B]">
                          UTC timestamp sent to API:{" "}
                          <span className="font-mono">{schedulePreviewIso}</span>
                        </p>
                      )}
                      <div className="mt-3 flex justify-end gap-2">
                        <Button
                          disabled={actionBusy}
                          onClick={() => setScheduleOpen(false)}
                          variant="ghost"
                        >
                          Cancel
                        </Button>
                        <Button
                          disabled={
                            actionBusy || Boolean(scheduleValidationError)
                          }
                          onClick={() =>
                            void runLifecycleAction(async () => {
                              await campaignApi.schedule(
                                detail.campaignId,
                                schedulePreviewIso,
                              )
                              setScheduleOpen(false)
                              reload()
                              onMutated()
                            }, "Campaign scheduled")
                          }
                        >
                          {actionBusy ? "Scheduling…" : "Confirm schedule"}
                        </Button>
                      </div>
                    </div>
                  )}

                  {confirmSend && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F3A5A5] bg-[#FEF2F2] p-4">
                      <p className="text-xs text-[#B91C1C]">
                        Immediate send immediately queues this campaign to{" "}
                        <strong>{detail.segment.name}</strong> and locks editing.
                      </p>
                      <div className="flex gap-2">
                        <Button
                          disabled={actionBusy}
                          onClick={() => setConfirmSend(false)}
                          variant="secondary"
                        >
                          Keep as draft
                        </Button>
                        <Button
                          disabled={actionBusy}
                          onClick={() =>
                            void runLifecycleAction(async () => {
                              await campaignApi.sendNow(detail.campaignId)
                              setConfirmSend(false)
                              reload()
                              onMutated()
                            }, "Campaign queued for sending")
                          }
                        >
                          {actionBusy ? "Dispatching…" : "Confirm send now"}
                        </Button>
                      </div>
                    </div>
                  )}

                  {confirmDelete && (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F3A5A5] bg-[#FEF2F2] p-4">
                      <p className="text-xs text-[#B91C1C]">
                        Permanently delete draft{" "}
                        <strong>{detail.name}</strong>? This action is audited
                        and cannot be undone.
                      </p>
                      <div className="flex gap-2">
                        <Button
                          disabled={actionBusy}
                          onClick={() => setConfirmDelete(false)}
                          variant="secondary"
                        >
                          Keep draft
                        </Button>
                        <Button
                          disabled={actionBusy}
                          onClick={() =>
                            void runLifecycleAction(async () => {
                              await campaignApi.deleteCampaign(
                                detail.campaignId,
                              )
                              onDeleted()
                            }, "Draft deleted")
                          }
                        >
                          {actionBusy ? "Deleting…" : "Confirm delete"}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {canCancelSchedule && (
                <div className="rounded-xl border border-[#ECEAEF] bg-[#FAF9FB] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[#302D37]">
                        Scheduled campaign
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#625E6B]">
                        You can cancel this schedule before{" "}
                        {formatDateTime(detail.scheduledAt)}.
                      </p>
                    </div>
                    {!confirmCancel ? (
                      <Button
                        disabled={actionBusy}
                        onClick={() => setConfirmCancel(true)}
                        variant="secondary"
                      >
                        Cancel schedule
                      </Button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <Button
                          disabled={actionBusy}
                          onClick={() => setConfirmCancel(false)}
                          variant="ghost"
                        >
                          Keep schedule
                        </Button>
                        <Button
                          disabled={actionBusy}
                          onClick={() =>
                            void runLifecycleAction(async () => {
                              await campaignApi.cancel(detail.campaignId)
                              setConfirmCancel(false)
                              reload()
                              onMutated()
                            }, "Schedule cancelled")
                          }
                        >
                          {actionBusy ? "Cancelling…" : "Confirm cancel"}
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === "stats" && <CampaignStatsContent campaignId={campaignId} />}

      {tab === "logs" && (
        <div className="p-5 sm:p-6">
          <CampaignDeliveryLogs campaignId={campaignId} />
        </div>
      )}
    </section>
  )
}
