import { useState, type FormEvent } from "react"
import { Button } from "@/components/ui/Button"
import { Icon } from "@/components/ui/Icon"
import { type ApiSegment, type CreateSegmentBody } from "@/lib/api"
import {
  buildSimpleRule,
  parseRulesJson,
  SEGMENT_RULE_FIELDS,
  SEGMENT_RULE_OPS,
} from "@/utils/segmentRules"

type RuleMode = "all" | "simple" | "json"

export function AddSegmentButton({
  onCreate,
  onCreated,
}: {
  onCreate: (body: CreateSegmentBody) => Promise<ApiSegment>
  onCreated?: (segment: ApiSegment) => void
}) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState("")
  const [description, setDescription] = useState("")
  const [ruleMode, setRuleMode] = useState<RuleMode>("all")
  const [ruleField, setRuleField] = useState<string>("city")
  const [ruleOp, setRuleOp] = useState<string>("eq")
  const [ruleValue, setRuleValue] = useState("")
  const [rawJson, setRawJson] = useState('{"field": "tier", "op": "eq", "value": "gold"}')
  const [error, setError] = useState("")
  const [saving, setSaving] = useState(false)

  function close() {
    setOpen(false)
    setError("")
  }

  function resetForm() {
    setName("")
    setDescription("")
    setRuleMode("all")
    setRuleField("city")
    setRuleOp("eq")
    setRuleValue("")
    setRawJson('{"field": "tier", "op": "eq", "value": "gold"}')
    setError("")
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError("")

    const trimmedName = name.trim()
    if (!trimmedName) {
      setError("Segment name is required.")
      return
    }

    let rules: Record<string, unknown> = {}
    try {
      if (ruleMode === "simple") {
        rules = buildSimpleRule(ruleField, ruleOp, ruleValue)
      } else if (ruleMode === "json") {
        const parsed = parseRulesJson(rawJson)
        if (!parsed.ok) {
          setError(parsed.error)
          return
        }
        rules = parsed.value
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Invalid rule settings.")
      return
    }

    setSaving(true)
    try {
      const segment = await onCreate({
        name: trimmedName,
        description: description.trim() || undefined,
        rules,
      })
      onCreated?.(segment)
      resetForm()
      close()
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not create this segment.",
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <button
        className="inline-flex h-9 shrink-0 items-center gap-2 rounded-[9px] bg-[#EF4444] px-3 text-xs font-semibold text-white hover:bg-[#DC2626] disabled:cursor-not-allowed disabled:opacity-60"
        onClick={() => setOpen(true)}
        type="button"
      >
        <Icon name="plus" size={15} />
        Add custom segment
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) close()
          }}
        >
          <section
            aria-labelledby="create-segment-title"
            aria-modal="true"
            className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl"
            role="dialog"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2
                  className="text-lg font-semibold text-[#302D37]"
                  id="create-segment-title"
                >
                  Create audience segment
                </h2>
                <p className="mt-1 text-xs text-[#625E6B]">
                  Define a segment name, description, and targeting filter rules.
                </p>
              </div>
              <button
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-[#625E6B] hover:bg-[#F0EFF2]"
                disabled={saving}
                onClick={close}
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
                  placeholder="e.g. Da Nang Gold Subscribers"
                  required
                  value={name}
                />
              </label>

              <label className="block text-xs font-semibold text-[#403D48]">
                Description (optional)
                <input
                  className="field mt-1.5"
                  maxLength={2000}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="Who belongs in this segment"
                  value={description}
                />
              </label>

              <div>
                <p className="text-xs font-semibold text-[#403D48]">
                  Targeting rules
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {(
                    [
                      ["all", "All / manual ({})"],
                      ["simple", "Simple attribute rule"],
                      ["json", "Custom JSON"],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                        ruleMode === mode
                          ? "bg-[#DC2626] text-white"
                          : "bg-[#F0EFF2] text-[#625E6B] hover:bg-[#E4E1EB]"
                      }`}
                      key={mode}
                      onClick={() => setRuleMode(mode)}
                      type="button"
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {ruleMode === "simple" && (
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-3">
                    <label className="text-[11px] text-[#625E6B]">
                      Field
                      <select
                        className="field mt-1"
                        onChange={(event) => setRuleField(event.target.value)}
                        value={ruleField}
                      >
                        {SEGMENT_RULE_FIELDS.map((field) => (
                          <option key={field} value={field}>
                            {field}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[11px] text-[#625E6B]">
                      Operator
                      <select
                        className="field mt-1"
                        onChange={(event) => setRuleOp(event.target.value)}
                        value={ruleOp}
                      >
                        {SEGMENT_RULE_OPS.map((op) => (
                          <option key={op.value} value={op.value}>
                            {op.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-[11px] text-[#625E6B]">
                      Value
                      <input
                        className="field mt-1"
                        onChange={(event) => setRuleValue(event.target.value)}
                        placeholder={
                          ruleField === "points" ? "200" : "Da Nang"
                        }
                        required
                        value={ruleValue}
                      />
                    </label>
                  </div>
                )}

                {ruleMode === "json" && (
                  <label className="mt-3 block text-[11px] text-[#625E6B]">
                    JSON filter object
                    <textarea
                      className="field mt-1 min-h-[84px] py-2 font-mono text-xs"
                      onChange={(event) => setRawJson(event.target.value)}
                      value={rawJson}
                    />
                  </label>
                )}
              </div>

              {error && (
                <p
                  className="rounded-xl bg-[#FEE2E2] px-3.5 py-2.5 text-xs font-medium text-[#B91C1C]"
                  role="alert"
                >
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button disabled={saving} onClick={close} variant="secondary">
                  Cancel
                </Button>
                <Button disabled={saving} type="submit">
                  {saving ? "Creating…" : "Create segment"}
                </Button>
              </div>
            </form>
          </section>
        </div>
      )}
    </>
  )
}
