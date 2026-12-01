import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  formatAttributesJson,
  parseAttributesJson,
} from "./customerAttributes.ts"

describe("parseAttributesJson", () => {
  it("treats blank input as no attributes", () => {
    assert.deepEqual(parseAttributesJson("   "), { ok: true, value: {} })
  })

  it("keeps string, number and boolean values", () => {
    assert.deepEqual(
      parseAttributesJson('{"city":"Hanoi","points":200,"vip":true}'),
      {
        ok: true,
        value: { city: "Hanoi", points: 200, vip: true },
      },
    )
  })

  it("rejects malformed JSON and non-objects", () => {
    assert.equal(parseAttributesJson("{oops").ok, false)
    assert.equal(parseAttributesJson("[1,2]").ok, false)
    assert.equal(parseAttributesJson("null").ok, false)
  })

  it("rejects invalid keys and unsupported values", () => {
    assert.equal(parseAttributesJson('{"city-name":"Hanoi"}').ok, false)
    assert.equal(parseAttributesJson('{"profile":{"city":"Hanoi"}}').ok, false)
  })

  it("rejects more than 50 attributes", () => {
    const attributes = Object.fromEntries(
      Array.from({ length: 51 }, (_, index) => [`key${index}`, "value"]),
    )

    const result = parseAttributesJson(JSON.stringify(attributes))

    assert.equal(result.ok, false)
    if (!result.ok) assert.match(result.error, /at most 50 keys/)
  })

  it("rejects a string value above 500 characters", () => {
    const result = parseAttributesJson(
      JSON.stringify({ note: "x".repeat(501) }),
    )

    assert.equal(result.ok, false)
  })
})

describe("formatAttributesJson", () => {
  it("returns an empty string when there is nothing to show", () => {
    assert.equal(formatAttributesJson(null), "")
    assert.equal(formatAttributesJson({}), "")
  })

  it("pretty-prints the stored attributes", () => {
    assert.equal(
      formatAttributesJson({ city: "Hanoi", points: 200 }),
      '{\n  "city": "Hanoi",\n  "points": 200\n}',
    )
  })
})
