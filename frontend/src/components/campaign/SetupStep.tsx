import { Button } from "@/components/ui/Button"
import { Icon } from "@/components/ui/Icon"
import { type ApiTemplate } from "@/lib/api"
import { type WorkspaceSettings } from "@/types"
import {
  renderTemplateString,
  stripHtmlToText,
} from "@/utils/templatePreview"

export function SetupStep({
  name,
  setName,
  template,
  settings,
  onChangeTemplate,
  onEditTemplates,
  onOpenSettings,
}: {
  name: string
  setName: (value: string) => void
  template: ApiTemplate | undefined
  settings: WorkspaceSettings
  onChangeTemplate: () => void
  onEditTemplates?: () => void
  onOpenSettings: () => void
}) {
  const renderedSubject = template
    ? renderTemplateString(template.subjectTemplate)
    : ""
  const rawBody =
    template?.bodyText?.trim() || stripHtmlToText(template?.bodyHtml ?? "")
  const renderedBody = rawBody ? renderTemplateString(rawBody) : ""

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <section className="rounded-2xl border border-[#E5E3E9] bg-white p-6 sm:p-8">
          <div className="mb-6">
            <h2 className="text-xl font-semibold tracking-[-0.025em] text-[#282631]">
              Campaign details
            </h2>
            <p className="mt-1.5 text-sm text-[#625E6B]">
              Name your campaign and verify the linked template content before
              selecting your audience.
            </p>
          </div>

          <label className="block">
            <span className="mb-2 block text-[13px] font-semibold text-[#403D48]">
              Campaign name
            </span>
            <input
              className="field"
              maxLength={150}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. Spring product announcement"
              required
              value={name}
            />
            <span className="mt-1.5 block text-xs text-[#625E6B]">
              Required (1–150 characters). Stored on the campaign record.
            </span>
          </label>
        </section>

        <section className="rounded-2xl border border-[#E5E3E9] bg-white p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#ECEAEF] pb-4">
            <div>
              <h3 className="text-sm font-semibold text-[#302D37]">
                Linked template preview
              </h3>
              <p className="mt-0.5 text-xs text-[#625E6B]">
                Email subject and body come directly from the selected template
                (sample values shown for{" "}
                <span className="font-mono">{"{{variables}}"}</span>).
              </p>
            </div>
            <div className="flex gap-2">
              <Button onClick={onChangeTemplate} variant="secondary">
                Change template
              </Button>
              {onEditTemplates && (
                <Button onClick={onEditTemplates} variant="ghost">
                  <Icon name="edit" size={14} /> Edit in Templates
                </Button>
              )}
            </div>
          </div>

          {template ? (
            <div className="mt-4 space-y-3 text-xs">
              <div>
                <p className="font-semibold text-[#403D48]">Template</p>
                <p className="mt-0.5 text-[#302D37]">{template.name}</p>
              </div>
              <div>
                <p className="font-semibold text-[#403D48]">
                  Rendered subject preview
                </p>
                <p className="mt-1 rounded-lg bg-[#FAF9FB] px-3 py-2 font-medium text-[#302D37]">
                  {renderedSubject}
                </p>
              </div>
              <div>
                <p className="font-semibold text-[#403D48]">Body preview</p>
                <p className="mt-1 whitespace-pre-wrap rounded-lg bg-[#FAF9FB] px-3 py-2.5 leading-5 text-[#625E6B]">
                  {renderedBody || "No plain-text or HTML body defined."}
                </p>
              </div>
            </div>
          ) : (
            <p className="mt-4 text-xs text-[#625E6B]">
              No template selected yet. Choose one in Step 1.
            </p>
          )}
        </section>
      </div>

      <aside className="space-y-4">
        <div className="rounded-2xl border border-[#E5E3E9] bg-white p-5">
          <p className="text-[13px] font-semibold text-[#302D37]">
            Workspace sender info
          </p>
          <p className="mt-1 text-xs leading-5 text-[#625E6B]">
            Sending identity is configured at the platform SES sender level; your
            local workspace display defaults are:
          </p>
          <dl className="mt-3 space-y-2 text-xs">
            <div>
              <dt className="text-[#625E6B]">Default sender name</dt>
              <dd className="font-medium text-[#302D37]">
                {settings.senderName || "Not set"}
              </dd>
            </div>
            <div>
              <dt className="text-[#625E6B]">Reply-to address</dt>
              <dd className="font-medium text-[#302D37]">
                {settings.replyTo || "Not set"}
              </dd>
            </div>
          </dl>
          <Button
            className="mt-4 w-full"
            onClick={onOpenSettings}
            variant="secondary"
          >
            <Icon name="settings" size={14} /> Workspace settings
          </Button>
        </div>

        <div className="rounded-2xl bg-[#FEF2F2] p-5">
          <div className="flex size-9 items-center justify-center rounded-[10px] bg-white text-[#DC2626] shadow-sm">
            <Icon name="sparkles" size={17} />
          </div>
          <p className="mt-4 text-[13px] font-semibold text-[#DC2626]">
            Personalization
          </p>
          <p className="mt-1.5 text-xs leading-5 text-[#8B5A5A]">
            Templates support customer placeholders such as{" "}
            <span className="font-mono">{"{{first_name}}"}</span> and{" "}
            <span className="font-mono">{"{{points}}"}</span> evaluated at
            dispatch time.
          </p>
        </div>
      </aside>
    </div>
  )
}
