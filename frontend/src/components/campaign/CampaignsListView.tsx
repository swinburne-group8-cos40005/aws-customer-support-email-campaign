import { useCallback, useEffect, useMemo, useState } from "react"
import { CampaignDetailPanel } from "@/components/campaign/CampaignDetailPanel"
import { ErrorState } from "@/components/stats/ErrorState"
import { StatusPill } from "@/components/stats/StatusPill"
import { Button } from "@/components/ui/Button"
import { EmptyState } from "@/components/ui/EmptyState"
import { Icon } from "@/components/ui/Icon"
import { PageIntro } from "@/components/ui/PageIntro"
import { ListSkeleton } from "@/components/ui/Skeleton"
import { useToast } from "@/components/ui/Toast"
import { useApiResource } from "@/hooks/useApiResource"
import { campaignApi, type Campaign, type CampaignStatus } from "@/lib/api"
import {
  CAMPAIGN_SORT_OPTIONS,
  sortCampaigns,
  type CampaignSort,
} from "@/utils/campaignSort"
import { formatDateTime, formatNumber } from "@/utils/format"

const PAGE_LIMITS = [10, 20, 50, 100] as const
const DEFAULT_PAGE_LIMIT = 10

const STATUS_FILTERS: Array<{ value: "" | CampaignStatus; label: string }> = [
  { value: "", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "scheduled", label: "Scheduled" },
  { value: "sending", label: "Sending" },
  { value: "completed", label: "Completed" },
  { value: "cancelled", label: "Cancelled" },
  { value: "failed", label: "Failed" },
]

/**
 * Full campaign catalog (`GET /v1/campaigns`) with status filter, search,
 * pagination, inline draft deletion, and expandable CampaignDetailPanel.
 */
