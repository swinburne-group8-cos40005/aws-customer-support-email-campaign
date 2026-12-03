import { useEffect, useState } from "react"
import { Button } from "@/components/ui/Button"
import { EmptyState } from "@/components/ui/EmptyState"
import { Icon } from "@/components/ui/Icon"
import { Modal } from "@/components/ui/Modal"
import { ListSkeleton } from "@/components/ui/Skeleton"
import { campaignApi, type ApiCustomer, type ApiSegment } from "@/lib/api"

const PAGE_SIZE = 10
type MemberTab = "members" | "add"

/**
 * Member management modal for an audience segment
 * (`GET/POST /v1/segments/{id}/customers`, `DELETE .../{customerId}`).
 *
 * Two tabs share one pagination footer: the current members with a
 * remove action, and the customer directory with an add action.
 */
export function SegmentMembersModal({
  segment,
  onClose,
}: {
  segment: ApiSegment
  onClose: () => void
}) {
  const [tab, setTab] = useState<MemberTab>("members")
  const [memberSearch, setMemberSearch] = useState("")
  const [memberPage, setMemberPage] = useState(1)
  const [members, setMembers] = useState<ApiCustomer[]>([])
  const [memberTotal, setMemberTotal] = useState(0)
  const [memberPages, setMemberPages] = useState(0)
  const [customerSearch, setCustomerSearch] = useState("")
  const [customerPage, setCustomerPage] = useState(1)
  const [customers, setCustomers] = useState<ApiCustomer[]>([])
  const [customerTotal, setCustomerTotal] = useState(0)
  const [customerPages, setCustomerPages] = useState(0)
  const [loading, setLoading] = useState(false)
  const [workingId, setWorkingId] = useState<string | null>(null)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [refreshKey, setRefreshKey] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError("")
    campaignApi
      .segmentCustomers(
        segment.segmentId,
        { search: memberSearch, page: memberPage, limit: PAGE_SIZE },
        controller.signal,
      )
      .then((response) => {
        setMembers(response.data)
        setMemberTotal(response.pagination.totalItems)
        setMemberPages(response.pagination.totalPages)
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not load segment members.",
          )
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [segment.segmentId, memberSearch, memberPage, refreshKey])

  useEffect(() => {
    if (tab !== "add") return
    const controller = new AbortController()
    setLoading(true)
    setError("")
    campaignApi
      .listCustomers(
        { search: customerSearch, page: customerPage, limit: PAGE_SIZE },
        controller.signal,
      )
      .then((response) => {
        setCustomers(response.data)
        setCustomerTotal(response.pagination.totalItems)
        setCustomerPages(response.pagination.totalPages)
      })
      .catch((cause) => {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not load customers.",
          )
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [segment.segmentId, tab, customerSearch, customerPage])

  async function addCustomer(customer: ApiCustomer) {
    setWorkingId(customer.customerId)
    setError("")
    setNotice("")
    try {
      const result = await campaignApi.addSegmentCustomers(segment.segmentId, [
        customer.customerId,
      ])
      setNotice(
        result.addedCount
          ? `${customer.email} added to this segment.`
          : `${customer.email} is already a member.`,
      )
      if (result.addedCount) setRefreshKey((current) => current + 1)
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not add this customer.",
      )
    } finally {
      setWorkingId(null)
    }
  }

  async function removeCustomer(customer: ApiCustomer) {
    setWorkingId(customer.customerId)
    setError("")
    setNotice("")
    try {
      await campaignApi.removeSegmentCustomer(
        segment.segmentId,
        customer.customerId,
      )
      setNotice(`${customer.email} removed from this segment.`)
      setRefreshKey((current) => current + 1)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not remove this customer.",
      )
    } finally {
      setWorkingId(null)
    }
  }

  const currentPage = tab === "members" ? memberPage : customerPage
  const totalPages = tab === "members" ? memberPages : customerPages
  const totalItems = tab === "members" ? memberTotal : customerTotal
  const setPage = tab === "members" ? setMemberPage : setCustomerPage

  return (
    <Modal
      className="flex max-h-[90vh] flex-col rounded-xl bg-white shadow-xl"
      closeDisabled={Boolean(workingId)}
      labelledBy="segment-members-title"
      maxWidth="2xl"
      onClose={onClose}
    >
        <header className="flex items-start justify-between gap-4 border-b border-[#ECEAEF] p-5">
          <div className="min-w-0">
            <h2
              className="text-lg font-semibold text-[#302D37]"
              id="segment-members-title"
            >
              Manage customers
            </h2>
            <p className="mt-1 truncate text-xs text-[#625E6B]">
              {segment.name}
            </p>
          </div>
          <button
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-[#625E6B] hover:bg-[#F0EFF2]"
            onClick={onClose}
            type="button"
          >
            <Icon name="x" size={16} />
          </button>
        </header>

        <div className="flex gap-5 border-b border-[#ECEAEF] px-5">
          {(["members", "add"] as const).map((value) => (
            <button
              aria-current={tab === value ? "page" : undefined}
              className={`border-b-2 py-3 text-xs font-semibold ${
                tab === value
                  ? "border-[#DC2626] text-[#B91C1C]"
                  : "border-transparent text-[#625E6B]"
              }`}
              key={value}
              onClick={() => setTab(value)}
              type="button"
            >
              {value === "members"
                ? `Members (${memberTotal})`
                : "Add customers"}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          <label className="relative block max-w-sm">
            <span className="sr-only">
              Search {tab === "members" ? "members" : "customers"}
            </span>
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#625E6B]">
              <Icon name="search" size={15} />
            </span>
            <input
              aria-label={`Search ${
                tab === "members" ? "members" : "customers"
              }`}
              className="field pl-9"
              onChange={(event) => {
                if (tab === "members") {
                  setMemberSearch(event.target.value)
                  setMemberPage(1)
                } else {
                  setCustomerSearch(event.target.value)
                  setCustomerPage(1)
                }
              }}
              placeholder="Search by email or name"
              value={tab === "members" ? memberSearch : customerSearch}
            />
          </label>

          {(error || notice) && (
            <p
              className={`mt-3 text-xs ${
                error ? "text-[#B91C1C]" : "text-[#247A4D]"
              }`}
              role={error ? "alert" : "status"}
            >
              {error || notice}
            </p>
          )}

          {loading ? (
            <div>
              <p className="sr-only">Loading customers…</p>
              <ListSkeleton rows={4} />
            </div>
          ) : (tab === "members" ? members : customers).length === 0 ? (
            <EmptyState
              compact
              description={
                tab === "members"
                  ? "Use the Add customers tab to attach people to this segment."
                  : "Try a different email or name."
              }
              icon={tab === "members" ? "users" : "search"}
              title={
                tab === "members"
                  ? "No customers in this segment yet."
                  : "No customers match this search."
              }
            />
          ) : (
            <ul className="mt-3 divide-y divide-[#ECEAEF]">
              {(tab === "members" ? members : customers).map((customer) => (
                <li
                  className="flex items-center justify-between gap-3 py-3"
                  key={customer.customerId}
                >
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#373440]">
                      {customer.firstName || customer.email}
                    </p>
                    <p className="truncate text-[11px] text-[#625E6B]">
                      {customer.email}
                    </p>
                  </div>
                  {tab === "members" ? (
                    <button
                      aria-label={`Remove ${customer.email} from segment`}
                      className="flex size-8 shrink-0 items-center justify-center rounded-lg text-[#625E6B] hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                      disabled={workingId === customer.customerId}
                      onClick={() => void removeCustomer(customer)}
                      title="Remove from segment"
                      type="button"
                    >
                      <Icon name="x" size={15} />
                    </button>
                  ) : (
                    <Button
                      className="h-8 px-3 text-xs"
                      disabled={workingId === customer.customerId}
                      onClick={() => void addCustomer(customer)}
                      variant="secondary"
                    >
                      <Icon name="plus" size={13} /> Add
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        <footer className="flex items-center justify-between border-t border-[#ECEAEF] px-5 py-3 text-xs text-[#625E6B]">
          <span>
            {totalItems.toLocaleString()}{" "}
            {totalItems === 1 ? "customer" : "customers"}
          </span>
          <div className="flex items-center gap-2">
            <Button
              aria-label="Previous page"
              className="size-8 px-0"
              disabled={currentPage <= 1 || loading}
              onClick={() => setPage(currentPage - 1)}
              variant="secondary"
            >
              <Icon name="arrow-left" size={15} />
            </Button>
            <span>
              {totalPages ? `${currentPage} / ${totalPages}` : "0 / 0"}
            </span>
            <Button
              aria-label="Next page"
              className="size-8 px-0"
              disabled={!totalPages || currentPage >= totalPages || loading}
              onClick={() => setPage(currentPage + 1)}
              variant="secondary"
            >
              <Icon name="arrow-right" size={15} />
            </Button>
          </div>
        </footer>
    </Modal>
  )
}
