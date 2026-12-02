import { describe, expect, it } from "vitest"
import { isValidUuid } from "./validation.ts"

describe("isValidUuid", () => {
  it("accepts canonical seeded and v4 UUIDs with whitespace", () => {
    expect(isValidUuid("00000000-0000-4000-8000-000000000001")).toBe(true)
    expect(isValidUuid("  33333333-3333-4000-8000-000000000003 ")).toBe(true)
  })

  it("rejects partial, malformed, or version-invalid strings", () => {
    expect(isValidUuid("")).toBe(false)
    expect(isValidUuid("not-a-uuid")).toBe(false)
    expect(isValidUuid("00000000-0000-0000-8000-000000000001")).toBe(false)
  })
})
