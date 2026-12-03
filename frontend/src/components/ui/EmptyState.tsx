import { type ReactNode } from "react"
import { Icon, type IconName } from "@/components/ui/Icon"

/**
 * Consistent empty state for filtered lists, first-run surfaces and compact
 * modal panels. Keeps the icon/title/description/action rhythm identical so a
 * "nothing here" screen never looks like a broken one.
 */
export function EmptyState({
  title,
  description,
  icon = "search",
  action,
  compact = false,
}: {
  title: string
  description?: string
  icon?: IconName
  action?: ReactNode
  compact?: boolean
}) {
  return (
    <div className={compact ? "px-6 py-10 text-center" : "p-10 text-center"}>
      <span className="mx-auto flex size-11 items-center justify-center rounded-xl bg-[#FEE2E2] text-[#B91C1C]">
        <Icon name={icon} size={20} />
      </span>
      <p className="mt-3 text-sm font-semibold text-[#302D37]">{title}</p>
      {description && (
        <p className="mx-auto mt-1 max-w-[420px] text-xs leading-5 text-[#625E6B]">
          {description}
        </p>
      )}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  )
}
