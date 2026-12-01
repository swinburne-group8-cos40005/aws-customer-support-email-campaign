import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  getDefaultScheduleDateTime,
  localDateTimeToUtcIso,
  validateScheduleLeadTime,
} from "./dates.ts"

describe("localDateTimeToUtcIso", () => {
  it("converts valid local YYYY-MM-DD and HH:MM into UTC ISO string", () => {
    const iso = localDateTimeToUtcIso("2026-11-29", "14:30")
    assert.match(iso, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/)
    const parsed = new Date(iso)
    assert.equal(parsed.getFullYear(), 2026)
    assert.equal(parsed.getMonth(), 10)
    assert.equal(parsed.getDate(), 29)
    assert.equal(parsed.getHours(), 14)
    assert.equal(parsed.getMinutes(), 30)
  })

  it("rejects invalid dates such as Feb 30 or empty inputs", () => {
    assert.throws(() => localDateTimeToUtcIso("", "10:00"), /valid schedule/)
    assert.throws(() => localDateTimeToUtcIso("2026-02-30", "10:00"), /valid schedule/)
    assert.throws(() => localDateTimeToUtcIso("2026-11-29", "25:00"), /valid schedule/)
  })
})

describe("validateScheduleLeadTime", () => {
  it("enforces at least 5 minutes lead time", () => {
    const now = Date.UTC(2026, 10, 29, 10, 0, 0)
    const tooSoon = new Date(now + 4 * 60_000).toISOString()
    const exactEnough = new Date(now + 5 * 60_000).toISOString()

    assert.match(
      validateScheduleLeadTime(tooSoon, now) ?? "",
      /at least 5 minutes/,
    )
    assert.equal(validateScheduleLeadTime(exactEnough, now), null)
  })
})

describe("getDefaultScheduleDateTime", () => {
  it("returns local date and time >= minLeadMinutes rounded up to 5 minutes", () => {
    const now = new Date(2026, 10, 29, 10, 12, 0, 0)
    const result = getDefaultScheduleDateTime(30, now)
    assert.equal(result.date, "2026-11-29")
    assert.equal(result.time, "10:45")
  })
})
