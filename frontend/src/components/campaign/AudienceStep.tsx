import { AddSegmentButton } from "@/components/ui/AddSegmentButton"
import { Icon } from "@/components/ui/Icon"
import {
  type ApiSegment,
  type CreateSegmentBody,
  type SegmentPreview,
} from "@/lib/api"
import { formatDateTime } from "@/utils/format"
import { formatRulesSummary } from "@/utils/segmentRules"

export function AudienceStep({
  segments,
  selected,
  preview,
  onSelect,
  onCreateSegment,
}: {
  segments: ApiSegment[]
  selected: string
  preview: SegmentPreview | null
  onSelect: (id: string) => void
  onCreateSegment: (body: CreateSegmentBody) => Promise<ApiSegment>
}) {
  const currentPreview = preview?.segmentId === selected ? preview : null

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <section>
        <h2 className="text-xl font-semibold text-[#282631]">
          Who should receive this?
        </h2>
        <p className="mt-1 text-sm text-[#625E6B]">
          Select an audience segment to preview its live recipient and
          suppression estimate.
        </p>

        <div className="mt-6 mb-3 flex justify-end">
          <AddSegmentButton
            onCreate={onCreateSegment}
            onCreated={(segment) => onSelect(segment.segmentId)}
          />
        </div>

        <div className="space-y-3">
          {segments.map((segment) => (
            <button
              aria-pressed={selected === segment.segmentId}
              className={`flex w-full items-start gap-4 rounded-xl border bg-white p-4 text-left transition ${
                selected === segment.segmentId
                  ? "border-[#EF4444] ring-2 ring-[#EF4444]/10"
                  : "border-[#E3E1E7] hover:bg-[#FAF9FB]"
              }`}
              key={segment.segmentId}
              onClick={() => onSelect(segment.segmentId)}
              type="button"
            >
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#FEE2E2] text-[#B91C1C]">
                <Icon name="users" size={17} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-[#373440]">
                  {segment.name}
                </span>
                <span className="mt-0.5 block text-xs text-[#625E6B]">
                  {segment.description || "No description"}
                </span>
                <span className="mt-1.5 inline-block rounded-full bg-[#F0EFF2] px-2.5 py-0.5 font-mono text-[10px] text-[#625E6B]">
                  {formatRulesSummary(segment.rules)}
                </span>
              </span>
            </button>
          ))}
          {segments.length === 0 && (
            <p className="text-sm text-[#625E6B]">No segments are available.</p>
          )}
        </div>
      </section>

      <aside className="h-fit rounded-2xl border border-[#E3E1E7] bg-white p-5">
        <p className="text-[13px] font-semibold text-[#403D48]">
          Audience preview
        </p>
        {currentPreview ? (
          <div className="mt-4 space-y-3">
            <p className="text-xs font-medium text-[#625E6B]">
              {currentPreview.segmentName}
            </p>
            <div>
              <p className="text-[28px] font-semibold text-[#282631]">
                {currentPreview.netAudience.toLocaleString()}
              </p>
              <p className="text-xs text-[#625E6B]">
                Net reachable recipients
              </p>
            </div>
            <dl className="space-y-1.5 border-t border-[#ECEAEF] pt-3 text-xs">
              <div className="flex justify-between">
                <dt className="text-[#625E6B]">Total segment members</dt>
                <dd className="font-semibold text-[#302D37]">
                  {currentPreview.estimatedRecipients.toLocaleString()}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#625E6B]">Suppressed excluded</dt>
                <dd className="font-semibold text-[#B91C1C]">
                  {currentPreview.suppressedExcluded.toLocaleString()}
                </dd>
              </div>
            </dl>
            <p className="text-[11px] text-[#625E6B]">
              Calculated {formatDateTime(currentPreview.calculatedAt)}
            </p>
          </div>
        ) : (
          <p className="mt-4 text-sm text-[#625E6B]">
            {selected
              ? "Loading audience preview…"
              : "Select a segment to preview its live audience."}
          </p>
        )}
      </aside>
    </div>
  )
}
