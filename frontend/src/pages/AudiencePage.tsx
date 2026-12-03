import { useState } from "react"
import { CustomerPreferencesPanel } from "@/components/audience/CustomerPreferencesPanel"
import { SegmentEditorModal } from "@/components/audience/SegmentEditorModal"
import { SegmentMembersModal } from "@/components/audience/SegmentMembersModal"
import { AddSegmentButton } from "@/components/ui/AddSegmentButton"
import { Button } from "@/components/ui/Button"
import { CopyButton } from "@/components/ui/CopyButton"
import { EmptyState } from "@/components/ui/EmptyState"
import { Icon } from "@/components/ui/Icon"
import { PageIntro } from "@/components/ui/PageIntro"
import { ListSkeleton } from "@/components/ui/Skeleton"
import { useToast } from "@/components/ui/Toast"
import {
  campaignApi,
  type ApiSegment,
  type CreateSegmentBody,
  type SegmentPreview,
  type UpdateSegmentBody,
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
  const { notify } = useToast()
  const [search, setSearch] = useState("")
  const [previews, setPreviews] = useState<Record<string, SegmentPreview>>({})
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null)
  const [previewError, setPreviewError] = useState("")
  const [actionError, setActionError] = useState("")
  const [editorTarget, setEditorTarget] = useState<ApiSegment | null>(null)
  const [membersTarget, setMembersTarget] = useState<ApiSegment | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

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

  async function updateSegment(id: string, body: UpdateSegmentBody) {
    const updated = await campaignApi.updateSegment(id, body)
    notify({ title: "Segment updated", description: updated.name })
    setPreviews((current) => {
      const next = { ...current }
      delete next[id]
      return next
    })
    await onReload()
  }

  async function createSegment(body: CreateSegmentBody): Promise<ApiSegment> {
    const created = await onCreateSegment(body)
    notify({ title: "Segment created", description: created.name })
    return created
  }

  async function deleteSegment(id: string) {
    const target = segments.find((segment) => segment.segmentId === id)
    setDeletingId(id)
    setActionError("")
    try {
      await campaignApi.deleteSegment(id)
      notify({
        title: "Segment deleted",
        description: target?.name ?? "The segment was removed.",
      })
      setConfirmDeleteId(null)
      setPreviews((current) => {
        const next = { ...current }
        delete next[id]
        return next
      })
      await onReload()
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : "Could not delete this segment.",
      )
      setConfirmDeleteId(null)
    } finally {
      setDeletingId(null)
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
            <AddSegmentButton onCreate={createSegment} />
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

        {actionError && (
          <p
            className="border-b border-[#FECACA] bg-[#FEF2F2] px-5 py-3 text-xs font-medium text-[#B91C1C]"
            role="alert"
          >
            {actionError}
          </p>
        )}

        {loading && segments.length === 0 ? (
          <div>
            <p className="sr-only">Loading segments…</p>
            <ListSkeleton rows={4} />
          </div>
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
                        <div className="flex items-center gap-1">
                          <p className="min-w-0 truncate text-sm font-semibold text-[#373440]">
                            {segment.name}
                          </p>
                          <CopyButton
                            label="Segment ID"
                            size={12}
                            value={segment.segmentId}
                          />
                        </div>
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

                    <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                      <Button
                        onClick={() => setMembersTarget(segment)}
                        variant="secondary"
                      >
                        <Icon name="users" size={14} /> Manage members
                      </Button>
                      <Button
                        disabled={isPreviewing}
                        onClick={() => void runPreview(segment.segmentId)}
                        variant="secondary"
                      >
                        <Icon name="eye" size={14} />{" "}
                        {isPreviewing ? "Calculating…" : "Preview audience"}
                      </Button>
                      <button
                        aria-label={`Edit ${segment.name}`}
                        className="flex size-9 items-center justify-center rounded-lg border border-[#E1DFE5] text-[#625E6B] hover:bg-[#F0EFF2]"
                        onClick={() => setEditorTarget(segment)}
                        title="Edit segment"
                        type="button"
                      >
                        <Icon name="edit" size={15} />
                      </button>
                      <button
                        aria-label={`Delete ${segment.name}`}
                        className="flex size-9 items-center justify-center rounded-lg border border-[#E1DFE5] text-[#625E6B] hover:border-[#FECACA] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
                        onClick={() => {
                          setActionError("")
                          setConfirmDeleteId(segment.segmentId)
                        }}
                        title="Delete segment"
                        type="button"
                      >
                        <Icon name="trash" size={15} />
                      </button>
                    </div>
                  </div>

                  {confirmDeleteId === segment.segmentId && (
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-3">
                      <p className="text-xs text-[#7F1D1D]">
                        Delete this segment? Customers will be removed from it.
                      </p>
                      <div className="flex gap-2">
                        <Button
                          disabled={deletingId === segment.segmentId}
                          onClick={() => setConfirmDeleteId(null)}
                          variant="secondary"
                        >
                          Cancel
                        </Button>
                        <Button
                          className="bg-[#B91C1C] hover:bg-[#991B1B]"
                          disabled={deletingId === segment.segmentId}
                          onClick={() => void deleteSegment(segment.segmentId)}
                        >
                          {deletingId === segment.segmentId
                            ? "Deleting…"
                            : "Delete segment"}
                        </Button>
                      </div>
                    </div>
                  )}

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
          <EmptyState
            description={
              segments.length === 0
                ? "Create a segment to group customers by attributes, then preview its reachable audience."
                : "Try a different name or description."
            }
            icon={segments.length === 0 ? "audience" : "search"}
            title={
              segments.length === 0
                ? "No segments yet"
                : "No segments match this search"
            }
          />
        )}
      </section>

      <CustomerPreferencesPanel />
      {editorTarget && (
        <SegmentEditorModal
          onClose={() => setEditorTarget(null)}
          onSave={updateSegment}
          segment={editorTarget}
        />
      )}
      {membersTarget && (
        <SegmentMembersModal
          onClose={() => setMembersTarget(null)}
          segment={membersTarget}
        />
      )}
    </main>
  )
}