export function CampaignsListView({
  initialStatus = "",
  onNewCampaign,
  onEditDraft,
}: {
  initialStatus?: "" | CampaignStatus
  onNewCampaign: () => void
  onEditDraft: (campaign: Campaign) => void
}) {
  const { notify } = useToast()
  const [statusFilter, setStatusFilter] = useState<"" | CampaignStatus>(
    initialStatus,
  )
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_LIMIT)
  const [sort, setSort] = useState<CampaignSort>("updated-desc")
  const [search, setSearch] = useState("")
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [rowBusyId, setRowBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState("")

  useEffect(() => {
    setStatusFilter(initialStatus)
    setPage(1)
  }, [initialStatus])

  const loadCampaigns = useCallback(
    (signal: AbortSignal) =>
      campaignApi.listCampaigns(
        {
          status: statusFilter || undefined,
          page,
          limit: pageSize,
        },
        signal,
      ),
    [statusFilter, page, pageSize],
  )

  const { data, error, loading, reload } = useApiResource(loadCampaigns)

  const campaigns = data?.data ?? []
  const pagination = data?.pagination ?? {
    currentPage: page,
    totalPages: 1,
    totalItems: 0,
  }

  const visibleCampaigns = useMemo(() => {
    const query = search.trim().toLowerCase()
    const filtered = query
      ? campaigns.filter((item) =>
          `${item.name} ${item.campaignId}`.toLowerCase().includes(query),
        )
      : campaigns
    return sortCampaigns(filtered, sort)
  }, [campaigns, search, sort])

  async function handleDeleteDraft(id: string) {
    const target = campaigns.find((campaign) => campaign.campaignId === id)
    setRowBusyId(id)
    setActionError("")
    try {
      await campaignApi.deleteCampaign(id)
      notify({
        title: "Draft deleted",
        description: target?.name ?? "The campaign draft was removed.",
      })
      setConfirmDeleteId(null)
      if (selectedId === id) setSelectedId(null)
      reload()
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not delete campaign draft.",
      )
    } finally {
      setRowBusyId(null)
    }
  }

  return (
    <main className="mx-auto max-w-[1060px] px-5 py-8 sm:px-8 sm:py-10">
      <PageIntro
        action={
          <div className="flex flex-wrap gap-2">
            <Button onClick={reload} variant="secondary">
              <Icon name="refresh" size={15} /> Refresh
            </Button>
            <Button onClick={onNewCampaign}>
              <Icon name="plus" size={16} /> New campaign
            </Button>
          </div>
        }
        description="Browse, filter, edit drafts, schedule sends, and inspect delivery logs across all campaigns."
        eyebrow="Campaigns"
        title="Manage campaigns"
      />

      <section className="mt-7 overflow-hidden rounded-2xl border border-[#E3E1E7] bg-white">
        <div className="flex flex-col gap-4 border-b border-[#ECEAEF] p-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap gap-1.5">
            {STATUS_FILTERS.map((item) => (
              <button
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  statusFilter === item.value
                    ? "bg-[#DC2626] text-white"
                    : "bg-[#F0EFF2] text-[#625E6B] hover:bg-[#E4E1EB]"
                }`}
                key={item.label}
                onClick={() => {
                  setStatusFilter(item.value)
                  setPage(1)
                }}
                type="button"
              >
                {item.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 lg:justify-end">
            <label className="flex items-center gap-1.5 text-xs text-[#625E6B]">
              <span>Sort</span>
              <select
                aria-label="Sort campaigns"
                className="h-9 rounded-[9px] border border-[#E1DFE5] bg-white px-2 text-xs text-[#33313F]"
                onChange={(event) =>
                  setSort(event.target.value as CampaignSort)
                }
                value={sort}
              >
                {CAMPAIGN_SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <div className="relative w-full sm:w-[220px]">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#625E6B]">
                <Icon name="search" size={15} />
              </span>
              <input
                aria-label="Search loaded campaigns"
                className="h-9 w-full rounded-[9px] border border-[#E1DFE5] bg-white pl-9 pr-3 text-xs outline-none focus:border-[#EF4444]"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search on current page"
                value={search}
              />
            </div>
          </div>
        </div>

        {actionError && (
          <p
            className="border-b border-[#ECEAEF] bg-[#FEE2E2] px-5 py-3 text-xs font-medium text-[#B91C1C]"
            role="alert"
          >
            {actionError}
          </p>
        )}

        {loading && !data && (
          <div>
            <p className="sr-only">Loading campaigns…</p>
            <ListSkeleton rows={4} />
          </div>
        )}

        {error && !data && (
          <ErrorState
            compact
            error={error}
            onRetry={reload}
            title="Could not load campaigns"
          />
        )}

        {data && visibleCampaigns.length === 0 && (
          <EmptyState
            action={
              campaigns.length === 0 ? (
                <Button onClick={onNewCampaign}>
                  <Icon name="plus" size={15} /> Create your first campaign
                </Button>
              ) : undefined
            }
            description={
              campaigns.length === 0
                ? "Create a draft, pick a template and audience, then schedule or send it."
                : "Try another status filter or clear the search box."
            }
            icon={campaigns.length === 0 ? "campaign" : "search"}
            title={
              campaigns.length === 0
                ? "No campaigns yet"
                : "No campaigns match this view"
            }
          />
        )}

        {visibleCampaigns.length > 0 && (
          <div className="divide-y divide-[#ECEAEF]">
            {visibleCampaigns.map((item) => {
              const isSelected = selectedId === item.campaignId
              const isConfirmingDelete = confirmDeleteId === item.campaignId
              const isBusy = rowBusyId === item.campaignId

              return (
                <div
                  className={`flex flex-col gap-3 px-5 py-4 transition sm:flex-row sm:items-center sm:justify-between ${
                    isSelected ? "bg-[#FFF7F7]" : "hover:bg-[#F8F7FB]"
                  }`}
                  key={item.campaignId}
                >
                  <button
                    className="flex min-w-0 flex-1 items-center gap-3.5 text-left"
                    onClick={() =>
                      setSelectedId(isSelected ? null : item.campaignId)
                    }
                    type="button"
                  >
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-[#FEE2E2] text-[#B91C1C]">
                      <Icon name="campaign" size={16} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-semibold text-[#302D37]">
                          {item.name}
                        </p>
                        <StatusPill status={item.status} />
                      </div>
                      <p className="mt-1 text-xs text-[#625E6B]">
                        {item.scheduledAt
                          ? `Scheduled ${formatDateTime(item.scheduledAt)}`
                          : "Unscheduled draft"}
                        {" · "}
                        Updated {formatDateTime(item.updatedAt ?? null)}
                      </p>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      onClick={() =>
                        setSelectedId(isSelected ? null : item.campaignId)
                      }
                      variant="secondary"
                    >
                      <Icon name="eye" size={14} />{" "}
                      {isSelected ? "Hide" : "Inspect"}
                    </Button>

                    {item.status === "draft" && (
                      <>
                        <Button
                          onClick={() => onEditDraft(item)}
                          variant="secondary"
                        >
                          <Icon name="edit" size={14} /> Edit
                        </Button>

                        {!isConfirmingDelete ? (
                          <Button
                            onClick={() => setConfirmDeleteId(item.campaignId)}
                            variant="ghost"
                          >
                            <Icon name="trash" size={14} /> Delete
                          </Button>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <Button
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteId(null)}
                              variant="ghost"
                            >
                              Cancel
                            </Button>
                            <Button
                              disabled={isBusy}
                              onClick={() =>
                                void handleDeleteDraft(item.campaignId)
                              }
                            >
                              {isBusy ? "Deleting…" : "Confirm delete"}
                            </Button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ECEAEF] px-5 py-3.5 text-xs text-[#625E6B]">
          <span>
            {formatNumber(pagination.totalItems)}{" "}
            {pagination.totalItems === 1 ? "campaign" : "campaigns"} · Page{" "}
            {pagination.currentPage} of {Math.max(1, pagination.totalPages)}
            <span className="ml-1 text-[10px] text-[#8A8694]">
              · sorted within this page
            </span>
          </span>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5">
              <span>Rows per page</span>
              <select
                aria-label="Rows per page"
                className="rounded-md border border-[#E3E2EA] bg-white px-2 py-1 text-xs text-[#33313F]"
                onChange={(event) => {
                  setPageSize(Number(event.target.value))
                  setPage(1)
                }}
                value={pageSize}
              >
                {PAGE_LIMITS.map((limit) => (
                  <option key={limit} value={limit}>
                    {limit}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex gap-2">
              <Button
                disabled={pagination.currentPage <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                variant="secondary"
              >
                Previous
              </Button>
              <Button
                disabled={
                  pagination.currentPage >= pagination.totalPages || loading
                }
                onClick={() => setPage((p) => p + 1)}
                variant="secondary"
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      </section>

      {selectedId && (
        <CampaignDetailPanel
          campaignId={selectedId}
          key={selectedId}
          onClose={() => setSelectedId(null)}
          onDeleted={() => {
            setSelectedId(null)
            reload()
          }}
          onEditDraft={onEditDraft}
          onMutated={reload}
        />
      )}
    </main>
  )
}
