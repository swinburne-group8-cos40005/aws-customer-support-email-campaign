import { useCallback, useEffect, useState } from "react"
import {
  campaignApi,
  type ApiSegment,
  type ApiTemplate,
  type Campaign,
  type CreateSegmentBody,
  type CreateTemplateBody,
  type SegmentPreview,
  type UpdateTemplateBody,
} from "@/lib/api"
import { localDateTimeToUtcIso, validateScheduleLeadTime } from "@/utils/dates"

export function useCampaignDraft() {
  const [templates, setTemplates] = useState<ApiTemplate[]>([])
  const [segments, setSegments] = useState<ApiSegment[]>([])
  const [templateId, setTemplateId] = useState("")
  const [segmentId, setSegmentId] = useState("")
  const [campaignName, setCampaignName] = useState("")
  const [campaign, setCampaign] = useState<Campaign | null>(null)
  const [preview, setPreview] = useState<SegmentPreview | null>(null)
  const [loadingCatalog, setLoadingCatalog] = useState(true)
  const [loadError, setLoadError] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  const loadCatalog = useCallback(async (signal?: AbortSignal) => {
    setLoadingCatalog(true)
    setLoadError("")
    try {
      const [loadedTemplates, loadedSegments] = await Promise.all([
        campaignApi.templates(signal),
        campaignApi.segments(signal),
      ])
      if (signal?.aborted) return
      setTemplates(loadedTemplates)
      setSegments(loadedSegments)
      setTemplateId((current) =>
        current && loadedTemplates.some((item) => item.templateId === current)
          ? current
          : loadedTemplates[0]?.templateId ?? "",
      )
    } catch (cause: unknown) {
      if (signal?.aborted) return
      setLoadError(
        cause instanceof Error ? cause.message : "Could not load workspace data.",
      )
    } finally {
      if (!signal?.aborted) {
        setLoadingCatalog(false)
      }
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void loadCatalog(controller.signal)
    return () => controller.abort()
  }, [loadCatalog])

  useEffect(() => {
    const controller = new AbortController()
    setPreview(null)
    if (!segmentId) return () => controller.abort()

    campaignApi
      .previewSegment(segmentId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setPreview(result)
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Could not preview this segment.",
          )
        }
      })

    return () => controller.abort()
  }, [segmentId])

  async function createTemplate(body: CreateTemplateBody): Promise<ApiTemplate> {
    const created = await campaignApi.createTemplate(body)
    setTemplates((current) => [created, ...current])
    setTemplateId((current) => current || created.templateId)
    return created
  }

  async function updateTemplate(
    id: string,
    body: UpdateTemplateBody,
  ): Promise<ApiTemplate> {
    const updated = await campaignApi.updateTemplate(id, body)
    setTemplates((current) =>
      current.map((item) => (item.templateId === id ? updated : item)),
    )
    return updated
  }

  async function deleteTemplate(id: string): Promise<void> {
    await campaignApi.deleteTemplate(id)
    setTemplates((current) => {
      const next = current.filter((item) => item.templateId !== id)
      setTemplateId((selected) =>
        selected === id ? next[0]?.templateId ?? "" : selected,
      )
      return next
    })
  }

  async function createSegment(body: CreateSegmentBody): Promise<ApiSegment> {
    const segment = await campaignApi.createSegment(body)
    setSegments((current) => [segment, ...current])
    return segment
  }

  const startNewDraft = useCallback(
    (presetTemplateId?: string) => {
      setCampaign(null)
      setCampaignName("")
      setSegmentId("")
      setPreview(null)
      setError("")
      setTemplateId((current) =>
        presetTemplateId ?? current ?? templates[0]?.templateId ?? "",
      )
    },
    [templates],
  )

  const loadExistingDraft = useCallback((existing: Campaign) => {
    setCampaign(existing)
    setCampaignName(existing.name)
    setTemplateId(existing.templateId)
    setSegmentId(existing.segmentId)
    setError("")
  }, [])

  const body = (): { name: string; templateId: string; segmentId: string } => {
    if (!campaignName.trim() || !templateId || !segmentId) {
      throw new Error("Campaign name, template, and audience are required.")
    }
    return { name: campaignName.trim(), templateId, segmentId }
  }

  async function persistDraft(): Promise<Campaign> {
    const payload = body()
    const saved =
      campaign && campaign.status === "draft"
        ? await campaignApi.updateDraft(campaign.campaignId, payload)
        : await campaignApi.createDraft(payload)
    setCampaign(saved)
    return saved
  }

  async function run<T>(action: () => Promise<T>): Promise<T | null> {
    setBusy(true)
    setError("")
    try {
      return await action()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The request failed.")
      return null
    } finally {
      setBusy(false)
    }
  }

  return {
    templates,
    segments,
    loadingCatalog,
    reloadCatalog: () => loadCatalog(),
    createTemplate,
    updateTemplate,
    deleteTemplate,
    createSegment,
    templateId,
    setTemplateId,
    segmentId,
    setSegmentId,
    campaignName,
    setCampaignName,
    campaign,
    preview,
    loadError,
    error,
    clearError: () => setError(""),
    busy,
    hasCompleteFields: Boolean(
      campaignName.trim() && templateId && segmentId,
    ),
    startNewDraft,
    loadExistingDraft,

    saveDraft: () => run(persistDraft),

    schedule: (date: string, time: string) =>
      run(async () => {
        const scheduledAt = localDateTimeToUtcIso(date, time)
        const leadError = validateScheduleLeadTime(scheduledAt)
        if (leadError) {
          throw new Error(leadError)
        }
        const draft = await persistDraft()
        const result = await campaignApi.schedule(draft.campaignId, scheduledAt)
        setCampaign(result)
        return result
      }),

    sendNow: () =>
      run(async () => {
        const draft = await persistDraft()
        const result = await campaignApi.sendNow(draft.campaignId)
        setCampaign(result)
        return result
      }),

    cancelScheduled: () =>
      campaign
        ? run(async () => {
            const result = await campaignApi.cancel(campaign.campaignId)
            setCampaign(result)
            return result
          })
        : Promise.resolve(null),
  }
}

export type CampaignDraft = ReturnType<typeof useCampaignDraft>
