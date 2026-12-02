import { describe, expect, it } from "vitest"
import {
  formatDateTime,
  formatNumber,
  formatRate,
  formatThreshold,
} from "./format.ts"

describe("formatNumber", () => {
  it("groups thousands with the en-US locale", () => {
    expect(formatNumber(1234567)).toBe("1,234,567")
    expect(formatNumber(0)).toBe("0")
  })
})

describe("formatRate", () => {
  it("renders a percentage with two decimals", () => {
    expect(formatRate(0.0213)).toBe("2.13%")
    expect(formatRate(1)).toBe("100.00%")
  })

  it("renders an em dash when there is no data", () => {
    expect(formatRate(null)).toBe("—")
  })
})

describe("formatThreshold", () => {
  it("drops trailing zeros from the percentage", () => {
    expect(formatThreshold(0.0005)).toBe("0.05%")
    expect(formatThreshold(0.02)).toBe("2%")
  })
})

describe("formatDateTime", () => {
  it("renders an em dash for a missing timestamp", () => {
    expect(formatDateTime(null)).toBe("—")
  })

  it("formats an ISO timestamp in en-GB short date time", () => {
    expect(formatDateTime("2026-11-29T14:30:00.000Z")).toMatch(
      /^29 Nov 2026, \d{2}:\d{2}$/,
    )
  })
})
