import { Button } from "@/components/ui/Button"
import { type ApiError } from "@/lib/api"
import { notifyAuthExpired } from "@/lib/auth"

/** Error panel with retry and explicit session recovery when 401/403 occurs. */
export function ErrorState({
  error,
  onRetry,
  compact = false,
  title = "Could not load the statistics",
}: {
  error: ApiError
  onRetry: () => void
  compact?: boolean
  title?: string
}) {
  const needsSignIn = error.status === 401 || error.status === 403

  return (
    <div
      className={
        compact
          ? "px-6 py-6"
          : "mt-8 rounded-2xl border border-[#F3A5A5] bg-[#FEF2F2] p-6"
      }
      role="alert"
    >
      <p className="text-sm font-semibold text-[#B91C1C]">{title}</p>
      <p className="mt-1 text-xs text-[#625E6B]">{error.message}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={onRetry} variant="secondary">
          Try again
        </Button>
        {needsSignIn && (
          <Button onClick={notifyAuthExpired} variant="primary">
            Sign in again
          </Button>
        )}
      </div>
    </div>
  )
}
