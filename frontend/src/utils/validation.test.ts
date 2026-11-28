import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { isValidUuid } from "./validation.ts"

describe("isValidUuid", () => {
  it("accepts canonical seeded and v4 UUIDs with whitespace", () => {
    assert.equal(isValidUuid("00000000-0000-4000-8000-000000000001"), true)
    assert.equal(isValidUuid("  33333333-3333-4000-8000-000000000003 "), true)
  })

  it("rejects partial, malformed, or version-invalid strings", () => {
    assert.equal(isValidUuid(""), false)
    assert.equal(isValidUuid("not-a-uuid"), false)
    assert.equal(isValidUuid("00000000-0000-0000-8000-000000000001"), false)
  })
})
