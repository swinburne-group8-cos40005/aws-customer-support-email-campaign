import { describe, expect, it } from "vitest"
import {
  DEFAULT_VIEW,
  HASH_BY_VIEW,
  isKnownHash,
  viewFromHash,
  viewToHash,
} from "@/lib/routing"

describe("routing", () => {
  it("round-trips every view through its canonical hash", () => {
    for (const view of Object.keys(HASH_BY_VIEW) as Array<
      keyof typeof HASH_BY_VIEW
    >) {
      expect(viewFromHash(viewToHash(view))).toBe(view)
    }
  })

  it("resolves plural collection paths", () => {
    expect(viewFromHash("#/campaigns")).toBe("campaign")
    expect(viewFromHash("#/templates")).toBe("templates")
    expect(viewFromHash("#/audit-logs")).toBe("audit-logs")
  })

  it("tolerates a missing slash, trailing slash and query string", () => {
    expect(viewFromHash("#customers")).toBe("customers")
    expect(viewFromHash("#/customers/")).toBe("customers")
    expect(viewFromHash("#/customers?page=2")).toBe("customers")
  })

  it("falls back to the default view for empty or unknown hashes", () => {
    expect(viewFromHash("")).toBe(DEFAULT_VIEW)
    expect(viewFromHash("#")).toBe(DEFAULT_VIEW)
    expect(viewFromHash("#/does-not-exist")).toBe(DEFAULT_VIEW)
  })

  it("recognises only canonical hashes", () => {
    expect(isKnownHash("#/overview")).toBe(true)
    expect(isKnownHash("#/overview/")).toBe(false)
    expect(isKnownHash("")).toBe(false)
  })
})
