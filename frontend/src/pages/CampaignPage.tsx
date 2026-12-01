import { useEffect, useState } from "react"
import { AudienceStep } from "@/components/campaign/AudienceStep"
import { CampaignFooter } from "@/components/campaign/CampaignFooter"
import { CampaignHeader } from "@/components/campaign/CampaignHeader"
import { CampaignsListView } from "@/components/campaign/CampaignsListView"
import { ReviewStep } from "@/components/campaign/ReviewStep"
import { SentConfirmation } from "@/components/campaign/SentConfirmation"
import { SetupStep } from "@/components/campaign/SetupStep"
import { Stepper } from "@/components/campaign/Stepper"
import { TemplateStep } from "@/components/campaign/TemplateStep"
import { REVIEW_STEP } from "@/data/campaignSteps"
import { type CampaignDraft } from "@/hooks/useCampaignDraft"
import { type Campaign, type CampaignStatus } from "@/lib/api"
import { type SendMode, type WorkspaceSettings } from "@/types"
import {
  getDefaultScheduleDateTime,
  localDateTimeToUtcIso,
  validateScheduleLeadTime,
} from "@/utils/dates"

export type CampaignPageMode = "list" | "wizard"

export function CampaignPage({
  draft,
  darkMode,
  mode,
  initialStatusFilter = "",
  onModeChange,
  onOpenMenu,
  onOpenSettings,
  onManageTemplates,
  onToggleTheme,
  settings,
}: {
  draft: CampaignDraft
  darkMode: boolean
  mode: CampaignPageMode
  initialStatusFilter?: "" | CampaignStatus
  onModeChange: (mode: CampaignPageMode) => void
  onOpenMenu?: () => void
  onOpenSettings: () => void
  onManageTemplates: () => void
  onToggleTheme: () => void
  settings: WorkspaceSettings
}) {
  const [step, setStep] = useState(0)
  const [sendMode, setSendMode] = useState<SendMode>("later")
  const [confirmSendNow, setConfirmSendNow] = useState(false)
  const [scheduleDate, setScheduleDate] = useState(
    () => getDefaultScheduleDateTime(30).date,
  )
  const [scheduleTime, setScheduleTime] = useState(
    () => getDefaultScheduleDateTime(30).time,
  )
  const [submitted, setSubmitted] = useState(false)

  // Clear stale confirmation if leaving wizard back to list.
  useEffect(() => {
    if (mode === "list") {
      setSubmitted(false)
      setStep(0)
      setConfirmSendNow(false)
    }
  }, [mode])

  // Ensure a valid default future date/time whenever switching to schedule mode.
  useEffect(() => {
    if (sendMode === "later" && (!scheduleDate || !scheduleTime)) {
      const defaults = getDefaultScheduleDateTime(30)
      setScheduleDate(defaults.date)
      setScheduleTime(defaults.time)
    }
  }, [sendMode, scheduleDate, scheduleTime])

  if (mode === "list") {
    return (
      <CampaignsListView
        initialStatus={initialStatusFilter}
        onEditDraft={(existing: Campaign) => {
          draft.loadExistingDraft(existing)
          const defaults = getDefaultScheduleDateTime(30)
          setScheduleDate(defaults.date)
          setScheduleTime(defaults.time)
          setStep(1)
          setSubmitted(false)
          setConfirmSendNow(false)
          onModeChange("wizard")
        }}
        onNewCampaign={() => {
          draft.startNewDraft()
          const defaults = getDefaultScheduleDateTime(30)
          setScheduleDate(defaults.date)
          setScheduleTime(defaults.time)
          setStep(0)
          setSubmitted(false)
          setConfirmSendNow(false)
          onModeChange("wizard")
        }}
      />
    )
  }

  const selectedTemplate = draft.templates.find(
    (template) => template.templateId === draft.templateId,
  )
  const selectedSegment = draft.segments.find(
    (segment) => segment.segmentId === draft.segmentId,
  )
  const recipients = draft.preview?.netAudience ?? 0

  const canContinue =
    step === 0
      ? Boolean(draft.templateId)
      : step === 1
        ? Boolean(draft.campaignName.trim() && draft.templateId)
        : step === 2
          ? Boolean(draft.segmentId && draft.campaignName.trim() && draft.templateId)
          : true

  let scheduleValid = true
  if (sendMode === "later") {
    try {
      const utcIso = localDateTimeToUtcIso(scheduleDate, scheduleTime)
      scheduleValid = validateScheduleLeadTime(utcIso) === null
    } catch {
      scheduleValid = false
    }
  }

  const canSend =
    draft.hasCompleteFields &&
    (sendMode === "later" ? scheduleValid : confirmSendNow)

  async function continueWizard() {
    if (step + 1 === REVIEW_STEP) {
      const saved = await draft.saveDraft()
      if (!saved) return
    }
    setStep((current) => Math.min(REVIEW_STEP, current + 1))
  }

  async function submitCampaign() {
    const result =
      sendMode === "later"
        ? await draft.schedule(scheduleDate, scheduleTime)
        : await draft.sendNow()

    if (result) setSubmitted(true)
  }

  async function saveAndExit() {
    if (draft.hasCompleteFields) {
      const saved = await draft.saveDraft()
      if (!saved) return
    }
    onModeChange("list")
  }

  if (submitted && draft.campaign) {
    return (
      <SentConfirmation
        campaign={draft.campaign}
        campaignName={draft.campaignName}
        darkMode={darkMode}
        onCancel={draft.cancelScheduled}
        onCreateAnother={() => {
          draft.startNewDraft()
          const defaults = getDefaultScheduleDateTime(30)
          setScheduleDate(defaults.date)
          setScheduleTime(defaults.time)
          setSubmitted(false)
          setConfirmSendNow(false)
          setStep(0)
        }}
        onToggleTheme={onToggleTheme}
        onViewAllCampaigns={() => {
          setSubmitted(false)
          onModeChange("list")
        }}
        recipients={recipients}
      />
    )
  }

  return (
    <div className="flex min-h-screen flex-col">
      <CampaignHeader
        busy={draft.busy}
        darkMode={darkMode}
        hasCompleteFields={draft.hasCompleteFields}
        isEditingExisting={Boolean(draft.campaign)}
        isPersisted={Boolean(draft.campaign)}
        onBackToList={() => onModeChange("list")}
        onOpenMenu={onOpenMenu}
        onOpenSettings={onOpenSettings}
        onSaveAndExit={() => void saveAndExit()}
        onToggleTheme={onToggleTheme}
      />
      <Stepper setStep={setStep} step={step} />

      <main className="mx-auto w-full max-w-[1114px] flex-1 px-5 py-8 sm:px-8 sm:py-10">
        {draft.loadError && (
          <p
            className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-700"
            role="alert"
          >
            {draft.loadError}
          </p>
        )}
        {draft.error && (
          <p
            className="mb-5 rounded-xl bg-red-50 p-4 text-sm text-red-700"
            role="alert"
          >
            {draft.error}
          </p>
        )}

        {step === 0 && (
          <TemplateStep
            onManageTemplates={onManageTemplates}
            selected={draft.templateId}
            setSelected={draft.setTemplateId}
            templates={draft.templates}
          />
        )}
        {step === 1 && (
          <SetupStep
            name={draft.campaignName}
            onChangeTemplate={() => setStep(0)}
            onEditTemplates={onManageTemplates}
            onOpenSettings={onOpenSettings}
            setName={draft.setCampaignName}
            settings={settings}
            template={selectedTemplate}
          />
        )}
        {step === 2 && (
          <AudienceStep
            onCreateSegment={draft.createSegment}
            onSelect={draft.setSegmentId}
            preview={draft.preview}
            segments={draft.segments}
            selected={draft.segmentId}
          />
        )}
        {step === REVIEW_STEP && (
          <ReviewStep
            campaignName={draft.campaignName}
            confirmSendNow={confirmSendNow}
            recipients={recipients}
            scheduleDate={scheduleDate}
            scheduleTime={scheduleTime}
            segment={selectedSegment}
            sendMode={sendMode}
            setConfirmSendNow={setConfirmSendNow}
            setScheduleDate={setScheduleDate}
            setScheduleTime={setScheduleTime}
            setSendMode={setSendMode}
            template={selectedTemplate}
          />
        )}
      </main>

      <CampaignFooter
        busy={draft.busy}
        canContinue={canContinue}
        canSend={canSend}
        onBack={() => {
          if (step === 0) {
            onModeChange("list")
            return
          }
          setStep((current) => Math.max(0, current - 1))
        }}
        onNext={() => void continueWizard()}
        onSend={() => void submitCampaign()}
        sendMode={sendMode}
        step={step}
      />
    </div>
  )
}
