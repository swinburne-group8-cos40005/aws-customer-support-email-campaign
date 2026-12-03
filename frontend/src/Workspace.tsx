import { useCallback, useEffect, useState } from "react"
import { AppShell } from "@/components/layout/AppShell"
import { SectionHeader } from "@/components/layout/SectionHeader"
import { defaultWorkspaceSettings } from "@/data/defaultSettings"
import { pageTitles } from "@/data/pageTitles"
import { useCampaignDraft } from "@/hooks/useCampaignDraft"
import { useHashNavigation } from "@/hooks/useHashNavigation"
import { type CampaignStatus } from "@/lib/api"
import { AudiencePage } from "@/pages/AudiencePage"
import { AuditLogsPage } from "@/pages/AuditLogsPage"
import { CampaignPage, type CampaignPageMode } from "@/pages/CampaignPage"
import { CustomersPage } from "@/pages/CustomersPage"
import { HelpPage } from "@/pages/HelpPage"
import { OverviewPage } from "@/pages/OverviewPage"
import { SettingsPage } from "@/pages/SettingsPage"
import { TemplatesPage } from "@/pages/TemplatesPage"
import { type AppView, type WorkspaceSettings } from "@/types"

export function Workspace({
  darkMode,
  onLogout,
  onToggleTheme,
}: {
  darkMode: boolean
  onLogout: () => void
  onToggleTheme: () => void
}) {
  const { view, navigate } = useHashNavigation()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [campaignMode, setCampaignMode] = useState<CampaignPageMode>("list")
  const [campaignStatusFilter, setCampaignStatusFilter] = useState<
    "" | CampaignStatus
  >("")
  const [workspaceSettings, setWorkspaceSettings] =
    useState<WorkspaceSettings>(() => {
      try {
        const stored = localStorage.getItem("postly.workspaceSettings")
        return stored
          ? { ...defaultWorkspaceSettings, ...JSON.parse(stored) }
          : defaultWorkspaceSettings
      } catch {
        return defaultWorkspaceSettings
      }
    })
  const draft = useCampaignDraft()

  useEffect(() => {
    try {
      localStorage.setItem(
        "postly.workspaceSettings",
        JSON.stringify(workspaceSettings),
      )
    } catch {
      // Ignore storage quota errors cleanly.
    }
  }, [workspaceSettings])

  const saveSettings = (settings: WorkspaceSettings) => {
    setWorkspaceSettings(settings)
    try {
      localStorage.setItem("postly.workspaceSettings", JSON.stringify(settings))
    } catch {
      // Ignore storage quota errors cleanly.
    }
  }

  // Sidebar navigation always opens the campaign list; programmatic flows
  // (new draft, use template) set the wizard mode before navigating and rely on
  // the hash listener not to touch that mode.
  const handleViewChange = useCallback(
    (nextView: AppView) => {
      if (nextView === "campaign") {
        setCampaignMode("list")
        setCampaignStatusFilter("")
      }
      navigate(nextView)
    },
    [navigate],
  )

  return (
    <AppShell
      darkMode={darkMode}
      mobileMenuOpen={mobileMenuOpen}
      onCloseMobileMenu={() => setMobileMenuOpen(false)}
      onLogout={onLogout}
      onViewChange={handleViewChange}
      view={view}
      workspaceSettings={workspaceSettings}
    >
      {view === "campaign" && campaignMode === "wizard" ? (
        <CampaignPage
          darkMode={darkMode}
          draft={draft}
          initialStatusFilter={campaignStatusFilter}
          mode={campaignMode}
          onManageTemplates={() => navigate("templates")}
          onModeChange={setCampaignMode}
          onOpenMenu={() => setMobileMenuOpen(true)}
          onOpenSettings={() => navigate("settings")}
          onToggleTheme={onToggleTheme}
          settings={workspaceSettings}
        />
      ) : (
        <>
          <SectionHeader
            darkMode={darkMode}
            eyebrow={
              view === "settings"
                ? "Settings"
                : view === "campaign"
                  ? "Campaigns"
                  : "Postly"
            }
            onBack={() => navigate("overview")}
            onOpenMenu={() => setMobileMenuOpen(true)}
            onToggleTheme={onToggleTheme}
            title={
              view === "campaign" ? "Campaign management" : pageTitles[view]
            }
          />
          {view === "overview" && (
            <OverviewPage
              onCreate={() => {
                draft.startNewDraft()
                setCampaignMode("wizard")
                navigate("campaign")
              }}
              onFilterStatus={(status) => {
                setCampaignStatusFilter(status)
                setCampaignMode("list")
                navigate("campaign")
              }}
            />
          )}
          {view === "campaign" && (
            <CampaignPage
              darkMode={darkMode}
              draft={draft}
              initialStatusFilter={campaignStatusFilter}
              mode={campaignMode}
              onManageTemplates={() => navigate("templates")}
              onModeChange={setCampaignMode}
              onOpenMenu={() => setMobileMenuOpen(true)}
              onOpenSettings={() => navigate("settings")}
              onToggleTheme={onToggleTheme}
              settings={workspaceSettings}
            />
          )}
          {view === "templates" && (
            <TemplatesPage
              loading={draft.loadingCatalog}
              onCreate={draft.createTemplate}
              onDelete={draft.deleteTemplate}
              onReload={draft.reloadCatalog}
              onSelect={draft.setTemplateId}
              onUpdate={draft.updateTemplate}
              onUseTemplate={(templateId) => {
                draft.startNewDraft(templateId)
                setCampaignMode("wizard")
                navigate("campaign")
              }}
              selected={draft.templateId}
              templates={draft.templates}
            />
          )}
          {view === "audience" && (
            <AudiencePage
              loading={draft.loadingCatalog}
              onCreateSegment={draft.createSegment}
              onReload={draft.reloadCatalog}
              segments={draft.segments}
            />
          )}
          {view === "customers" && <CustomersPage />}
          {view === "settings" && (
            <SettingsPage
              onSave={saveSettings}
              settings={workspaceSettings}
            />
          )}
          {view === "help" && <HelpPage />}
          {view === "audit-logs" && <AuditLogsPage />}
        </>
      )}
    </AppShell>
  )
}
