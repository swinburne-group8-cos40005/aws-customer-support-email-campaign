import { type ReactNode } from "react"
import { Sidebar } from "@/components/layout/Sidebar"
import { type AppView, type WorkspaceSettings } from "@/types"

/** Themed page frame with fixed sidebar on desktop and drawer on mobile. */
export function AppShell({
  darkMode,
  view,
  onViewChange,
  onLogout,
  children,
  workspaceSettings,
  mobileMenuOpen = false,
  onCloseMobileMenu,
}: {
  darkMode: boolean
  view: AppView
  onViewChange: (view: AppView) => void
  onLogout: () => void
  children: ReactNode
  workspaceSettings: WorkspaceSettings
  mobileMenuOpen?: boolean
  onCloseMobileMenu?: () => void
}) {
  return (
    <div
      className={`${
        darkMode ? "theme-dark" : ""
      } min-h-screen bg-[#F7F7F9] transition-colors lg:pl-[232px]`}
    >
      <Sidebar
        mobileOpen={mobileMenuOpen}
        onCloseMobile={onCloseMobileMenu}
        onLogout={onLogout}
        onViewChange={onViewChange}
        view={view}
        workspaceSettings={workspaceSettings}
      />
      {children}
    </div>
  )
}
