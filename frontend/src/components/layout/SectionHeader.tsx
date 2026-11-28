import { Icon } from "@/components/ui/Icon"
import { ThemeToggle } from "@/components/ui/ThemeToggle"

/** Sticky top bar for non-wizard workspace views. */
export function SectionHeader({
  eyebrow,
  title,
  darkMode,
  onBack,
  onOpenMenu,
  onToggleTheme,
}: {
  eyebrow: string
  title: string
  darkMode: boolean
  onBack: () => void
  onOpenMenu?: () => void
  onToggleTheme: () => void
}) {
  return (
    <header className="sticky top-0 z-20 flex h-[calc(4rem+env(safe-area-inset-top))] items-center justify-between border-b border-[#E7E5EB] bg-white/95 px-5 pt-[env(safe-area-inset-top)] backdrop-blur sm:px-8">
      <div className="flex items-center gap-3">
        {onOpenMenu ? (
          <button
            aria-label="Open navigation menu"
            className="flex size-9 items-center justify-center rounded-[10px] text-[#625E6B] hover:bg-[#F3F1F6] lg:hidden"
            onClick={onOpenMenu}
            type="button"
          >
            <Icon name="menu" size={18} />
          </button>
        ) : (
          <button
            aria-label="Back to overview"
            className="flex size-9 items-center justify-center rounded-[10px] text-[#625E6B] hover:bg-[#F3F1F6] lg:hidden"
            onClick={onBack}
            type="button"
          >
            <Icon name="arrow-left" size={18} />
          </button>
        )}
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#625E6B]">
            {eyebrow}
          </p>
          <h1 className="text-[15px] font-semibold text-[#33303B]">{title}</h1>
        </div>
      </div>
      <ThemeToggle darkMode={darkMode} onToggle={onToggleTheme} />
    </header>
  )
}
