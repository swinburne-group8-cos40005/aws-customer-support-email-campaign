import { type ReactNode } from "react"
import { Sidebar } from "@/components/layout/Sidebar"
import { CommandPalette } from "@/components/ui/CommandPalette"
import { useCommandPalette } from "@/hooks/useCommandPalette"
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
  const { open, setOpen, close } = useCommandPalette()

  return (
    <div
      className={`${
        darkMode ? "theme-dark" : ""
      } min-h-screen bg-[#F7F7F9] transition-colors lg:pl-[232px]`}
    >
      <a
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[#B91C1C] focus:shadow-lg focus:outline-none focus:ring-2 focus:ring-[#DC2626]"
        href="#main-content"
      >
        Skip to main content
      </a>
      <Sidebar
        mobileOpen={mobileMenuOpen}
        onCloseMobile={onCloseMobileMenu}
        onLogout={onLogout}
        onOpenCommandPalette={() => setOpen(true)}
        onViewChange={onViewChange}
        view={view}
        workspaceSettings={workspaceSettings}
      />
      <div className="outline-none" id="main-content" tabIndex={-1}>
        {children}
      </div>
      <CommandPalette
        onClose={close}
        onNavigate={onViewChange}
        open={open}
        view={view}
      />
    </div>
  )
}
