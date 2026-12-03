import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react"
import { Icon, type IconName } from "@/components/ui/Icon"

export type ToastTone = "success" | "error" | "info"

export type ToastInput = {
  title: string
  description?: string
  tone?: ToastTone
  /** Milliseconds before auto-dismiss; `0` keeps it until dismissed. */
  duration?: number
}

type ToastItem = ToastInput & {
  id: string
  tone: ToastTone
  duration: number
}

type ToastContextValue = {
  notify: (toast: ToastInput) => void
  dismiss: (id: string) => void
}

const DEFAULT_DURATION_MS = 4500
const MAX_VISIBLE_TOASTS = 5

/**
 * Default is a no-op so components can be rendered without a provider in
 * focused unit tests; the real app mounts `ToastProvider` once in `App`.
 */
const ToastContext = createContext<ToastContextValue>({
  notify: () => {},
  dismiss: () => {},
})

export function useToast(): ToastContextValue {
  return useContext(ToastContext)
}

let toastSequence = 0

const toneStyles: Record<
  ToastTone,
  { icon: IconName; iconClass: string; borderClass: string }
> = {
  success: {
    icon: "check",
    iconClass: "bg-[#DEF5E7] text-[#247A4D]",
    borderClass: "border-[#B7E4C7]",
  },
  error: {
    icon: "alert",
    iconClass: "bg-[#FEE2E2] text-[#B91C1C]",
    borderClass: "border-[#F3A5A5]",
  },
  info: {
    icon: "sparkles",
    iconClass: "bg-[#E0ECFF] text-[#1D4ED8]",
    borderClass: "border-[#BFD5FF]",
  },
}

/**
 * Lightweight global notifications for mutate-then-reload flows (create,
 * update, delete, copy). Rendered in a fixed live region so screen readers
 * announce the result without moving focus.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>())

  const dismiss = useCallback((id: string) => {
    const timer = timers.current.get(id)
    if (timer) clearTimeout(timer)
    timers.current.delete(id)
    setToasts((current) => current.filter((toast) => toast.id !== id))
  }, [])

  const notify = useCallback(
    (input: ToastInput) => {
      const id = `toast-${++toastSequence}`
      const item: ToastItem = {
        id,
        tone: input.tone ?? "success",
        duration: input.duration ?? DEFAULT_DURATION_MS,
        title: input.title,
        description: input.description,
      }

      setToasts((current) => [...current, item].slice(-MAX_VISIBLE_TOASTS))

      if (item.duration > 0) {
        timers.current.set(
          id,
          setTimeout(() => dismiss(id), item.duration),
        )
      }
    },
    [dismiss],
  )

  useEffect(() => {
    const activeTimers = timers.current
    return () => {
      activeTimers.forEach((timer) => clearTimeout(timer))
      activeTimers.clear()
    }
  }, [])

  return (
    <ToastContext.Provider value={{ notify, dismiss }}>
      {children}
      <div
        aria-label="Notifications"
        className="pointer-events-none fixed inset-x-4 bottom-4 z-[70] flex flex-col items-stretch gap-2 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:w-[360px]"
      >
        {toasts.map((toast) => {
          const style = toneStyles[toast.tone]
          return (
            <div
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border bg-white p-3.5 shadow-lg ${style.borderClass}`}
              key={toast.id}
              role={toast.tone === "error" ? "alert" : "status"}
            >
              <span
                className={`flex size-8 shrink-0 items-center justify-center rounded-full ${style.iconClass}`}
              >
                <Icon name={style.icon} size={15} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#302D37]">
                  {toast.title}
                </p>
                {toast.description && (
                  <p className="mt-0.5 break-words text-[11px] leading-4 text-[#625E6B]">
                    {toast.description}
                  </p>
                )}
              </div>
              <button
                aria-label="Dismiss notification"
                className="rounded-lg p-1 text-[#625E6B] transition hover:bg-[#F0EFF2] hover:text-[#302D37]"
                onClick={() => dismiss(toast.id)}
                type="button"
              >
                <Icon name="x" size={14} />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}
