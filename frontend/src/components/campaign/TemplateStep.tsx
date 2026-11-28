import { useMemo, useState } from "react"
import { Button } from "@/components/ui/Button"
import { Icon } from "@/components/ui/Icon"
import { type ApiTemplate } from "@/lib/api"
import { stripHtmlToText } from "@/utils/templatePreview"

export function TemplateStep({
  templates,
  selected,
  setSelected,
  onManageTemplates,
}: {
  templates: ApiTemplate[]
  selected: string
  setSelected: (id: string) => void
  onManageTemplates?: () => void
}) {
  const [search, setSearch] = useState("")

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return templates
    return templates.filter((item) =>
      `${item.name} ${item.subjectTemplate}`.toLowerCase().includes(query),
    )
  }, [templates, search])

  return (
    <section>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-xl font-semibold text-[#282631]">
            Choose a starting point
          </h2>
          <p className="mt-1 text-sm text-[#625E6B]">
            Select an email template saved in your library.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-[240px]">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#625E6B]">
              <Icon name="search" size={15} />
            </span>
            <input
              aria-label="Search templates"
              className="field h-9 pl-9"
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search templates"
              value={search}
            />
          </div>
          {onManageTemplates && (
            <Button onClick={onManageTemplates} variant="secondary">
              <Icon name="layers" size={15} /> Manage templates
            </Button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="mt-6 text-sm text-[#625E6B]">
          {templates.length === 0
            ? "No templates are available yet. Create one in Templates first."
            : "No templates match your search."}
        </p>
      ) : (
        <div className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((template) => {
            const isSelected = selected === template.templateId
            const snippet =
              template.bodyText?.trim() ||
              stripHtmlToText(template.bodyHtml ?? "") ||
              "No preview body"

            return (
              <button
                aria-pressed={isSelected}
                className={`rounded-xl border bg-white p-5 text-left transition hover:shadow-[0_10px_28px_rgba(39,35,54,.07)] ${
                  isSelected
                    ? "border-[#EF4444] ring-2 ring-[#EF4444]/15"
                    : "border-[#E3E1E7]"
                }`}
                key={template.templateId}
                onClick={() => setSelected(template.templateId)}
                type="button"
              >
                <span className="flex items-center justify-between gap-3">
                  <span className="font-semibold text-[#33313E]">
                    {template.name}
                  </span>
                  {isSelected && (
                    <span className="flex size-5 items-center justify-center rounded-full bg-[#DC2626] text-white">
                      <Icon name="check" size={12} />
                    </span>
                  )}
                </span>
                <span className="mt-2 block text-xs font-medium text-[#403D48]">
                  {template.subjectTemplate}
                </span>
                <span className="mt-2 line-clamp-2 block text-xs text-[#625E6B]">
                  {snippet}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </section>
  )
}
