import { useState } from "react"
import { Button } from "@/components/ui/Button"
import { ThemeToggle } from "@/components/ui/ThemeToggle"
import { type Campaign } from "@/lib/api"
import { formatDateTime } from "@/utils/format"

export function SentConfirmation({
  campaign,
  campaignName,
  recipients,
  darkMode,
  onToggleTheme,
  onCancel,
  onCreateAnother,
  onViewAllCampaigns,
}: {
  campaign: Campaign
  campaignName: string
  recipients: number
  darkMode: boolean
  onToggleTheme: () => void
  onCancel: () => Promise<Campaign | null>
  onCreateAnother: () => void
  onViewAllCampaigns: () => void
}) {
  const [cancelling, setCancelling] = useState(false)
  const [error, setError] = useState("")

  async function cancelCampaign() {
    setCancelling(true)
    setError("")
    const result = await onCancel()
    if (!result) setError("Could not cancel this campaign.")
    setCancelling(false)
  }

  const statusText: Record<Campaign["status"], string> = {
    draft: "Draft",
    scheduled: "Your campaign is scheduled",
    sending: "Your campaign is being sent",
    completed: "Your campaign has been sent",
    failed: "Campaign sending failed",
    cancelled: "Your campaign was cancelled",
  }

  return (
    <>
      <div className="absolute right-6 top-5 z-20">
        <ThemeToggle darkMode={darkMode} onToggle={onToggleTheme} />
      </div>
      <main className="flex min-h-screen items-center justify-center px-5">
        <div className="max-w-[540px] rounded-2xl border border-[#E3E1E7] bg-white p-8 text-center">
          <h1 className="text-[28px] font-semibold text-[#292631]">
            {statusText[campaign.status]}
          </h1>
          <p className="mt-3 text-sm leading-6 text-[#625E6B]">
            “{campaignName}” — status:{" "}
            <strong className="capitalize">{campaign.status}</strong>. Estimated
            recipients: {recipients.toLocaleString()}.
          </p>

          {campaign.scheduledAt && (
            <p className="mt-2 text-xs text-[#625E6B]">
              Scheduled time: {formatDateTime(campaign.scheduledAt)}{" "}
              <span className="font-mono">({campaign.scheduledAt})</span>
            </p>
          )}

          {error && (
            <p className="mt-4 text-sm text-[#B91C1C]" role="alert">
              {error}
            </p>
          )}

          <div className="mt-7 flex flex-wrap justify-center gap-3">
            {campaign.status === "scheduled" && (
              <Button
                disabled={cancelling}
                onClick={() => void cancelCampaign()}
              >
                {cancelling ? "Cancelling…" : "Cancel schedule"}
              </Button>
            )}
            <Button onClick={onViewAllCampaigns} variant="secondary">
              View all campaigns
            </Button>
            <Button onClick={onCreateAnother} variant="secondary">
              Create another
            </Button>
          </div>
        </div>
      </main>
    </>
  )
}
