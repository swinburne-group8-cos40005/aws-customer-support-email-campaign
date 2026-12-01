import { useState } from "react"
import { type ApiSegment, type ApiTemplate } from "@/lib/api"
import { type SendMode } from "@/types"
import {
  getLocalTimezoneLabel,
  localDateTimeToUtcIso,
  validateScheduleLeadTime,
} from "@/utils/dates"
import {
  renderTemplateString,
  stripHtmlToText,
} from "@/utils/templatePreview"

export function ReviewStep({
  campaignName,
  template,
  segment,
  recipients,
  sendMode,
  setSendMode,
  scheduleDate,
  setScheduleDate,
  scheduleTime,
  setScheduleTime,
  confirmSendNow,
  setConfirmSendNow,
}: {
  campaignName: string
  template: ApiTemplate | undefined
  segment: ApiSegment | undefined
  recipients: number
  sendMode: SendMode
  setSendMode: (mode: SendMode) => void
  scheduleDate: string
  setScheduleDate: (date: string) => void
  scheduleTime: string
  setScheduleTime: (time: string) => void
  confirmSendNow: boolean
  setConfirmSendNow: (checked: boolean) => void
}) {
  const [previewRaw, setPreviewRaw] = useState(false)

  const rawBody =
    template?.bodyText?.trim() || stripHtmlToText(template?.bodyHtml ?? "")

  const subjectDisplay = template
    ? previewRaw
      ? template.subjectTemplate
      : renderTemplateString(template.subjectTemplate)
    : "No subject"

  const bodyDisplay = rawBody
    ? previewRaw
      ? rawBody
      : renderTemplateString(rawBody)
    : "No body content"

  let scheduleUtcPreview = ""
  let scheduleError = ""
  if (sendMode === "later") {
    try {
      scheduleUtcPreview = localDateTimeToUtcIso(scheduleDate, scheduleTime)
      scheduleError = validateScheduleLeadTime(scheduleUtcPreview) ?? ""
    } catch (err) {
      scheduleError =
        err instanceof Error ? err.message : "Choose both date and time."
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
      <section className="rounded-2xl border border-[#E3E1E7] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-[0.08em] text-[#625E6B]">
            Campaign summary
          </p>
          <button
            className="text-xs font-semibold text-[#B91C1C] hover:underline"
            onClick={() => setPreviewRaw((v) => !v)}
            type="button"
          >
            {previewRaw ? "Show sample values" : "Show raw variables"}
          </button>
        </div>

        <h2 className="mt-2 text-xl font-semibold text-[#2C2934]">
          {campaignName}
        </h2>

        <dl className="mt-4 grid gap-3 border-y border-[#ECEAEF] py-4 text-xs sm:grid-cols-3">
          <div>
            <dt className="text-[#625E6B]">Template</dt>
            <dd className="mt-1 font-semibold text-[#302D37]">
              {template?.name ?? "None selected"}
            </dd>
          </div>
          <div>
            <dt className="text-[#625E6B]">Audience segment</dt>
            <dd className="mt-1 font-semibold text-[#302D37]">
              {segment?.name ?? "None selected"}
            </dd>
          </div>
          <div>
            <dt className="text-[#625E6B]">Estimated recipients</dt>
            <dd className="mt-1 font-semibold text-[#302D37]">
              {recipients.toLocaleString()} net
            </dd>
          </div>
        </dl>

        <div className="mt-4 space-y-2 text-xs">
          <p className="font-semibold text-[#403D48]">Subject</p>
          <p className="rounded-lg bg-[#FAF9FB] px-3 py-2 font-medium text-[#302D37]">
            {subjectDisplay}
          </p>
          <p className="pt-2 font-semibold text-[#403D48]">Email preview</p>
          <p className="whitespace-pre-wrap break-words rounded-lg bg-[#FAF9FB] px-3 py-3 leading-5 text-[#625E6B]">
            {bodyDisplay}
          </p>
        </div>
      </section>

      <aside className="h-fit rounded-2xl border border-[#E3E1E7] bg-white p-5">
        <p className="text-[13px] font-semibold text-[#3D3945]">Send options</p>

        <label className="mt-4 flex cursor-pointer items-center gap-3 text-sm text-[#302D37]">
          <input
            checked={sendMode === "now"}
            name="schedule"
            onChange={() => setSendMode("now")}
            type="radio"
          />
          Send immediately
        </label>

        {sendMode === "now" && (
          <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#F3A5A5] bg-[#FEF2F2] p-3 text-xs text-[#B91C1C]">
            <input
              checked={confirmSendNow}
              className="mt-0.5 shrink-0"
              onChange={(event) => setConfirmSendNow(event.target.checked)}
              type="checkbox"
            />
            <span>
              I confirm dispatching this campaign immediately to{" "}
              <strong>{recipients.toLocaleString()}</strong> recipients.
            </span>
          </label>
        )}

        <label className="mt-4 flex cursor-pointer items-center gap-3 text-sm text-[#302D37]">
          <input
            checked={sendMode === "later"}
            name="schedule"
            onChange={() => setSendMode("later")}
            type="radio"
          />
          Schedule for later
        </label>

        {sendMode === "later" && (
          <div className="mt-4 space-y-3 rounded-xl border border-[#ECEAEF] bg-[#FAF9FB] p-3.5">
            <p className="text-[11px] font-medium text-[#625E6B]">
              Local timezone: {getLocalTimezoneLabel()}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-[#625E6B]">
                Date
                <input
                  className="field mt-1"
                  onChange={(event) => setScheduleDate(event.target.value)}
                  required
                  type="date"
                  value={scheduleDate}
                />
              </label>
              <label className="text-xs text-[#625E6B]">
                Time
                <input
                  className="field mt-1"
                  onChange={(event) => setScheduleTime(event.target.value)}
                  required
                  type="time"
                  value={scheduleTime}
                />
              </label>
            </div>
            {scheduleError ? (
              <p className="text-xs font-medium text-[#B91C1C]">
                {scheduleError}
              </p>
            ) : (
              <p className="text-[11px] text-[#625E6B]">
                Dispatches at{" "}
                <span className="font-mono">{scheduleUtcPreview}</span>
              </p>
            )}
          </div>
        )}
      </aside>
    </div>
  )
}
