import { describe, expect, it } from "vitest"
import {
  formatAttributesJson,
  parseAttributesJson,
} from "./customerAttributes.ts"

describe("parseAttributesJson", () => {
  it("treats blank input as no attributes", () => {
    expect(parseAttributesJson("   ")).toEqual({ ok: true, value: {} })
  })

  it("keeps string, number and boolean values", () => {
    expect(
      parseAttributesJson('{"city":"Hanoi","points":200,"vip":true}'),
    ).toEqual({
      ok: true,
      value: { city: "Hanoi", points: 200, vip: true },
    })
  })

  it("rejects malformed JSON and non-objects", () => {
    expect(parseAttributesJson("{oops").ok).toBe(false)
    expect(parseAttributesJson("[1,2]").ok).toBe(false)
    expect(parseAttributesJson("null").ok).toBe(false)
  })

  it("rejects invalid keys and unsupported values", () => {
    expect(parseAttributesJson('{"city-name":"Hanoi"}').ok).toBe(false)
    expect(parseAttributesJson('{"profile":{"city":"Hanoi"}}').ok).toBe(false)
  })

  it("rejects more than 50 attributes", () => {
    const attributes = Object.fromEntries(
      Array.from({ length: 51 }, (_, index) => [`key${index}`, "value"]),
    )

    const result = parseAttributesJson(JSON.stringify(attributes))

    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatch(/at most 50 keys/)
  })

  it("rejects a string value above 500 characters", () => {
    const result = parseAttributesJson(
      JSON.stringify({ note: "x".repeat(501) }),
    )

    expect(result.ok).toBe(false)
  })
})

describe("formatAttributesJson", () => {
  it("returns an empty string when there is nothing to show", () => {
    expect(formatAttributesJson(null)).toBe("")
    expect(formatAttributesJson({})).toBe("")
  })

  it("pretty-prints the stored attributes", () => {
    expect(formatAttributesJson({ city: "Hanoi", points: 200 })).toBe(
      '{\n  "city": "Hanoi",\n  "points": 200\n}',
    )
  })
})
