import { describe, expect, it } from "vitest"
import {
  getDefaultScheduleDateTime,
  localDateTimeToUtcIso,
  validateScheduleLeadTime,
} from "./dates.ts"

describe("localDateTimeToUtcIso", () => {
  it("converts valid local YYYY-MM-DD and HH:MM into UTC ISO string", () => {
    const iso = localDateTimeToUtcIso("2026-11-29", "14:30")
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
    const parsed = new Date(iso)
    expect(parsed.getFullYear()).toBe(2026)
    expect(parsed.getMonth()).toBe(10)
    expect(parsed.getDate()).toBe(29)
    expect(parsed.getHours()).toBe(14)
    expect(parsed.getMinutes()).toBe(30)
  })

  it("rejects invalid dates such as Feb 30 or empty inputs", () => {
    expect(() => localDateTimeToUtcIso("", "10:00")).toThrow(/valid schedule/)
    expect(() => localDateTimeToUtcIso("2026-02-30", "10:00")).toThrow(
      /valid schedule/,
    )
    expect(() => localDateTimeToUtcIso("2026-11-29", "25:00")).toThrow(
      /valid schedule/,
    )
  })
})

describe("validateScheduleLeadTime", () => {
  it("enforces at least 5 minutes lead time", () => {
    const now = Date.UTC(2026, 10, 29, 10, 0, 0)
    const tooSoon = new Date(now + 4 * 60_000).toISOString()
    const exactEnough = new Date(now + 5 * 60_000).toISOString()

    expect(validateScheduleLeadTime(tooSoon, now) ?? "").toMatch(
      /at least 5 minutes/,
    )
    expect(validateScheduleLeadTime(exactEnough, now)).toBeNull()
  })
})

describe("getDefaultScheduleDateTime", () => {
  it("returns local date and time >= minLeadMinutes rounded up to 5 minutes", () => {
    const now = new Date(2026, 10, 29, 10, 12, 0, 0)
    const result = getDefaultScheduleDateTime(30, now)
    expect(result.date).toBe("2026-11-29")
    expect(result.time).toBe("10:45")
  })
})
