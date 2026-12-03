import { useCallback, useEffect, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/Button"
import { CopyButton } from "@/components/ui/CopyButton"
import { EmptyState } from "@/components/ui/EmptyState"
import { Icon } from "@/components/ui/Icon"
import { PageIntro } from "@/components/ui/PageIntro"
import { ListSkeleton } from "@/components/ui/Skeleton"
import { getAuditLogs, type AuditLog } from "@/services/auditLogs"
import { formatDateTime } from "@/utils/format"
import { isValidUuid } from "@/utils/validation"

const PAGE_SIZE = 20

type AppliedFilters = {
  entityType: string
  entityId: string
  userId: string
}

function formatDiffValue(value: unknown): string {
  if (value === undefined) return "—"
  if (value === null) return "null"
  if (typeof value === "object") return JSON.stringify(value)
  return String(value)
}

function ChangesView({ changes }: { changes: AuditLog["changes"] }) {
  if (!changes || Object.keys(changes).length === 0) {
    return (
      <p className="text-xs text-[#777382]">
        No change details were recorded.
      </p>
    )
  }

  const before = changes.before
  const after = changes.after

  if (before === undefined && after === undefined) {
    return (
      <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-[#F7F6F9] p-3 text-xs">
        {JSON.stringify(changes, null, 2)}
      </pre>
    )
  }

  const fields = Array.from(
    new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]),
  )

  if (fields.length === 0) {
    return (
      <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg bg-[#F7F6F9] p-3 text-xs">
        {JSON.stringify(changes, null, 2)}
      </pre>
    )
  }

  return (
    <div className="space-y-2">
      {fields.map((field) => {
        const oldValue = before?.[field]
        const newValue = after?.[field]

        return (
          <div
            className="grid gap-2 rounded-lg bg-[#F7F6F9] p-3 sm:grid-cols-2"
            key={field}
          >
            <div>
              <p className="text-[10px] font-semibold uppercase text-[#777382]">
                {field} · Before
              </p>
              <p className="mt-1 break-words font-mono text-xs text-[#403C49]">
                {formatDiffValue(oldValue)}
              </p>
            </div>

            <div>
              <p className="text-[10px] font-semibold uppercase text-[#777382]">
                {field} · After
              </p>
              <p className="mt-1 break-words font-mono text-xs text-[#403C49]">
                {formatDiffValue(newValue)}
              </p>
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLog[]>([])
  const [entityTypeInput, setEntityTypeInput] = useState("")
  const [entityIdInput, setEntityIdInput] = useState("")
  const [userIdInput, setUserIdInput] = useState("")
  const [appliedFilters, setAppliedFilters] = useState<AppliedFilters>({
    entityType: "",
    entityId: "",
    userId: "",
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [validationError, setValidationError] = useState("")
  const [nextCursor, setNextCursor] = useState<string | null>(null)
  const [cursorHistory, setCursorHistory] = useState<string[]>([])
  const [page, setPage] = useState(0)

  const loadLogs = useCallback(
    async (filters: AppliedFilters, cursor?: string, signal?: AbortSignal) => {
      setLoading(true)
      setError("")

      try {
        const result = await getAuditLogs(
          {
            entityType: filters.entityType || undefined,
            entityId: filters.entityId || undefined,
            userId: filters.userId || undefined,
            cursor,
            limit: PAGE_SIZE,
          },
          signal,
        )

        if (signal?.aborted) return
        setLogs(result.data)
        setNextCursor(result.nextCursor)
      } catch (err) {
        if (signal?.aborted) return
        setLogs([])
        setNextCursor(null)
        setError(
          err instanceof Error ? err.message : "Unable to load audit logs.",
        )
      } finally {
        if (!signal?.aborted) {
          setLoading(false)
        }
      }
    },
    [],
  )

  useEffect(() => {
    const controller = new AbortController()
    setPage(0)
    setCursorHistory([])
    void loadLogs(appliedFilters, undefined, controller.signal)
    return () => controller.abort()
  }, [appliedFilters, loadLogs])

  function applyFilters(event?: FormEvent<HTMLFormElement>) {
    event?.preventDefault()
    setValidationError("")

    const trimmedEntityId = entityIdInput.trim()
    if (trimmedEntityId && !isValidUuid(trimmedEntityId)) {
      setValidationError(
        "Entity ID must be a valid UUID (leave blank to search all entities).",
      )
      return
    }

    setAppliedFilters({
      entityType: entityTypeInput,
      entityId: trimmedEntityId,
      userId: userIdInput.trim(),
    })
  }

  function resetFilters() {
    setEntityTypeInput("")
    setEntityIdInput("")
    setUserIdInput("")
    setValidationError("")
    setAppliedFilters({
      entityType: "",
      entityId: "",
      userId: "",
    })
  }

  function goToNextPage() {
    if (!nextCursor) return
    const nextHistory = [...cursorHistory, nextCursor]
    setCursorHistory(nextHistory)
    setPage((current) => current + 1)
    void loadLogs(appliedFilters, nextCursor)
  }

  function goToPreviousPage() {
    if (page === 0) return
    const history = cursorHistory.slice(0, -1)
    const previousCursor = history[history.length - 1]
    setCursorHistory(history)
    setPage((current) => current - 1)
    void loadLogs(appliedFilters, previousCursor)
  }

  return (
    <main className="mx-auto max-w-[1060px] px-5 py-8 sm:px-8 sm:py-10">
      <PageIntro
        action={
          <Button
            disabled={loading}
            onClick={() =>
              void loadLogs(
                appliedFilters,
                cursorHistory[cursorHistory.length - 1],
              )
            }
            variant="secondary"
          >
            <Icon name="refresh" size={15} /> Refresh
          </Button>
        }
        description="Review immutable compliance audit records across campaigns, templates, segments, customers, and customer preferences."
        eyebrow="Compliance"
        title="Audit Logs"
      />

      <form
        className="mt-7 rounded-2xl border border-[#E3E1E7] bg-white p-5"
        onSubmit={applyFilters}
      >
        <h2 className="text-sm font-semibold text-[#302D37]">
          Filter audit records
        </h2>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          <label className="text-xs font-medium text-[#625E6B]">
            Entity type
            <select
              className="field mt-2"
              onChange={(event) => {
                const nextType = event.target.value
                setEntityTypeInput(nextType)
                if (!entityIdInput.trim() || isValidUuid(entityIdInput)) {
                  setValidationError("")
                  setAppliedFilters({
                    entityType: nextType,
                    entityId: entityIdInput.trim(),
                    userId: userIdInput.trim(),
                  })
                }
              }}
              value={entityTypeInput}
            >
              <option value="">All entity types</option>
              <option value="campaign">Campaign</option>
              <option value="template">Template</option>
              <option value="segment">Segment</option>
              <option value="customer">Customer</option>
              <option value="customer_preference">Customer preference</option>
            </select>
          </label>

          <label className="text-xs font-medium text-[#625E6B]">
            Entity ID (UUID)
            <input
              className="field mt-2 font-mono text-xs"
              onChange={(event) => setEntityIdInput(event.target.value)}
              placeholder="e.g. 33333333-3333-4000-8000-000000000001"
              value={entityIdInput}
            />
          </label>

          <label className="text-xs font-medium text-[#625E6B]">
            User ID
            <input
              className="field mt-2"
              onChange={(event) => setUserIdInput(event.target.value)}
              placeholder="Cognito sub or actor ID"
              value={userIdInput}
            />
          </label>
        </div>

        {validationError && (
          <p className="mt-3 text-xs font-medium text-[#B91C1C]" role="alert">
            {validationError}
          </p>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          <Button type="submit">Apply filters</Button>
          <Button onClick={resetFilters} variant="secondary">
            Clear filters
          </Button>
        </div>
      </form>

      {error && (
        <div
          className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          role="alert"
        >
          {error}
        </div>
      )}

      <section className="mt-6 overflow-hidden rounded-2xl border border-[#E3E1E7] bg-white">
        <div className="flex items-center justify-between border-b border-[#ECEAEF] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-[#302D37]">
              Recorded activities
            </h2>
            <p className="mt-1 text-xs text-[#777382]">
              {logs.length} {logs.length === 1 ? "record" : "records"} on this
              page
            </p>
          </div>
          <span className="text-xs text-[#777382]">Page {page + 1}</span>
        </div>

        {loading ? (
          <div>
            <p className="sr-only">Loading audit records…</p>
            <ListSkeleton rows={4} />
          </div>
        ) : logs.length === 0 ? (
          <EmptyState
            description="Try clearing the entity type, entity ID or user ID filters."
            icon="clock"
            title="No audit records found"
          />
        ) : (
          <div className="divide-y divide-[#ECEAEF]">
            {logs.map((log) => (
              <article className="p-5 sm:p-6" key={log.auditLogId}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[#FEE2E2] px-3 py-1 text-[10px] font-bold uppercase text-[#B91C1C]">
                      {log.action}
                    </span>
                    <span className="text-xs font-semibold text-[#403C49]">
                      {log.entityType}
                    </span>
                  </div>

                  <time className="text-xs text-[#777382]">
                    {formatDateTime(log.createdAt)}
                  </time>
                </div>

                <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                  <div className="flex min-w-0 items-start gap-1">
                    <p className="min-w-0 break-all text-[#625E6B]">
                      <strong className="text-[#403C49]">User:</strong>{" "}
                      <span className="font-mono">{log.userId}</span>
                    </p>
                    <CopyButton label="User ID" size={12} value={log.userId} />
                  </div>
                  <div className="flex min-w-0 items-start gap-1">
                    <p className="min-w-0 break-all text-[#625E6B]">
                      <strong className="text-[#403C49]">Entity ID:</strong>{" "}
                      <span className="font-mono">{log.entityId}</span>
                    </p>
                    <CopyButton
                      label="Entity ID"
                      size={12}
                      value={log.entityId}
                    />
                  </div>
                </div>

                <details className="mt-4">
                  <summary className="cursor-pointer text-xs font-semibold text-[#B91C1C]">
                    View changes
                  </summary>
                  <div className="mt-3">
                    <ChangesView changes={log.changes} />
                  </div>
                </details>
              </article>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between border-t border-[#ECEAEF] px-5 py-4">
          <Button
            disabled={page === 0 || loading}
            onClick={goToPreviousPage}
            variant="secondary"
          >
            Previous
          </Button>
          <Button
            disabled={!nextCursor || loading}
            onClick={goToNextPage}
          >
            Next
          </Button>
        </div>
      </section>
    </main>
  )
}
