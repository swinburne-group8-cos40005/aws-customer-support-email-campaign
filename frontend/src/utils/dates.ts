const MINIMUM_SCHEDULE_LEAD_MINUTES = 5

function pad2(value: number): string {
  return String(value).padStart(2, "0")
}

function formatLocalDate(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function formatLocalTime(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

/** Returns tomorrow's local calendar date formatted as YYYY-MM-DD. */
export function getTomorrowDate(): string {
  const date = new Date()
  date.setDate(date.getDate() + 1)
  return formatLocalDate(date)
}

/**
 * Returns default local date & time strings (`YYYY-MM-DD`, `HH:MM`) rounded up
 * to the next 5-minute interval at least `minLeadMinutes` from `now`.
 */
export function getDefaultScheduleDateTime(
  minLeadMinutes = 30,
  now = new Date(),
): { date: string; time: string } {
  const targetMs = now.getTime() + minLeadMinutes * 60_000
  const fiveMinMs = 5 * 60_000
  const roundedMs = Math.ceil(targetMs / fiveMinMs) * fiveMinMs
  const target = new Date(roundedMs)

  return {
    date: formatLocalDate(target),
    time: formatLocalTime(target),
  }
}

/**
 * Converts local wall-clock `YYYY-MM-DD` and `HH:MM` inputs into an ISO-8601 UTC
 * timestamp (`...Z`), throwing an actionable error if invalid.
 */
export function localDateTimeToUtcIso(date: string, time: string): string {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date.trim())
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(time.trim())
  if (!dateMatch || !timeMatch) {
    throw new Error("Choose both a valid schedule date and time.")
  }

  const year = Number(dateMatch[1])
  const month = Number(dateMatch[2])
  const day = Number(dateMatch[3])
  const hours = Number(timeMatch[1])
  const minutes = Number(timeMatch[2])

  if (hours > 23 || minutes > 59 || month < 1 || month > 12 || day < 1 || day > 31) {
    throw new Error("Choose both a valid schedule date and time.")
  }

  const localDate = new Date(year, month - 1, day, hours, minutes, 0, 0)
  if (
    Number.isNaN(localDate.getTime()) ||
    localDate.getFullYear() !== year ||
    localDate.getMonth() !== month - 1 ||
    localDate.getDate() !== day ||
    localDate.getHours() !== hours ||
    localDate.getMinutes() !== minutes
  ) {
    throw new Error("Choose both a valid schedule date and time.")
  }

  return localDate.toISOString()
}

/**
 * Enforces the backend schedule lead-time rule (at least 5 minutes in the future).
 * Returns an actionable error string when invalid, or `null` when valid.
 */
export function validateScheduleLeadTime(
  isoUtc: string,
  nowMs = Date.now(),
  minLeadMinutes = MINIMUM_SCHEDULE_LEAD_MINUTES,
): string | null {
  const parsedMs = Date.parse(isoUtc)
  if (Number.isNaN(parsedMs)) {
    return "Choose a valid schedule date and time."
  }

  const minMs = minLeadMinutes * 60_000
  if (parsedMs - nowMs < minMs) {
    return `Scheduled time must be at least ${minLeadMinutes} minutes in the future.`
  }

  return null
}

/** Formats the browser's IANA timezone and UTC offset, e.g. `Asia/Ho_Chi_Minh (UTC+7)`. */
export function getLocalTimezoneLabel(now = new Date()): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Local time"
  const offsetMinutes = -now.getTimezoneOffset()
  const sign = offsetMinutes >= 0 ? "+" : "-"
  const absMinutes = Math.abs(offsetMinutes)
  const hrs = Math.floor(absMinutes / 60)
  const mins = absMinutes % 60
  const offsetLabel = mins === 0 ? `UTC${sign}${hrs}` : `UTC${sign}${hrs}:${pad2(mins)}`
  return `${tz} (${offsetLabel})`
}
