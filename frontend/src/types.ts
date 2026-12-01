export type SendMode = "now" | "later"

export type AppView =
  | "overview"
  | "campaign"
  | "templates"
  | "audience"
  | "customers"
  | "audit-logs"
  | "settings"
  | "help"

export type WorkspaceSettings = {
  fullName: string
  email: string
  workspaceName: string
  timezone: string
  senderName: string
  replyTo: string
  campaignUpdates: boolean
  weeklyDigest: boolean
  audienceAlerts: boolean
}
