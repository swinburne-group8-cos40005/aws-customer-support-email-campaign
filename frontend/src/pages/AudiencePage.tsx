import { useState } from "react"
import { CustomerPreferencesPanel } from "@/components/audience/CustomerPreferencesPanel"
import { AddSegmentButton } from "@/components/ui/AddSegmentButton"
import { Button } from "@/components/ui/Button"
import { Icon } from "@/components/ui/Icon"
import { PageIntro } from "@/components/ui/PageIntro"
import {
  campaignApi,
  type ApiSegment,
  type CreateSegmentBody,
  type SegmentPreview,
} from "@/lib/api"
import { formatDateTime } from "@/utils/format"
import { formatRulesSummary } from "@/utils/segmentRules"

export function AudiencePage({
  segments,
  loading,
  onReload,
  onCreateSegment,
}: {
  segments: ApiSegment[]
  loading?: boolean
  onReload: () => Promise<void>
  onCreateSegment: (body: CreateSegmentBody) => Promise<ApiSegment>
}) {
  const [search, setSearch] = useState("")
  const [previews, setPreviews] = useState<Record<string, SegmentPreview>>({})
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null)
  const [previewError, setPreviewError] = useState("")

  const visible = segments.filter((segment) =>
    `${segment.name} ${segment.description ?? ""}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  )

  async function runPreview(segmentId: string) {
    setPreviewLoadingId(segmentId)
    setPreviewError("")
    try {
      const result = await campaignApi.previewSegment(segmentId)
      setPreviews((current) => ({ ...current, [segmentId]: result }))
    } catch (cause) {
      setPreviewError(
        cause instanceof Error
          ? cause.message
          : "Could not preview this segment.",
      )
    } finally {
      setPreviewLoadingId(null)
    }
  }

  return (
    <main className="mx-auto max-w-[1060px] px-5 py-8 sm:px-8 sm:py-10">
      <PageIntro
        action={
          <Button onClick={() => void onReload()} variant="secondary">
            <Icon name="refresh" size={15} /> Refresh
          </Button>
        }
        description="Manage audience segments, preview reachable recipient counts, and inspect customer opt-in preferences."
        eyebrow="Contacts"
        title="Audience"
      />

      <section className="mt-8 overflow-hidden rounded-2xl border border-[#E3E1E7] bg-white">
        <div className="border-b border-[#ECEAEF] p-5 sm:flex sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-semibold text-[#302D37]">Segments</h2>
            <p className="mt-1 text-xs text-[#625E6B]">
              {segments.length} audience{" "}
              {segments.length === 1 ? "segment" : "segments"}
            </p>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3 sm:mt-0">
            <AddSegmentButton onCreate={onCreateSegment} />
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#625E6B]">
                <Icon name="search" size={15} />
              </span>
              <input
                aria-label="Search segments"
                className="h-9 w-full rounded-[9px] border border-[#E1DFE5] bg-white pl-9 pr-3 text-xs outline-none focus:border-[#EF4444] sm:w-[220px]"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search segments"
                value={search}
              />
            </div>
          </div>
        </div>

        {previewError && (
          <p
            className="border-b border-[#ECEAEF] bg-[#FEE2E2] px-5 py-3 text-xs font-medium text-[#B91C1C]"
            role="alert"
          >
            {previewError}
          </p>
        )}

        {loading && segments.length === 0 ? (
          <p className="p-5 text-sm text-[#625E6B]">Loading segments…</p>
        ) : visible.length > 0 ? (
          <div className="divide-y divide-[#ECEAEF]">
            {visible.map((segment) => {
              const preview = previews[segment.segmentId]
              const isPreviewing = previewLoadingId === segment.segmentId

              return (
                <div className="p-5" key={segment.segmentId}>
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex min-w-0 items-start gap-4">
                      <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-[#FEE2E2] text-[#B91C1C]">
                        <Icon name="users" size={18} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#373440]">
                          {segment.name}
                        </p>
                        <p className="mt-0.5 text-xs text-[#625E6B]">
                          {segment.description || "No description"}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <span className="rounded-full bg-[#F0EFF2] px-2.5 py-0.5 font-mono text-[10px] text-[#625E6B]">
                            {formatRulesSummary(segment.rules)}
                          </span>
                          {segment.createdAt && (
                            <span className="text-[11px] text-[#625E6B]">
                              Created {formatDateTime(segment.createdAt)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <Button
                      disabled={isPreviewing}
                      onClick={() => void runPreview(segment.segmentId)}
                      variant="secondary"
                    >
                      <Icon name="eye" size={14} />{" "}
                      {isPreviewing ? "Calculating…" : "Preview audience"}
                    </Button>
                  </div>

                  {preview && (
                    <div className="mt-4 grid gap-3 rounded-xl border border-[#ECEAEF] bg-[#FAF9FB] p-3.5 text-xs sm:grid-cols-4">
                      <div>
                        <p className="text-[11px] text-[#625E6B]">Total members</p>
                        <p className="mt-0.5 font-semibold text-[#302D37]">
                          {preview.estimatedRecipients.toLocaleString()}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#625E6B]">Suppressed</p>
                        <p className="mt-0.5 font-semibold text-[#B91C1C]">
                          {preview.suppressedExcluded.toLocaleString()}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#625E6B]">Net reachable</p>
                        <p className="mt-0.5 font-semibold text-[#247A4D]">
                          {preview.netAudience.toLocaleString()}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#625E6B]">Calculated</p>
                        <p className="mt-0.5 text-[#302D37]">
                          {formatDateTime(preview.calculatedAt)}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        ) : (
          <p className="p-5 text-sm text-[#625E6B]">
            {segments.length === 0
              ? "No segments are available."
              : "No segments match your search."}
          </p>
        )}
      </section>

      <CustomerPreferencesPanel />
    </main>
  )
}
