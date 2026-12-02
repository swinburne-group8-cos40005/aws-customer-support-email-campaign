import { describe, expect, it } from "vitest"
import {
  buildSimpleRule,
  formatRulesSummary,
  parseRulesJson,
} from "./segmentRules.ts"

describe("buildSimpleRule", () => {
  it("converts numeric fields/ops to numbers while keeping text trimmed", () => {
    expect(buildSimpleRule("points", "gte", " 200 ")).toEqual({
      field: "points",
      op: "gte",
      value: 200,
    })
    expect(buildSimpleRule("city", "eq", " Da Nang ")).toEqual({
      field: "city",
      op: "eq",
      value: "Da Nang",
    })
  })
})

describe("parseRulesJson", () => {
  it("accepts plain JSON objects and rejects arrays/primitives", () => {
    expect(parseRulesJson('{"tier":"gold"}')).toEqual({
      ok: true,
      value: { tier: "gold" },
    })
    expect(parseRulesJson("[1, 2]").ok).toBe(false)
    expect(parseRulesJson("{bad json").ok).toBe(false)
  })
})

describe("formatRulesSummary", () => {
  it("formats empty, simple, and custom rule objects clearly", () => {
    expect(formatRulesSummary({})).toBe("All / manual membership")
    expect(
      formatRulesSummary({ field: "tier", op: "eq", value: "gold" }),
    ).toBe("tier = gold")
    expect(formatRulesSummary({ tier: "gold" })).toBe('{"tier":"gold"}')
  })
})
