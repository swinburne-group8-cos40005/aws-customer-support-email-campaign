import { useState } from "react"
import { TemplateEditorModal } from "@/components/templates/TemplateEditorModal"
import { Button } from "@/components/ui/Button"
import { EmptyState } from "@/components/ui/EmptyState"
import { Icon } from "@/components/ui/Icon"
import { PageIntro } from "@/components/ui/PageIntro"
import { CardGridSkeleton } from "@/components/ui/Skeleton"
import { useToast } from "@/components/ui/Toast"
import {
  type ApiTemplate,
  type CreateTemplateBody,
  type UpdateTemplateBody,
} from "@/lib/api"
import { formatDateTime } from "@/utils/format"
import { stripHtmlToText } from "@/utils/templatePreview"

export function TemplatesPage({
  templates,
  selected,
  loading,
  onSelect,
  onUseTemplate,
  onReload,
  onCreate,
  onUpdate,
  onDelete,
}: {
  templates: ApiTemplate[]
  selected: string
  loading?: boolean
  onSelect: (id: string) => void
  onUseTemplate: (id: string) => void
  onReload: () => Promise<void>
  onCreate: (body: CreateTemplateBody) => Promise<ApiTemplate>
  onUpdate: (id: string, body: UpdateTemplateBody) => Promise<ApiTemplate>
  onDelete: (id: string) => Promise<void>
}) {
  const { notify } = useToast()
  const [search, setSearch] = useState("")
  const [editorTarget, setEditorTarget] = useState<
    "new" | ApiTemplate | null
  >(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState("")

  const visible = templates.filter((template) =>
    `${template.name} ${template.subjectTemplate}`
      .toLowerCase()
      .includes(search.toLowerCase()),
  )
  const hasSelectedTemplate = templates.some(
    (template) => template.templateId === selected,
  )

  async function handleDelete(id: string) {
    setDeletingId(id)
    setActionError("")
    try {
      await onDelete(id)
      notify({ title: "Template deleted" })
      setConfirmDeleteId(null)
    } catch (cause) {
      setActionError(
        cause instanceof Error
          ? cause.message
          : "Could not delete this template.",
      )
      setConfirmDeleteId(null)
    } finally {
      setDeletingId(null)
    }
  }

  async function handleCreate(body: CreateTemplateBody): Promise<ApiTemplate> {
    const created = await onCreate(body)
    notify({ title: "Template created", description: created.name })
    return created
  }

  async function handleUpdate(
    id: string,
    body: UpdateTemplateBody,
  ): Promise<ApiTemplate> {
    const updated = await onUpdate(id, body)
    notify({ title: "Template updated", description: updated.name })
    return updated
  }

  return (
    <main className="mx-auto max-w-[1060px] px-5 py-8 sm:px-8 sm:py-10">
      <PageIntro
        action={
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void onReload()} variant="secondary">
              <Icon name="refresh" size={15} /> Refresh
            </Button>
            <Button
              disabled={!hasSelectedTemplate}
              onClick={() => onUseTemplate(selected)}
              variant="secondary"
            >
              Use selected <Icon name="arrow-right" size={15} />
            </Button>
            <Button
              onClick={() => {
                setActionError("")
                setEditorTarget("new")
              }}
            >
              <Icon name="plus" size={15} /> New template
            </Button>
          </div>
        }
        description="Create, edit, preview, and reuse HTML and plain-text email templates."
        eyebrow="Library"
        title="Templates"
      />

      <div className="mt-7 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full max-w-[320px]">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#625E6B]">
            <Icon name="search" size={16} />
          </span>
          <input
            aria-label="Search templates"
            className="field pl-9"
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search templates"
            value={search}
          />
        </div>
        <p className="text-xs text-[#625E6B]">
          {templates.length} {templates.length === 1 ? "template" : "templates"}
        </p>
      </div>

      {actionError && (
        <div
          className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-[#F3A5A5] bg-[#FEF2F2] px-4 py-3 text-xs text-[#B91C1C]"
          role="alert"
        >
          <span>{actionError}</span>
          <button
            className="font-semibold underline"
            onClick={() => setActionError("")}
            type="button"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading && templates.length === 0 ? (
        <div>
          <p className="sr-only">Loading templates…</p>
          <CardGridSkeleton />
        </div>
      ) : visible.length > 0 ? (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((template) => {
            const isSelected = selected === template.templateId
            const isConfirming = confirmDeleteId === template.templateId
            const isDeleting = deletingId === template.templateId
            const snippet =
              template.bodyText?.trim() ||
              stripHtmlToText(template.bodyHtml ?? "") ||
              "No body preview"

            return (
              <article
                className={`flex flex-col rounded-xl border bg-white p-5 transition ${
                  isSelected
                    ? "border-[#EF4444] ring-2 ring-[#EF4444]/15"
                    : "border-[#E3E1E7]"
                }`}
                key={template.templateId}
              >
                <button
                  aria-pressed={isSelected}
                  className="text-left"
                  onClick={() => onSelect(template.templateId)}
                  type="button"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold text-[#33313E]">
                      {template.name}
                    </p>
                    <span
                      className={`flex size-5 shrink-0 items-center justify-center rounded-full border ${
                        isSelected
                          ? "border-[#DC2626] bg-[#DC2626] text-white"
                          : "border-[#D4D1D9]"
                      }`}
                    >
                      {isSelected && <Icon name="check" size={12} />}
                    </span>
                  </div>
                  <p className="mt-2 text-xs font-medium text-[#403D48]">
                    {template.subjectTemplate}
                  </p>
                  <p className="mt-2 line-clamp-2 text-xs leading-5 text-[#625E6B]">
                    {snippet}
                  </p>
                </button>

                <div className="mt-4 flex flex-wrap items-center gap-1.5">
                  {template.bodyHtml && (
                    <span className="rounded-full bg-[#F0EFF2] px-2 py-0.5 text-[10px] font-semibold text-[#625E6B]">
                      HTML
                    </span>
                  )}
                  {template.bodyText && (
                    <span className="rounded-full bg-[#F0EFF2] px-2 py-0.5 text-[10px] font-semibold text-[#625E6B]">
                      Text
                    </span>
                  )}
                  {template.updatedAt && (
                    <span className="ml-auto text-[10px] text-[#625E6B]">
                      {formatDateTime(template.updatedAt)}
                    </span>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#ECEAEF] pt-3">
                  <Button
                    onClick={() => {
                      setActionError("")
                      setEditorTarget(template)
                    }}
                    variant="secondary"
                  >
                    <Icon name="edit" size={13} /> Edit
                  </Button>
                  <Button
                    onClick={() => onUseTemplate(template.templateId)}
                    variant="ghost"
                  >
                    Use
                  </Button>

                  {!isConfirming ? (
                    <button
                      aria-label={`Delete ${template.name}`}
                      className="ml-auto rounded-lg p-2 text-[#625E6B] hover:bg-[#FEE2E2] hover:text-[#B91C1C]"
                      onClick={() => {
                        setActionError("")
                        setConfirmDeleteId(template.templateId)
                      }}
                      title="Delete template"
                      type="button"
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  ) : (
                    <div className="ml-auto flex items-center gap-1.5">
                      <button
                        className="rounded-md px-2 py-1 text-[11px] font-semibold text-[#625E6B] hover:bg-[#F0EFF2]"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(null)}
                        type="button"
                      >
                        Cancel
                      </button>
                      <button
                        className="rounded-md bg-[#DC2626] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#B91C1C] disabled:opacity-60"
                        disabled={isDeleting}
                        onClick={() => void handleDelete(template.templateId)}
                        type="button"
                      >
                        {isDeleting ? "Deleting…" : "Confirm"}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            )
          })}
        </div>
      ) : (
        <EmptyState
          action={
            templates.length === 0 ? (
              <Button
                onClick={() => {
                  setActionError("")
                  setEditorTarget("new")
                }}
              >
                <Icon name="plus" size={15} /> Create your first template
              </Button>
            ) : undefined
          }
          description={
            templates.length === 0
              ? "Write an HTML and/or plain-text email once, then reuse it in every campaign."
              : "Try a different name or subject line."
          }
          icon={templates.length === 0 ? "layers" : "search"}
          title={
            templates.length === 0
              ? "No templates yet"
              : "No templates match this search"
          }
        />
      )}

      {editorTarget !== null && (
        <TemplateEditorModal
          onClose={() => setEditorTarget(null)}
          onCreate={handleCreate}
          onUpdate={handleUpdate}
          template={editorTarget === "new" ? null : editorTarget}
        />
      )}
    </main>
  )
}
