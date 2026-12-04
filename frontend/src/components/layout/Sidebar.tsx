import { useEffect, useRef } from "react"
import { Icon } from "@/components/ui/Icon"
import { Logo } from "@/components/ui/Logo"
import { navItems } from "@/data/navItems"
import { getSessionUser } from "@/lib/auth"
import { type AppView, type WorkspaceSettings } from "@/types"
import { getFocusableElements } from "@/utils/focus"
import { commandPaletteShortcutLabel } from "@/utils/platform"

function computeInitials(displayName: string): string {
  const parts = displayName
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
  return parts.map((part) => part[0]?.toUpperCase()).join("") || "?"
}

export function Sidebar({
  onLogout,
  view,
  onViewChange,
  workspaceSettings,
  mobileOpen = false,
  onCloseMobile,
  onOpenCommandPalette,
}: {
  onLogout: () => void
  view: AppView
  onViewChange: (view: AppView) => void
  workspaceSettings: WorkspaceSettings
  mobileOpen?: boolean
  onCloseMobile?: () => void
  onOpenCommandPalette?: () => void
}) {
  const sessionUser = getSessionUser()
  const displayName =
    workspaceSettings.fullName.trim() ||
    sessionUser.email ||
    "Signed-in user"
  const initials = computeInitials(displayName)
  const shortcutLabel = commandPaletteShortcutLabel()
  const drawerRef = useRef<HTMLElement>(null)
  const onCloseMobileRef = useRef(onCloseMobile)
  onCloseMobileRef.current = onCloseMobile

  useEffect(() => {
    if (!mobileOpen) return
    const drawer = drawerRef.current
    if (!drawer) return

    const previousActive = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"

    const initialFocus =
      drawer.querySelector<HTMLElement>("[data-drawer-close]") ??
      getFocusableElements(drawer)[0] ??
      drawer
    initialFocus.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault()
        onCloseMobileRef.current?.()
        return
      }

      if (event.key !== "Tab") return
      const focusable = getFocusableElements(drawer)
      if (focusable.length === 0) {
        event.preventDefault()
        drawer.focus()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement

      if (event.shiftKey) {
        if (active === first || !drawer.contains(active)) {
          event.preventDefault()
          last?.focus()
        }
      } else if (active === last || !drawer.contains(active)) {
        event.preventDefault()
        first?.focus()
      }
    }

    document.addEventListener("keydown", handleKeyDown)
    return () => {
      document.removeEventListener("keydown", handleKeyDown)
      document.body.style.overflow = previousOverflow
      if (previousActive?.isConnected) previousActive.focus()
    }
  }, [mobileOpen])

  const selectView = (nextView: AppView) => {
    onViewChange(nextView)
    onCloseMobile?.()
  }

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-2">
        <Logo />
        {onCloseMobile && (
          <button
            aria-label="Close navigation menu"
            className="flex size-8 items-center justify-center rounded-lg text-[#625E6B] hover:bg-[#F3F1F6] lg:hidden"
            data-drawer-close
            onClick={onCloseMobile}
            type="button"
          >
            <Icon name="x" size={18} />
          </button>
        )}
      </div>

      {onOpenCommandPalette && (
        <button
          className="mt-6 flex h-9 w-full items-center gap-2 rounded-[10px] border border-[#E3E2EA] bg-[#F7F6F9] px-3 text-[12px] font-medium text-[#777382] transition hover:border-[#CAC7D5] hover:bg-white"
          onClick={() => {
            onOpenCommandPalette()
            onCloseMobile?.()
          }}
          type="button"
        >
          <Icon name="search" size={15} />
          <span className="flex-1 text-left">Search</span>
          <kbd className="rounded border border-[#E3E1E7] bg-white px-1.5 py-0.5 text-[10px] font-semibold text-[#8A8694]">
            {shortcutLabel}
          </kbd>
        </button>
      )}

      <nav className="mt-4 space-y-1">
        {navItems.map((item) => (
          <button
            aria-current={item.view === view ? "page" : undefined}
            className={`flex h-10 w-full items-center gap-3 rounded-[10px] px-3 text-[13px] font-medium transition ${
              item.view === view
                ? "bg-[#FEE2E2] text-[#C81E1E]"
                : "text-[#716D7C] hover:bg-[#F7F6F9] hover:text-[#33313F]"
            }`}
            key={item.label}
            onClick={() => selectView(item.view)}
            type="button"
          >
            <Icon name={item.icon} size={18} />
            {item.label}
          </button>
        ))}
      </nav>

      <div className="mt-7 border-t border-[#ECEAF0] pt-7">
        <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.12em] text-[#625E6B]">
          Workspace
        </p>
        <button
          aria-current={view === "settings" ? "page" : undefined}
          className={`flex h-10 w-full items-center gap-3 rounded-[10px] px-3 text-[13px] font-medium transition ${
            view === "settings"
              ? "bg-[#FEE2E2] text-[#C81E1E]"
              : "text-[#716D7C] hover:bg-[#F7F6F9] hover:text-[#33313F]"
          }`}
          onClick={() => selectView("settings")}
          type="button"
        >
          <Icon name="settings" size={18} /> Settings
        </button>
        <button
          aria-current={view === "help" ? "page" : undefined}
          className={`flex h-10 w-full items-center gap-3 rounded-[10px] px-3 text-[13px] font-medium transition ${
            view === "help"
              ? "bg-[#FEE2E2] text-[#C81E1E]"
              : "text-[#716D7C] hover:bg-[#F7F6F9] hover:text-[#33313F]"
          }`}
          onClick={() => selectView("help")}
          type="button"
        >
          <Icon name="help" size={18} /> Help Center
        </button>
      </div>

      <div className="mt-auto rounded-xl bg-[#F7F6F9] p-3">
        <div className="flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-[#D8F7E5] text-xs font-bold text-black">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p
              className="truncate text-[13px] font-semibold text-[#33313F]"
              title={displayName}
            >
              {displayName}
            </p>
            <p className="truncate text-[11px] text-[#625E6B]">
              {sessionUser.email && workspaceSettings.fullName.trim()
                ? sessionUser.email
                : "Administrator"}
            </p>
          </div>
          <button
            aria-label="Sign out"
            className="rounded-lg p-1.5 text-[#625E6B] hover:bg-white hover:text-[#B91C1C]"
            onClick={onLogout}
            title="Sign out"
            type="button"
          >
            <Icon name="logout" size={17} />
          </button>
        </div>
      </div>
    </div>
  )

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[232px] border-r border-[#E8E6ED] bg-white px-4 py-6 lg:block">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation"
        >
          <div
            className="fixed inset-0 bg-black/40"
            onClick={onCloseMobile}
          />
          <aside
            className="relative z-10 w-[260px] max-w-[82vw] border-r border-[#E8E6ED] bg-white px-4 py-6 shadow-xl"
            ref={drawerRef}
            tabIndex={-1}
          >
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  )
}
