import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react"
import { Icon, type IconName } from "@/components/ui/Icon"
import { Modal } from "@/components/ui/Modal"
import { navItems } from "@/data/navItems"
import { type AppView } from "@/types"

type PaletteCommand = {
  view: AppView
  label: string
  icon: IconName
  keywords: string[]
}

const KEYWORDS: Partial<Record<AppView, string[]>> = {
  overview: ["dashboard", "home", "stats"],
  campaign: ["new", "email", "send", "schedule", "draft"],
  templates: ["email", "content", "design"],
  audience: ["segments", "groups"],
  customers: ["people", "contacts", "directory"],
  "audit-logs": ["history", "activity", "events"],
}

const EXTRA_COMMANDS: PaletteCommand[] = [
  {
    view: "settings",
    label: "Settings",
    icon: "settings",
    keywords: ["preferences", "profile", "workspace", "theme"],
  },
  {
    view: "help",
    label: "Help",
    icon: "help",
    keywords: ["docs", "shortcuts", "keyboard", "support"],
  },
]

const COMMANDS: PaletteCommand[] = [
  ...navItems.map((item) => ({
    view: item.view,
    label: item.label,
    icon: item.icon,
    keywords: KEYWORDS[item.view] ?? [],
  })),
  ...EXTRA_COMMANDS,
]

const optionId = (view: AppView) => `command-option-${view}`

/**
 * Ctrl/Cmd+K navigation palette. Filters the workspace views by label and a
 * few synonyms, supports arrow-key selection and Enter to open. Escape,
 * scroll lock, focus trapping and focus restore come from `Modal`.
 */
export function CommandPalette({
  open,
  view,
  onClose,
  onNavigate,
}: {
  open: boolean
  view: AppView
  onClose: () => void
  onNavigate: (view: AppView) => void
}) {
  const [query, setQuery] = useState("")
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return COMMANDS
    return COMMANDS.filter((command) =>
      [command.label, ...command.keywords]
        .join(" ")
        .toLowerCase()
        .includes(normalized),
    )
  }, [query])

  // Reopening always starts from a clean query and the first result.
  useEffect(() => {
    if (!open) return
    setQuery("")
    setActiveIndex(0)
  }, [open])

  useEffect(() => {
    setActiveIndex(0)
  }, [query])

  if (!open) return null

  const safeIndex = Math.min(activeIndex, Math.max(filtered.length - 1, 0))
  const activeCommand = filtered[safeIndex]

  const run = (command: PaletteCommand) => {
    onNavigate(command.view)
    onClose()
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault()
      setActiveIndex((index) =>
        filtered.length === 0 ? 0 : (index + 1) % filtered.length,
      )
    } else if (event.key === "ArrowUp") {
      event.preventDefault()
      setActiveIndex((index) =>
        filtered.length === 0
          ? 0
          : (index - 1 + filtered.length) % filtered.length,
      )
    } else if (event.key === "Enter") {
      event.preventDefault()
      if (activeCommand) run(activeCommand)
    }
  }

  return (
    <Modal
      className="overflow-hidden rounded-2xl bg-white shadow-2xl"
      initialFocus={() => inputRef.current}
      labelledBy="command-palette-title"
      onClose={onClose}
    >
      <h2 className="sr-only" id="command-palette-title">
        Command palette
      </h2>
      <div className="flex items-center gap-2.5 border-b border-[#ECEAEF] px-4">
        <Icon name="search" size={16} />
        <input
          aria-activedescendant={
            activeCommand ? optionId(activeCommand.view) : undefined
          }
          aria-controls="command-palette-list"
          aria-expanded="true"
          aria-label="Search pages"
          autoComplete="off"
          className="h-12 flex-1 bg-transparent text-sm text-[#2C2933] outline-none placeholder:text-[#8A8694]"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Search pages…"
          ref={inputRef}
          role="combobox"
          spellCheck={false}
          type="text"
          value={query}
        />
        <kbd className="rounded border border-[#E3E1E7] bg-[#F7F6F9] px-1.5 py-0.5 text-[10px] font-semibold text-[#777382]">
          Esc
        </kbd>
      </div>
      <ul
        aria-label="Pages"
        className="max-h-[320px] overflow-y-auto p-2"
        id="command-palette-list"
        role="listbox"
      >
        {filtered.length === 0 ? (
          <li className="px-3 py-8 text-center text-xs text-[#625E6B]">
            No pages match “{query.trim()}”.
          </li>
        ) : (
          filtered.map((command, index) => {
            const isActive = index === safeIndex
            return (
              <li
                aria-selected={isActive}
                className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 ${
                  isActive ? "bg-[#FEE2E2]" : "hover:bg-[#F7F6F9]"
                }`}
                id={optionId(command.view)}
                key={command.view}
                onClick={() => run(command)}
                onMouseEnter={() => setActiveIndex(index)}
                role="option"
              >
                <span
                  className={`flex size-7 shrink-0 items-center justify-center rounded-lg ${
                    isActive
                      ? "bg-white text-[#B91C1C]"
                      : "bg-[#F4F2F8] text-[#625E6B]"
                  }`}
                >
                  <Icon name={command.icon} size={15} />
                </span>
                <span className="flex-1 text-[13px] font-medium text-[#33313F]">
                  {command.label}
                </span>
                {command.view === view ? (
                  <span className="rounded-full bg-[#F1EFF5] px-2 py-0.5 text-[10px] font-semibold text-[#777382]">
                    Current
                  </span>
                ) : (
                  <Icon name="arrow-right" size={14} />
                )}
              </li>
            )
          })
        )}
      </ul>
      <div className="flex items-center justify-between border-t border-[#ECEAEF] px-4 py-2 text-[10px] text-[#777382]">
        <span>↑ ↓ to move, Enter to open</span>
        <span>Esc to close</span>
      </div>
    </Modal>
  )
}
