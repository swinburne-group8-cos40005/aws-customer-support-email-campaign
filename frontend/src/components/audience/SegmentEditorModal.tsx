import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/Button"
import { Icon } from "@/components/ui/Icon"
import { type ApiSegment, type UpdateSegmentBody } from "@/lib/api"
import { parseRulesJson } from "@/utils/segmentRules"

/**
 * Edit modal for an audience segment (`PUT /v1/segments/{id}`).
 *
 * Rules stay a JSON object because the rule vocabulary belongs to the
 * segment domain; `parseRulesJson` catches malformed JSON before the
 * request is sent.
 */
export function SegmentEditorModal({
  segment,
  onClose,
  onSave,
}: {
  segment: ApiSegment
  onClose: () => void
  onSave: (id: string, body: UpdateSegmentBody) => Promise<void>
}) {
  const [name, setName] = useState(segment.name)
  const [description, setDescription] = useState(segment.description ?? "")
  const [rulesJson, setRulesJson] = useState(
    JSON.stringify(segment.rules ?? {}, null, 2),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError("")
    const rules = parseRulesJson(rulesJson)
    if (!rules.ok) {
      setError(rules.error)
      return
    }

    setSaving(true)
    try {
      await onSave(segment.segmentId, {
        name: name.trim(),
        description: description.trim(),
        rules: rules.value,
      })
      onClose()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not update this segment.",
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
        aria-labelledby="segment-editor-title"
        aria-modal="true"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
        role="dialog"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2
              className="text-lg font-semibold text-[#302D37]"
              id="segment-editor-title"
            >
              Edit segment
            </h2>
            <p className="mt-1 text-xs text-[#625E6B]">
              Update its details and optional targeting rules.
            </p>
          </div>
          <button
            aria-label="Close dialog"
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
            Segment name
            <input
              className="field mt-1.5"
              maxLength={150}
              onChange={(event) => setName(event.target.value)}
              required
              value={name}
            />
          </label>
          <label className="block text-xs font-semibold text-[#403D48]">
            Description
            <input
              className="field mt-1.5"
              maxLength={2000}
              onChange={(event) => setDescription(event.target.value)}
              value={description}
            />
          </label>
          <label className="block text-xs font-semibold text-[#403D48]">
            Targeting rules (JSON)
            <textarea
              className="field mt-1.5 min-h-[150px] py-2 font-mono text-xs"
              onChange={(event) => setRulesJson(event.target.value)}
              spellCheck={false}
              value={rulesJson}
            />
          </label>
          {error && (
            <p className="text-xs font-medium text-[#B91C1C]" role="alert">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-1">
            <Button disabled={saving} onClick={onClose} variant="secondary">
              Cancel
            </Button>
            <Button disabled={saving} type="submit">
              {saving ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </section>
    </div>
  )
}
