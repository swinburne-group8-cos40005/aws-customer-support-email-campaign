import { useEffect, useRef, useState } from "react"
import { Icon } from "@/components/ui/Icon"
import { useToast } from "@/components/ui/Toast"

const RESET_MS = 1600

/**
 * Small icon button that copies a value to the clipboard and confirms it with
 * a toast. Clipboard access can be missing or denied (insecure context,
 * permissions), so failures surface as an error toast instead of throwing.
 */
export function CopyButton({
  value,
  label,
  size = 13,
}: {
  value: string
  /** Human-readable name used in the aria-label and the toast ("Email"). */
  label: string
  size?: number
}) {
  const { notify } = useToast()
  const [copied, setCopied] = useState(false)
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (resetTimer.current) clearTimeout(resetTimer.current)
    }
  }, [])

  const copy = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard is unavailable")
      }
      await navigator.clipboard.writeText(value)
      setCopied(true)
      notify({ title: `${label} copied`, description: value })
      if (resetTimer.current) clearTimeout(resetTimer.current)
      resetTimer.current = setTimeout(() => setCopied(false), RESET_MS)
    } catch {
      notify({
        title: "Could not copy",
        description: "Copy the value manually instead.",
        tone: "error",
      })
    }
  }

  return (
    <button
      aria-label={`Copy ${label}`}
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-md text-[#8A8694] transition hover:bg-[#F0EFF2] hover:text-[#33313F]"
      onClick={() => void copy()}
      title={`Copy ${label.toLowerCase()}`}
      type="button"
    >
      <Icon name={copied ? "check" : "copy"} size={size} />
    </button>
  )
}
