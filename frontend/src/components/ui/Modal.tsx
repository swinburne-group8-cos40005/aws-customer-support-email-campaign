import { useEffect, useRef, type ReactNode } from "react"

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "textarea:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "[contenteditable='true']",
  "[tabindex]:not([tabindex='-1'])",
].join(",")

function focusableElements(panel: HTMLElement): HTMLElement[] {
  return Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (element) =>
      !element.hasAttribute("hidden") &&
      element.getAttribute("aria-hidden") !== "true",
  )
}

/**
 * Shared modal shell used by every dialog in the workspace.
 *
 * It provides the accessibility behaviour that hand-rolled overlays tend to
 * miss: a dialog landmark, Escape to close, a Tab focus trap, body scroll lock
 * and focus restoration to the element that opened it. Styling stays with the
 * caller so wide editors and compact confirmations can share the behaviour.
 *
 * The root element is the backdrop on purpose: clicking it (and only it)
 * dismisses the dialog unless `closeDisabled` is set.
 */
export function Modal({
  children,
  onClose,
  labelledBy,
  closeDisabled = false,
  maxWidth = "lg",
  className = "",
  initialFocus,
}: {
  children: ReactNode
  onClose: () => void
  /** id of the element that titles the dialog (`aria-labelledby`). */
  labelledBy: string
  /** Blocks Escape and backdrop dismissal while a request is in flight. */
  closeDisabled?: boolean
  maxWidth?: "sm" | "md" | "lg" | "xl" | "2xl" | "4xl"
  /** Panel classes (padding, radius, overflow, layout). */
  className?: string
  /**
   * Element to focus instead of the panel on open (for example a search
   * input). Returned lazily so the element only needs to exist once mounted.
   */
  initialFocus?: () => HTMLElement | null
}) {
  const panelRef = useRef<HTMLElement>(null)
  const onCloseRef = useRef(onClose)
  const closeDisabledRef = useRef(closeDisabled)
  const initialFocusRef = useRef(initialFocus)
  onCloseRef.current = onClose
  closeDisabledRef.current = closeDisabled
  initialFocusRef.current = initialFocus

  useEffect(() => {
    const panel = panelRef.current
    const previousActive = document.activeElement as HTMLElement | null
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = "hidden"
    ;(initialFocusRef.current?.() ?? panel)?.focus()

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !closeDisabledRef.current) {
        event.preventDefault()
        onCloseRef.current()
        return
      }

      if (event.key !== "Tab" || !panel) return
      const focusable = focusableElements(panel)
      if (focusable.length === 0) {
        event.preventDefault()
        panel.focus()
        return
      }

      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement

      if (event.shiftKey) {
        if (active === first || !panel.contains(active)) {
          event.preventDefault()
          last?.focus()
        }
      } else if (active === last || !panel.contains(active)) {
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
  }, [])

  const widthClass = {
    sm: "max-w-sm",
    md: "max-w-md",
    lg: "max-w-lg",
    xl: "max-w-3xl",
    "2xl": "max-w-2xl",
    "4xl": "max-w-4xl",
  }[maxWidth]

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
      onMouseDown={(event) => {
        if (
          event.target === event.currentTarget &&
          !closeDisabledRef.current
        ) {
          onCloseRef.current()
        }
      }}
    >
      <section
        aria-labelledby={labelledBy}
        aria-modal="true"
        className={`w-full outline-none ${widthClass} ${className}`}
        ref={panelRef}
        role="dialog"
        tabIndex={-1}
      >
        {children}
      </section>
    </div>
  )
}
