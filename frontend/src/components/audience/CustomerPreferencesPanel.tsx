import { useEffect, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/Button"
import { Icon } from "@/components/ui/Icon"
import {
  campaignApi,
  type ApiOptOutReason,
  type CustomerPreferences,
} from "@/lib/api"
import { formatDateTime } from "@/utils/format"
import { isValidUuid } from "@/utils/validation"

const DELIVERABILITY_REASONS = new Set(["bounce", "complaint"])

/**
 * Customer opt-in/opt-out and suppression inspection panel (`GET` / `PUT`
 * `/v1/customers/{id}/preferences`).
 *
 * Without `customerId` it keeps the original lookup-by-UUID behaviour; with
 * `customerId` it loads that customer immediately and hides the lookup form,
 * so the Customers page can open it as a modal.
 */
export function CustomerPreferencesPanel({
  customerId,
  embedded = false,
}: {
  customerId?: string
  embedded?: boolean
} = {}) {
  const [customerIdInput, setCustomerIdInput] = useState(customerId ?? "")
  const [preferences, setPreferences] = useState<CustomerPreferences | null>(
    null,
  )
  const [optOutReason, setOptOutReason] =
    useState<ApiOptOutReason>("customer_requested")
  const [loading, setLoading] = useState(Boolean(customerId))
  const [updating, setUpdating] = useState(false)
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")

  async function fetchPreferences(id: string) {
    setError("")
    setNotice("")
    setLoading(true)
    try {
      const result = await campaignApi.getCustomerPreferences(id)
      setPreferences(result)
    } catch (cause) {
      setPreferences(null)
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not load customer preferences.",
      )
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!customerId) return
    setCustomerIdInput(customerId)
    void fetchPreferences(customerId)
    // fetchPreferences only reads setters and the API client.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customerId])

  async function lookupCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmed = customerIdInput.trim()
    if (!isValidUuid(trimmed)) {
      setError("Enter a valid customer UUID (e.g. 00000000-0000-4000-8000-000000000001).")
      return
    }

    await fetchPreferences(trimmed)
  }

  async function handleOptOut() {
    if (!preferences) return
    setUpdating(true)
    setError("")
    setNotice("")
    try {
      const updated = await campaignApi.updateCustomerPreferences(
        preferences.customerId,
        { isOptedOut: true, reason: optOutReason },
      )
      setPreferences(updated)
      setNotice(`Opted out ${updated.email} (${updated.reason ?? "manual_opt_out"}).`)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not opt out this customer.",
      )
    } finally {
      setUpdating(false)
    }
  }

  async function handleOptIn() {
    if (!preferences) return
    setUpdating(true)
    setError("")
    setNotice("")
    try {
      const updated = await campaignApi.updateCustomerPreferences(
        preferences.customerId,
        { isOptedOut: false },
      )
      setPreferences(updated)
      setNotice(`${updated.email} is now opted in to campaign emails.`)
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not opt in this customer.",
      )
    } finally {
      setUpdating(false)
    }
  }

  const lockedByDeliverability =
    Boolean(preferences?.isOptedOut) &&
    Boolean(preferences?.reason && DELIVERABILITY_REASONS.has(preferences.reason))

  return (
    <section
      className={`${
        embedded
          ? ""
          : "mt-7 "
      }overflow-hidden rounded-2xl border border-[#E3E1E7] bg-white`}
    >
      <div className="border-b border-[#ECEAEF] p-5">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-lg bg-[#FEE2E2] text-[#B91C1C]">
            <Icon name="shield" size={16} />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-[#302D37]">
              Customer preferences & suppression
            </h2>
            <p className="mt-0.5 text-xs text-[#625E6B]">
              {customerId
                ? "Inspect this customer's suppression status or toggle opt-in/opt-out."
                : "Look up a customer by UUID to inspect email suppression status or toggle opt-in/opt-out."}
            </p>
          </div>
        </div>
      </div>

      <div className="p-5 space-y-5">
        {!customerId && (
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={lookupCustomer}
          >
            <label className="flex-1 text-xs font-semibold text-[#403D48]">
              Customer UUID
              <input
                aria-label="Customer UUID"
                className="field mt-1.5 font-mono text-xs"
                onChange={(event) => setCustomerIdInput(event.target.value)}
                placeholder="00000000-0000-4000-8000-000000000001"
                value={customerIdInput}
              />
            </label>
            <Button disabled={loading || updating} type="submit">
              {loading ? "Looking up…" : "Look up customer"}
            </Button>
          </form>
        )}

        {error && (
          <p
            className="rounded-xl border border-[#F3A5A5] bg-[#FEF2F2] px-4 py-3 text-xs font-medium text-[#B91C1C]"
            role="alert"
          >
            {error}
          </p>
        )}

        {notice && (
          <p
            className="rounded-xl bg-[#DEF5E7] px-4 py-3 text-xs font-semibold text-[#247A4D]"
            role="status"
          >
            {notice}
          </p>
        )}

        {loading && !preferences && (
          <p className="text-xs text-[#625E6B]">Loading preferences…</p>
        )}

        {preferences && (
          <div className="rounded-xl border border-[#ECEAEF] bg-[#FAF9FB] p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#302D37]">
                  {preferences.email}
                </p>
                <p className="mt-0.5 font-mono text-[11px] text-[#625E6B]">
                  {preferences.customerId}
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                  preferences.isOptedOut
                    ? "bg-[#FEE2E2] text-[#B91C1C]"
                    : "bg-[#DEF5E7] text-[#247A4D]"
                }`}
              >
                {preferences.isOptedOut ? "Opted out / Suppressed" : "Opted in"}
              </span>
            </div>

            {preferences.isOptedOut && (
              <dl className="grid gap-3 border-t border-[#ECEAEF] pt-3 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-[#625E6B]">Suppression reason</dt>
                  <dd className="mt-0.5 font-semibold text-[#302D37]">
                    {preferences.reason ?? "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#625E6B]">Suppressed at</dt>
                  <dd className="mt-0.5 font-medium text-[#302D37]">
                    {formatDateTime(preferences.suppressedAt)}
                  </dd>
                </div>
              </dl>
            )}

            {lockedByDeliverability ? (
              <div className="rounded-xl border border-[#F5C46A] bg-[#FEF3C7] px-4 py-3 text-xs text-[#B45309]">
                This address was suppressed automatically due to an SES{" "}
                <strong>{preferences.reason}</strong> event and cannot be opted
                back in from customer preferences to protect sender reputation.
              </div>
            ) : preferences.isOptedOut ? (
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#ECEAEF] pt-3">
                <p className="text-xs text-[#625E6B]">
                  Opt this customer back in to allow future campaign emails.
                </p>
                <Button
                  disabled={updating}
                  onClick={() => void handleOptIn()}
                  variant="secondary"
                >
                  {updating ? "Updating…" : "Opt customer back in"}
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-end justify-between gap-3 border-t border-[#ECEAEF] pt-3">
                <label className="text-xs font-semibold text-[#403D48]">
                  Opt-out reason
                  <select
                    className="field mt-1 w-full sm:w-[220px]"
                    onChange={(event) =>
                      setOptOutReason(event.target.value as ApiOptOutReason)
                    }
                    value={optOutReason}
                  >
                    <option value="customer_requested">
                      customer_requested
                    </option>
                    <option value="manual_opt_out">manual_opt_out</option>
                  </select>
                </label>
                <Button
                  disabled={updating}
                  onClick={() => void handleOptOut()}
                >
                  {updating ? "Updating…" : "Opt out customer"}
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
