import { useEffect, useState, type FormEvent } from "react"
import { Button } from "@/components/ui/Button"
import { Icon } from "@/components/ui/Icon"
import {
  campaignApi,
  type ApiTemplate,
  type CreateTemplateBody,
  type UpdateTemplateBody,
} from "@/lib/api"
import {
  renderTemplateString,
  SAMPLE_CUSTOMER_CONTEXT,
  sanitizePreviewHtml,
  stripHtmlToText,
  TEMPLATE_PLACEHOLDERS,
} from "@/utils/templatePreview"

type ActiveField = "subject" | "html" | "text"
type PreviewMode = "html" | "text"

/**
 * Create/Edit modal for email templates (`GET / POST / PUT /v1/templates`).
 * Includes variable placeholder helpers and an isolated sandboxed live preview.
 */
export function TemplateEditorModal({
  template,
  onClose,
  onCreate,
  onUpdate,
}: {
  template: ApiTemplate | null
  onClose: () => void
  onCreate: (body: CreateTemplateBody) => Promise<ApiTemplate>
  onUpdate: (id: string, body: UpdateTemplateBody) => Promise<ApiTemplate>
}) {
  const isEditing = template !== null
  const [name, setName] = useState(template?.name ?? "")
  const [subjectTemplate, setSubjectTemplate] = useState(
    template?.subjectTemplate ?? "",
  )
  const [bodyHtml, setBodyHtml] = useState(template?.bodyHtml ?? "")
  const [bodyText, setBodyText] = useState(template?.bodyText ?? "")
  const [activeField, setActiveField] = useState<ActiveField>("html")
  const [previewMode, setPreviewMode] = useState<PreviewMode>(
    template?.bodyHtml ? "html" : "text",
  )
  const [loadingFresh, setLoadingFresh] = useState(isEditing)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!template) return
    const controller = new AbortController()
    setLoadingFresh(true)
    campaignApi
      .getTemplate(template.templateId, controller.signal)
      .then((fresh) => {
        if (controller.signal.aborted) return
        setName(fresh.name)
        setSubjectTemplate(fresh.subjectTemplate)
        setBodyHtml(fresh.bodyHtml ?? "")
        setBodyText(fresh.bodyText ?? "")
        setPreviewMode(fresh.bodyHtml ? "html" : "text")
      })
      .catch(() => {
        // Keep initial row snapshot if detail reload fails transiently.
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingFresh(false)
      })
    return () => controller.abort()
  }, [template])

  function insertPlaceholder(token: string) {
    if (activeField === "subject") {
      setSubjectTemplate((current) => `${current}${token}`)
      return
    }
    if (activeField === "text") {
      setBodyText((current) => `${current}${token}`)
      return
    }
    setBodyHtml((current) => `${current}${token}`)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError("")

    const trimmedName = name.trim()
    const trimmedSubject = subjectTemplate.trim()
    if (!trimmedName || !trimmedSubject) {
      setError("Template name and email subject are required.")
      return
    }

    setSaving(true)
    try {
      if (template) {
        await onUpdate(template.templateId, {
          name: trimmedName,
          subjectTemplate: trimmedSubject,
          bodyHtml,
          bodyText,
        })
      } else {
        await onCreate({
          name: trimmedName,
          subjectTemplate: trimmedSubject,
          bodyHtml: bodyHtml.trim() ? bodyHtml : undefined,
          bodyText: bodyText.trim() ? bodyText : undefined,
        })
      }
      onClose()
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not save template.",
      )
    } finally {
      setSaving(false)
    }
  }

  const renderedSubject = renderTemplateString(
    subjectTemplate || "Subject preview",
  )
  const effectiveHtml = sanitizePreviewHtml(
    renderTemplateString(bodyHtml || "<p><em>No HTML content yet.</em></p>"),
  )
  const effectiveText = renderTemplateString(
    bodyText.trim() ||
      stripHtmlToText(bodyHtml) ||
      "No plain-text content yet.",
  )
  const srcDoc = `<!doctype html><html><body style="font-family:Inter,system-ui,sans-serif;padding:16px;margin:0;color:#282631;font-size:14px;line-height:1.5;">${effectiveHtml}</body></html>`

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <section
        aria-labelledby="template-editor-title"
        aria-modal="true"
        className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
        role="dialog"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#ECEAEF] pb-4">
          <div>
            <h2
              className="text-lg font-semibold text-[#302D37]"
              id="template-editor-title"
            >
              {isEditing ? "Edit template" : "Create template"}
            </h2>
            <p className="mt-1 text-xs text-[#625E6B]">
              Supports HTML and plain-text bodies with{" "}
              <span className="font-mono">{"{{variable}}"}</span> placeholders.
              {loadingFresh && " Loading latest copy…"}
            </p>
          </div>
          <button
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-[#625E6B] hover:bg-[#F0EFF2]"
            disabled={saving}
            onClick={onClose}
            type="button"
          >
            <Icon name="x" size={18} />
          </button>
        </div>

        <form className="mt-5 grid gap-6 lg:grid-cols-[1.1fr_0.9fr]" onSubmit={submit}>
          <div className="space-y-4">
            <label className="block text-xs font-semibold text-[#403D48]">
              Template name
              <input
                className="field mt-1.5"
                maxLength={150}
                onChange={(event) => setName(event.target.value)}
                placeholder="e.g. Monthly Customer Roundup"
                required
                value={name}
              />
            </label>

            <label className="block text-xs font-semibold text-[#403D48]">
              Subject line template
              <input
                className="field mt-1.5"
                maxLength={255}
                onChange={(event) => setSubjectTemplate(event.target.value)}
                onFocus={() => setActiveField("subject")}
                placeholder="e.g. Hi {{first_name}}, your monthly updates"
                required
                value={subjectTemplate}
              />
            </label>

            <div>
              <p className="text-[11px] font-medium text-[#625E6B]">
                Insert variable into active field ({activeField}):
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {TEMPLATE_PLACEHOLDERS.map((token) => (
                  <button
                    className="rounded-md border border-[#E1DFE5] bg-[#FAF9FB] px-2 py-1 font-mono text-[11px] text-[#373440] hover:border-[#EF4444]"
                    key={token}
                    onClick={() => insertPlaceholder(token)}
                    type="button"
                  >
                    {token}
                  </button>
                ))}
              </div>
            </div>

            <label className="block text-xs font-semibold text-[#403D48]">
              HTML body
              <textarea
                className="field mt-1.5 min-h-[120px] py-2.5 font-mono text-xs"
                onChange={(event) => setBodyHtml(event.target.value)}
                onFocus={() => setActiveField("html")}
                placeholder="<p>Hello {{first_name}},</p>"
                value={bodyHtml}
              />
            </label>

            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#403D48]">
                  Plain text body
                </span>
                <button
                  className="text-[11px] font-semibold text-[#B91C1C] hover:underline"
                  onClick={() => setBodyText(stripHtmlToText(bodyHtml))}
                  type="button"
                >
                  Generate plain text from HTML
                </button>
              </div>
              <textarea
                aria-label="Plain text body"
                className="field mt-1.5 min-h-[96px] py-2.5 font-mono text-xs"
                onChange={(event) => setBodyText(event.target.value)}
                onFocus={() => setActiveField("text")}
                placeholder="Hello {{first_name}}, you hold {{points}} loyalty points."
                value={bodyText}
              />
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
              <Button disabled={saving} onClick={onClose} variant="secondary">
                Cancel
              </Button>
              <Button disabled={saving} type="submit">
                {saving
                  ? "Saving…"
                  : isEditing
                    ? "Save changes"
                    : "Create template"}
              </Button>
            </div>
          </div>

          <aside className="rounded-xl border border-[#ECEAEF] bg-[#FAF9FB] p-4">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#302D37]">
                Live preview
              </p>
              <div className="flex rounded-lg bg-[#F0EFF2] p-0.5 text-[11px] font-semibold">
                <button
                  className={`rounded-md px-2.5 py-1 ${
                    previewMode === "html"
                      ? "bg-white text-[#302D37] shadow-sm"
                      : "text-[#625E6B]"
                  }`}
                  onClick={() => setPreviewMode("html")}
                  type="button"
                >
                  HTML
                </button>
                <button
                  className={`rounded-md px-2.5 py-1 ${
                    previewMode === "text"
                      ? "bg-white text-[#302D37] shadow-sm"
                      : "text-[#625E6B]"
                  }`}
                  onClick={() => setPreviewMode("text")}
                  type="button"
                >
                  Plain text
                </button>
              </div>
            </div>

            <p className="mt-2 text-[11px] text-[#625E6B]">
              Sample customer: {SAMPLE_CUSTOMER_CONTEXT.first_name} (
              {SAMPLE_CUSTOMER_CONTEXT.tier}, {SAMPLE_CUSTOMER_CONTEXT.points}{" "}
              pts)
            </p>

            <div className="mt-3 rounded-lg border border-[#ECEAEF] bg-white px-3 py-2">
              <p className="text-[10px] font-bold uppercase tracking-[0.06em] text-[#625E6B]">
                Subject
              </p>
              <p className="mt-1 text-xs font-semibold text-[#302D37]">
                {renderedSubject}
              </p>
            </div>

            <div className="mt-3">
              {previewMode === "html" ? (
                <iframe
                  className="h-[240px] w-full rounded-xl border border-[#ECEAEF] bg-white"
                  sandbox=""
                  srcDoc={srcDoc}
                  title="HTML template preview"
                />
              ) : (
                <pre className="h-[240px] overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-[#ECEAEF] bg-white p-3.5 font-sans text-xs leading-5 text-[#373440]">
                  {effectiveText}
                </pre>
              )}
            </div>
          </aside>
        </form>
      </section>
    </div>
  )
}
