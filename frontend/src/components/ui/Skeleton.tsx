/**
 * Shimmer placeholder for content that is still loading. The block is hidden
 * from assistive technology; the surrounding region owns the `aria-busy`
 * state and the screen-reader loading label.
 */
export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`block animate-pulse rounded-md bg-[#F0EFF2] ${className}`}
    />
  )
}

/** Row skeleton for list/table surfaces with an icon, title and trailing meta. */
export function ListSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-busy="true" className="divide-y divide-[#ECEAEF]">
      {Array.from({ length: rows }, (_, index) => (
        <div className="flex items-center gap-4 px-5 py-4" key={index}>
          <Skeleton className="size-9 shrink-0 rounded-[10px]" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3 w-1/3" />
            <Skeleton className="h-2.5 w-1/2" />
          </div>
          <Skeleton className="h-7 w-16 shrink-0 rounded-lg" />
        </div>
      ))}
    </div>
  )
}

/** Card skeleton for the template library grid. */
export function CardGridSkeleton({ cards = 6 }: { cards?: number }) {
  return (
    <div
      aria-busy="true"
      className="mt-6 grid gap-5 sm:grid-cols-2 xl:grid-cols-3"
    >
      {Array.from({ length: cards }, (_, index) => (
        <div
          className="rounded-xl border border-[#E3E1E7] bg-white p-5"
          key={index}
        >
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="mt-3 h-3 w-full" />
          <Skeleton className="mt-2 h-3 w-4/5" />
          <div className="mt-5 flex gap-2">
            <Skeleton className="h-8 w-16 rounded-lg" />
            <Skeleton className="h-8 w-12 rounded-lg" />
          </div>
        </div>
      ))}
    </div>
  )
}
