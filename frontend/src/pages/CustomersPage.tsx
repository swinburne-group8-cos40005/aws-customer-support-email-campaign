import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from "react"
import { CustomerPreferencesPanel } from "@/components/audience/CustomerPreferencesPanel"
import { CustomerEditorModal } from "@/components/customers/CustomerEditorModal"
import { Button } from "@/components/ui/Button"
import { CopyButton } from "@/components/ui/CopyButton"
import { EmptyState } from "@/components/ui/EmptyState"
import { Icon } from "@/components/ui/Icon"
import { Modal } from "@/components/ui/Modal"
import { PageIntro } from "@/components/ui/PageIntro"
import { ListSkeleton } from "@/components/ui/Skeleton"
import { SortButton } from "@/components/ui/SortButton"
import { useToast } from "@/components/ui/Toast"
import { useApiResource } from "@/hooks/useApiResource"
import { useDebouncedValue } from "@/hooks/useDebouncedValue"
import {
  campaignApi,
  type ApiCustomer,
  type CreateCustomerBody,
  type CustomerAttributes,
  type UpdateCustomerBody,
} from "@/lib/api"
import { formatDateTime } from "@/utils/format"
import {
  compareDates,
  compareText,
  toggleSort,
  type SortDirection,
} from "@/utils/sort"

const PAGE_SIZES = [10, 20, 50, 100] as const
const DEFAULT_PAGE_SIZE = 20

type CustomerSortKey = "customer" | "created"

function CustomerIdentity({ customer }: { customer: ApiCustomer }) {
  return (
    <>
      <p className="text-sm font-semibold text-[#33313E]">
        {customer.firstName || "—"}
      </p>
      <div className="mt-0.5 flex items-center gap-1">
        <p className="min-w-0 truncate text-xs text-[#625E6B]">
          {customer.email}
        </p>
        <CopyButton label="Email" value={customer.email} />
      </div>
      <div className="mt-1 flex items-center gap-1">
        <p className="min-w-0 truncate font-mono text-[10px] text-[#8A8694]">
          {customer.customerId}
        </p>
        <CopyButton label="Customer ID" size={12} value={customer.customerId} />
      </div>
    </>
  )
}

function CustomerAttributeChips({
  attributes,
}: {
  attributes: CustomerAttributes
}) {
  const entries = Object.entries(attributes)

  if (entries.length === 0) {
    return <span className="text-[#8A8694]">—</span>
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      {entries.slice(0, 3).map(([key, value]) => (
        <span
          className="rounded-full bg-[#F0EFF2] px-2 py-0.5 text-[10px] font-semibold text-[#57535F]"
          key={key}
          title={`${key}: ${String(value)}`}
        >
          {key}: {String(value)}
        </span>
      ))}
      {entries.length > 3 && (
        <span className="rounded-full bg-[#F0EFF2] px-2 py-0.5 text-[10px] font-semibold text-[#625E6B]">
          +{entries.length - 3}
        </span>
      )}
    </div>
  )
}

