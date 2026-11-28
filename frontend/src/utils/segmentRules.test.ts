import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  buildSimpleRule,
  formatRulesSummary,
  parseRulesJson,
} from "./segmentRules.ts"

describe("buildSimpleRule", () => {
  it("converts numeric fields/ops to numbers while keeping text trimmed", () => {
    assert.deepEqual(buildSimpleRule("points", "gte", " 200 "), {
      field: "points",
      op: "gte",
      value: 200,
    })
    assert.deepEqual(buildSimpleRule("city", "eq", " Da Nang "), {
      field: "city",
      op: "eq",
      value: "Da Nang",
    })
  })
})

describe("parseRulesJson", () => {
  it("accepts plain JSON objects and rejects arrays/primitives", () => {
    assert.deepEqual(parseRulesJson('{"tier":"gold"}'), {
      ok: true,
      value: { tier: "gold" },
    })
    assert.equal(parseRulesJson("[1, 2]").ok, false)
    assert.equal(parseRulesJson("{bad json").ok, false)
  })
})

describe("formatRulesSummary", () => {
  it("formats empty, simple, and custom rule objects clearly", () => {
    assert.equal(formatRulesSummary({}), "All / manual membership")
    assert.equal(
      formatRulesSummary({ field: "tier", op: "eq", value: "gold" }),
      "tier = gold",
    )
    assert.equal(formatRulesSummary({ tier: "gold" }), '{"tier":"gold"}')
  })
})
