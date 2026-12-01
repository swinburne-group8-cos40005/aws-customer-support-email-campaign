import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/Button"
import { Icon } from "@/components/ui/Icon"
import {
  type ApiCustomer,
  type CreateCustomerBody,
  type UpdateCustomerBody,
} from "@/lib/api"
import {
  formatAttributesJson,
  parseAttributesJson,
} from "@/utils/customerAttributes"

/**
 * Create/Edit modal for the customer directory
 * (`POST /v1/customers`, `PUT /v1/customers/{id}`).
 *
 * Attributes stay a JSON object because values may be strings, numbers
 * or booleans; the parser mirrors the backend schema so type errors are
 * caught before the request.
 */
export function CustomerEditorModal({
  customer,
  onClose,
  onCreate,
  onUpdate,
}: {
  customer: ApiCustomer | null
  onClose: () => void
  onCreate: (body: CreateCustomerBody) => Promise<ApiCustomer>
  onUpdate: (id: string, body: UpdateCustomerBody) => Promise<ApiCustomer>
}) {
  const isEditing = customer !== null
  const [email, setEmail] = useState(customer?.email ?? "")
  const [firstName, setFirstName] = useState(customer?.firstName ?? "")
  const [attributesJson, setAttributesJson] = useState(
    formatAttributesJson(customer?.attributes),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError("")

    const trimmedEmail = email.trim()
    if (!trimmedEmail) {
      setError("Email is required.")
      return
    }

    const attributes = parseAttributesJson(attributesJson)
    if (!attributes.ok) {
      setError(attributes.error)
      return
    }

    const trimmedFirstName = firstName.trim()
    const body = {
      email: trimmedEmail,
      firstName: trimmedFirstName ? trimmedFirstName : null,
      attributes: attributes.value,
    }

    setSaving(true)
    try {
      if (customer) {
        await onUpdate(customer.customerId, body)
      } else {
        await onCreate(body)
      }
      onClose()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not save this customer.",
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <section
        aria-labelledby="customer-editor-title"
        aria-modal="true"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
        role="dialog"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              className="text-lg font-semibold text-[#302D37]"
              id="customer-editor-title"
            >
              {isEditing ? "Edit customer" : "New customer"}
            </h2>
            <p className="mt-1 text-xs text-[#625E6B]">
              Customers become campaign recipients when they belong to a
              segment. Email is stored lowercase.
            </p>
          </div>
          <button
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-[#625E6B] hover:bg-[#F0EFF2]"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            <Icon name="x" size={16} />
          </button>
        </div>

        <form className="mt-5 space-y-4" onSubmit={submit}>
          <label className="block text-xs font-semibold text-[#403D48]">
            Email
            <input
              autoComplete="off"
              className="field mt-1.5"
              inputMode="email"
              maxLength={255}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="hang.le@example.com"
              required
              type="email"
              value={email}
            />
          </label>

          <label className="block text-xs font-semibold text-[#403D48]">
            First name (optional)
            <input
              autoComplete="off"
              className="field mt-1.5"
              maxLength={100}
              onChange={(event) => setFirstName(event.target.value)}
              placeholder="Hang"
              value={firstName}
            />
          </label>

          <label className="block text-xs font-semibold text-[#403D48]">
            Attributes (optional JSON object)
            <textarea
              className="field mt-1.5 min-h-[132px] py-2 font-mono text-xs"
              onChange={(event) => setAttributesJson(event.target.value)}
              placeholder={'{\n  "city": "Hanoi",\n  "tier": "gold"\n}'}
              spellCheck={false}
              value={attributesJson}
            />
            <span className="mt-1 block text-[11px] font-normal text-[#625E6B]">
              Keys start with a letter and use letters, digits or underscores.
              Values may be strings, numbers or booleans; leave empty for none.
            </span>
          </label>

          {error && (
            <p
              className="rounded-xl bg-[#FEE2E2] px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]"
              role="alert"
            >
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button disabled={saving} onClick={onClose} variant="secondary">
              Cancel
            </Button>
            <Button disabled={saving} type="submit">
              {saving
                ? "Saving…"
                : isEditing
                  ? "Save changes"
                  : "Create customer"}
            </Button>
          </div>
        </form>
      </section>
    </div>
  )
}
