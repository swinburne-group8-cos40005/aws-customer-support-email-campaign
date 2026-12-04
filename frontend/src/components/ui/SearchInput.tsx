import { useRef, type KeyboardEvent } from "react"
import { Icon } from "@/components/ui/Icon"

/**
 * Search box with a leading icon and an inline clear button. Escape clears the
 * query without leaving the field, so keyboard users can reset a filter fast.
 */
export function SearchInput({
  label,
  value,
  onChange,
  placeholder,
  clearLabel = "Clear search",
  compact = false,
  className = "",
}: {
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  clearLabel?: string
  compact?: boolean
  className?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)

  function clear() {
    onChange("")
    inputRef.current?.focus()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape" && value) {
      event.preventDefault()
      clear()
    }
  }

  return (
    <div className={`relative ${className}`}>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#625E6B]"
      >
        <Icon name="search" size={15} />
      </span>
      <input
        aria-label={label}
        className={
          compact
            ? "h-9 w-full rounded-[9px] border border-[#E1DFE5] bg-white pl-9 pr-9 text-xs text-[#33313F] outline-none transition focus:border-[#EF4444] focus:ring-2 focus:ring-[#EF4444]/10"
            : "field pl-9 pr-9"
        }
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        ref={inputRef}
        type="text"
        value={value}
      />
      {value && (
        <button
          aria-label={clearLabel}
          className="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-[#8A8694] transition hover:bg-[#F0EFF2] hover:text-[#302D37]"
          onClick={clear}
          type="button"
        >
          <Icon name="x" size={13} />
        </button>
      )}
    </div>
  )
}
