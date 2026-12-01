import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  createSingleFlight,
  isRetryableDbUnavailable,
  normalizeApiPath,
  parseJwtPayload,
  sleepWithAbort,
} from "./httpRetry.ts"

describe("createSingleFlight", () => {
  it("deduplicates concurrent in-flight invocations", async () => {
    let calls = 0
    const single = createSingleFlight(async () => {
      calls += 1
      await new Promise((resolve) => setTimeout(resolve, 20))
      return `token-${calls}`
    })

    const [a, b, c] = await Promise.all([single(), single(), single()])
    assert.equal(calls, 1)
    assert.equal(a, "token-1")
    assert.equal(b, "token-1")
    assert.equal(c, "token-1")
  })

  it("releases the slot after settling so subsequent calls re-run", async () => {
    let calls = 0
    let shouldFail = true
    const single = createSingleFlight(async () => {
      calls += 1
      if (shouldFail) {
        shouldFail = false
        throw new Error("boom")
      }
      return `ok-${calls}`
    })

    await assert.rejects(() => single(), /boom/)
    const second = await single()
    assert.equal(calls, 2)
    assert.equal(second, "ok-2")
  })
})

describe("normalizeApiPath", () => {
  it("prefixes unversioned paths with /v1", () => {
    assert.equal(normalizeApiPath("/campaigns"), "/v1/campaigns")
    assert.equal(normalizeApiPath("templates/123"), "/v1/templates/123")
    assert.equal(normalizeApiPath("/v1/stats/overview"), "/v1/stats/overview")
  })

  it("rejects empty paths or duplicate /v1 prefixes", () => {
    assert.throws(() => normalizeApiPath("   "), /empty/)
    assert.throws(() => normalizeApiPath("/v1/v1/campaigns"), /duplicate/)
  })
})

describe("isRetryableDbUnavailable", () => {
  it("matches HTTP 503 or DB_UNAVAILABLE code", () => {
    assert.equal(isRetryableDbUnavailable(503), true)
    assert.equal(isRetryableDbUnavailable(500, "DB_UNAVAILABLE"), true)
    assert.equal(isRetryableDbUnavailable(409, "CONFLICT"), false)
  })
})

describe("sleepWithAbort", () => {
  it("rejects immediately when signal is aborted", async () => {
    const controller = new AbortController()
    controller.abort()
    await assert.rejects(
      () => sleepWithAbort(50, controller.signal),
      (err: unknown) => err instanceof DOMException && err.name === "AbortError",
    )
  })
})

describe("parseJwtPayload", () => {
  it("decodes valid JWT claims safely and returns null on malformed tokens", () => {
    const payload = Buffer.from(
      JSON.stringify({ sub: "user-123", email: "qa@example.com" }),
      "utf8",
    ).toString("base64url")
    const fakeJwt = `eyJhbGciOiJSUzI1NiJ9.${payload}.sig`
    assert.deepEqual(parseJwtPayload(fakeJwt), {
      sub: "user-123",
      email: "qa@example.com",
    })
    assert.equal(parseJwtPayload("not-a-jwt"), null)
    assert.equal(parseJwtPayload("a.invalid_json.c"), null)
  })
})
