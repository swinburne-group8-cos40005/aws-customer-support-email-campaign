import { describe, expect, it } from "vitest"
import { compareDates, compareText, toggleSort } from "@/utils/sort"

describe("toggleSort", () => {
  it("starts a new column ascending", () => {
    expect(toggleSort("created", "desc", "customer")).toEqual({
      key: "customer",
      direction: "asc",
    })
  })

  it("flips the direction on the active column", () => {
    expect(toggleSort("created", "asc", "created")).toEqual({
      key: "created",
      direction: "desc",
    })
    expect(toggleSort("created", "desc", "created")).toEqual({
      key: "created",
      direction: "asc",
    })
  })
})

describe("compareText", () => {
  it("compares case-insensitively", () => {
    expect(compareText("an", "Binh")).toBeLessThan(0)
    expect(compareText("An", "an")).toBe(0)
  })
})

describe("compareDates", () => {
  it("orders valid timestamps chronologically", () => {
    expect(
      compareDates("2026-01-01T00:00:00Z", "2026-02-01T00:00:00Z"),
    ).toBeLessThan(0)
  })

  it("sorts unparseable values first and treats two as equal", () => {
    expect(compareDates("nope", "2026-01-01T00:00:00Z")).toBe(-1)
    expect(compareDates("2026-01-01T00:00:00Z", "nope")).toBe(1)
    expect(compareDates("nope", "also-nope")).toBe(0)
  })
})