function CustomerActions({
  customer,
  isConfirming,
  isDeleting,
  align = "end",
  onEdit,
  onPreferences,
  onDeleteRequest,
  onDeleteCancel,
  onDeleteConfirm,
}: {
  customer: ApiCustomer
  isConfirming: boolean
  isDeleting: boolean
  align?: "start" | "end"
  onEdit: () => void
  onPreferences: () => void
  onDeleteRequest: () => void
  onDeleteCancel: () => void
  onDeleteConfirm: () => void
}) {
  return (
    <div
      className={`flex flex-wrap items-center gap-1.5 ${
        align === "end" ? "justify-end" : ""
      }`}
    >
      <button
        className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-[#403D48] hover:bg-[#F3F1F8]"
        onClick={onEdit}
        type="button"
      >
        <Icon name="edit" size={13} /> Edit
      </button>
      <button
        className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-[#403D48] hover:bg-[#F3F1F8]"
        onClick={onPreferences}
        type="button"
      >
        <Icon name="shield" size={13} /> Preferences
      </button>

      {!isConfirming ? (
        <button
          aria-label={`Delete ${customer.email}`}
          className="rounded-lg p-2 text-[#625E6B] hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
          onClick={onDeleteRequest}
          title="Delete customer"
          type="button"
        >
          <Icon name="trash" size={14} />
        </button>
      ) : (
        <div className="flex items-center gap-1.5">
          <button
            className="rounded-md px-2 py-1 text-[11px] font-semibold text-[#625E6B] hover:bg-[#F0EFF2]"
            disabled={isDeleting}
            onClick={onDeleteCancel}
            type="button"
          >
            Cancel
          </button>
          <button
            className="rounded-md bg-[#DC2626] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-60"
            disabled={isDeleting}
            onClick={onDeleteConfirm}
            type="button"
          >
            {isDeleting ? "Deleting…" : "Confirm"}
          </button>
        </div>
      )}
    </div>
  )
}

/**
 * Customer directory: server-side search, pagination, create/edit/delete,
 * and a shortcut into the deliverability preferences panel.
 */
export function CustomersPage() {
  const { notify } = useToast()
  const [searchInput, setSearchInput] = useState("")
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE)
  const [sortKey, setSortKey] = useState<CustomerSortKey>("created")
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc")
  const [editorTarget, setEditorTarget] = useState<"new" | ApiCustomer | null>(
    null,
  )
  const [preferencesTarget, setPreferencesTarget] =
    useState<ApiCustomer | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState("")

  const debouncedSearchInput = useDebouncedValue(searchInput, 350)

  // Typing searches automatically once the input settles; the Search button
  // still submits immediately for keyboard users.
  useEffect(() => {
    setSearch(debouncedSearchInput.trim())
    setPage(1)
  }, [debouncedSearchInput])

  const load = useCallback(
    (signal: AbortSignal) =>
      campaignApi.listCustomers({ search, page, limit: pageSize }, signal),
    [search, page, pageSize],
  )
  const { data, error, loading, reload } = useApiResource(load)

  const customers = data?.data ?? []
  const pagination = data?.pagination
  const totalPages = pagination?.totalPages ?? 0
  const totalItems = pagination?.totalItems ?? 0

  const sortedCustomers = useMemo(() => {
    const rows = [...customers]
    rows.sort((a, b) => {
      const result =
        sortKey === "created"
          ? compareDates(a.createdAt, b.createdAt)
          : compareText(a.firstName ?? a.email, b.firstName ?? b.email)
      return sortDirection === "asc" ? result : -result
    })
    return rows
  }, [customers, sortKey, sortDirection])

  function handleSort(key: CustomerSortKey) {
    const next = toggleSort(sortKey, sortDirection, key)
    setSortKey(next.key)
    setSortDirection(next.direction)
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPage(1)
    setSearch(searchInput.trim())
  }

  async function handleCreate(body: CreateCustomerBody) {
    const created = await campaignApi.createCustomer(body)
    notify({ title: "Customer created", description: created.email })
    setSearchInput("")
    setSearch("")
    setPage(1)
    reload()
    return created
  }

  async function handleUpdate(id: string, body: UpdateCustomerBody) {
    const updated = await campaignApi.updateCustomer(id, body)
    notify({ title: "Customer updated", description: updated.email })
    reload()
    return updated
  }

  async function handleDelete(id: string) {
    const target = customers.find((customer) => customer.customerId === id)
    setDeletingId(id)
    setActionError("")
    try {
      await campaignApi.deleteCustomer(id)
      notify({
        title: "Customer deleted",
        description: target?.email ?? "The customer was removed.",
      })
      setConfirmDeleteId(null)
      if (customers.length === 1 && page > 1) {
        setPage(page - 1)
      } else {
        reload()
      }
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : "Could not delete this customer.",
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
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => reload()} variant="secondary">
              <Icon name="refresh" size={15} /> Refresh
            </Button>
            <Button
              onClick={() => {
                setActionError("")
                setEditorTarget("new")
              }}
            >
              <Icon name="plus" size={15} /> New customer
            </Button>
          </div>
        }
        description="Add recipients, keep their attributes current, and manage deliverability preferences before they join a segment."
        eyebrow="Contacts"
        title="Customers"
      />

      <form
        className="mt-7 flex flex-wrap items-center justify-between gap-3"
        onSubmit={submitSearch}
      >
        <div className="flex w-full max-w-[420px] items-center gap-2">
          <div className="relative flex-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#625E6B]">
              <Icon name="search" size={16} />
            </span>
            <input
              aria-label="Search customers"
              className="field pl-9"
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search by email or first name"
              value={searchInput}
            />
          </div>
          <Button type="submit" variant="secondary">
            Search
          </Button>
        </div>
        <p className="text-xs text-[#625E6B]">
          {totalItems} {totalItems === 1 ? "customer" : "customers"}
        </p>
      </form>

      {(actionError || error) && (
        <div
          className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-[#F3A5A5] bg-[#FEF2F2] px-4 py-3 text-xs text-[#B91C1C]"
          role="alert"
        >
          <span>{actionError || error?.message}</span>
          <button
            className="font-semibold underline"
            onClick={() => setActionError("")}
            type="button"
          >
            Dismiss
          </button>
        </div>
      )}

      <section className="mt-6 overflow-hidden rounded-2xl border border-[#E3E1E7] bg-white">
        {loading && customers.length === 0 ? (
          <div>
            <p className="sr-only">Loading customers…</p>
            <ListSkeleton rows={6} />
          </div>
        ) : customers.length === 0 ? (
          <EmptyState
            action={
              search ? undefined : (
                <Button
                  onClick={() => {
                    setActionError("")
                    setEditorTarget("new")
                  }}
                >
                  <Icon name="plus" size={15} /> Create your first customer
                </Button>
              )
            }
            description={
              search
                ? "Try a different email or first name."
                : "Create the first customer, then add them to a segment."
            }
            icon={search ? "search" : "users"}
            title={
              search ? "No customers match this search" : "No customers yet"
            }
          />
        ) : (
          <>
            <ul
              aria-label="Customers"
              className="divide-y divide-[#ECEAEF] sm:hidden"
            >
              {sortedCustomers.map((customer) => {
                const isConfirming = confirmDeleteId === customer.customerId
                const isDeleting = deletingId === customer.customerId

                return (
                  <li className="px-4 py-4" key={customer.customerId}>
                    <CustomerIdentity customer={customer} />
                    <dl className="mt-3 grid grid-cols-[auto_1fr] items-start gap-x-3 gap-y-1.5 text-[11px]">
                      <dt className="pt-0.5 font-semibold uppercase tracking-[0.06em] text-[#8A8694]">
                        Attributes
                      </dt>
                      <dd>
                        <CustomerAttributeChips
                          attributes={customer.attributes ?? {}}
                        />
                      </dd>
                      <dt className="pt-0.5 font-semibold uppercase tracking-[0.06em] text-[#8A8694]">
                        Created
                      </dt>
                      <dd className="pt-0.5 text-[#625E6B]">
                        {formatDateTime(customer.createdAt)}
                      </dd>
                    </dl>
                    <div className="mt-3 border-t border-[#F3F1F8] pt-2">
                      <CustomerActions
                        align="start"
                        customer={customer}
                        isConfirming={isConfirming}
                        isDeleting={isDeleting}
                        onDeleteCancel={() => setConfirmDeleteId(null)}
                        onDeleteConfirm={() =>
                          void handleDelete(customer.customerId)
                        }
                        onDeleteRequest={() => {
                          setActionError("")
                          setConfirmDeleteId(customer.customerId)
                        }}
                        onEdit={() => {
                          setActionError("")
                          setEditorTarget(customer)
                        }}
                        onPreferences={() => setPreferencesTarget(customer)}
                      />
                    </div>
                  </li>
                )
              })}
            </ul>

            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full min-w-[760px] text-left text-xs">
                <caption className="sr-only">
                  Customers with their attributes and actions
                </caption>
                <thead className="border-b border-[#ECEAEF] bg-[#FAF9FB] text-[11px] uppercase tracking-[0.06em] text-[#625E6B]">
                  <tr>
                    <th
                      aria-sort={
                        sortKey === "customer"
                          ? sortDirection === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="px-5 py-3 font-semibold"
                      scope="col"
                    >
                      <SortButton
                        direction={
                          sortKey === "customer" ? sortDirection : null
                        }
                        label="Customer"
                        onClick={() => handleSort("customer")}
                      />
                    </th>
                    <th className="px-4 py-3 font-semibold" scope="col">
                      Attributes
                    </th>
                    <th
                      aria-sort={
                        sortKey === "created"
                          ? sortDirection === "asc"
                            ? "ascending"
                            : "descending"
                          : "none"
                      }
                      className="px-4 py-3 font-semibold"
                      scope="col"
                    >
                      <SortButton
                        direction={sortKey === "created" ? sortDirection : null}
                        label="Created"
                        onClick={() => handleSort("created")}
                      />
                    </th>
                    <th
                      className="px-5 py-3 text-right font-semibold"
                      scope="col"
                    >
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEAEF]">
                  {sortedCustomers.map((customer) => {
                    const isConfirming = confirmDeleteId === customer.customerId
                    const isDeleting = deletingId === customer.customerId

                    return (
                      <tr className="align-top" key={customer.customerId}>
                        <td className="px-5 py-4">
                          <CustomerIdentity customer={customer} />
                        </td>
                        <td className="px-4 py-4">
                          <div className="max-w-[260px]">
                            <CustomerAttributeChips
                              attributes={customer.attributes ?? {}}
                            />
                          </div>
                        </td>
                        <td className="px-4 py-4 text-[#625E6B]">
                          {formatDateTime(customer.createdAt)}
                        </td>
                        <td className="px-5 py-4">
                          <CustomerActions
                            customer={customer}
                            isConfirming={isConfirming}
                            isDeleting={isDeleting}
                            onDeleteCancel={() => setConfirmDeleteId(null)}
                            onDeleteConfirm={() =>
                              void handleDelete(customer.customerId)
                            }
                            onDeleteRequest={() => {
                              setActionError("")
                              setConfirmDeleteId(customer.customerId)
                            }}
                            onEdit={() => {
                              setActionError("")
                              setEditorTarget(customer)
                            }}
                            onPreferences={() => setPreferencesTarget(customer)}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {pagination && totalItems > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ECEAEF] px-5 py-3 text-xs text-[#625E6B]">
            <p>
              Page {pagination.currentPage} of {Math.max(totalPages, 1)}
              <span className="ml-1 text-[10px] text-[#8A8694]">
                · sorted within this page
              </span>
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1.5 sm:hidden">
                <span>Sort by</span>
                <select
                  aria-label="Sort customers"
                  className="rounded-md border border-[#E3E2EA] bg-white px-2 py-1 text-xs text-[#33313F]"
                  onChange={(event) => {
                    const [key, direction] = event.target.value.split(
                      ":",
                    ) as [CustomerSortKey, SortDirection]
                    setSortKey(key)
                    setSortDirection(direction)
                  }}
                  value={`${sortKey}:${sortDirection}`}
                >
                  <option value="created:desc">Newest first</option>
                  <option value="created:asc">Oldest first</option>
                  <option value="customer:asc">Name A–Z</option>
                  <option value="customer:desc">Name Z–A</option>
                </select>
              </label>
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
                  {PAGE_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex items-center gap-2">
                <button
                  className="rounded-lg border border-[#E3E2EA] bg-white px-3 py-1.5 font-semibold text-[#33313F] disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={page <= 1 || loading}
                  onClick={() => setPage((current) => Math.max(current - 1, 1))}
                  type="button"
                >
                  Previous
                </button>
                <button
                  className="rounded-lg border border-[#E3E2EA] bg-white px-3 py-1.5 font-semibold text-[#33313F] disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={page >= totalPages || loading}
                  onClick={() => setPage((current) => current + 1)}
                  type="button"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {editorTarget !== null && (
        <CustomerEditorModal
          customer={editorTarget === "new" ? null : editorTarget}
          onClose={() => setEditorTarget(null)}
          onCreate={handleCreate}
          onUpdate={handleUpdate}
        />
      )}

      {preferencesTarget !== null && (
        <Modal
          className="max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-5 shadow-xl"
          labelledBy="customer-preferences-title"
          maxWidth="2xl"
          onClose={() => setPreferencesTarget(null)}
        >
          <div className="flex items-start justify-between gap-4 px-1">
            <div>
              <h2
                className="text-lg font-semibold text-[#302D37]"
                id="customer-preferences-title"
              >
                Deliverability preferences
              </h2>
              <p className="mt-1 text-xs text-[#625E6B]">
                {preferencesTarget.email}
              </p>
            </div>
            <button
              aria-label="Close preferences"
              className="rounded-lg p-1.5 text-[#625E6B] hover:bg-[#F0EFF2]"
              onClick={() => setPreferencesTarget(null)}
              type="button"
            >
              <Icon name="x" size={16} />
            </button>
          </div>
          <CustomerPreferencesPanel
            customerId={preferencesTarget.customerId}
            embedded
          />
        </Modal>
      )}
    </main>
  )
}
