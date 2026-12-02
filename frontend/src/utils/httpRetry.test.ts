import { describe, expect, it } from "vitest"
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
    expect(calls).toBe(1)
    expect(a).toBe("token-1")
    expect(b).toBe("token-1")
    expect(c).toBe("token-1")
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

    await expect(single()).rejects.toThrow(/boom/)
    const second = await single()
    expect(calls).toBe(2)
    expect(second).toBe("ok-2")
  })
})

describe("normalizeApiPath", () => {
  it("prefixes unversioned paths with /v1", () => {
    expect(normalizeApiPath("/campaigns")).toBe("/v1/campaigns")
    expect(normalizeApiPath("templates/123")).toBe("/v1/templates/123")
    expect(normalizeApiPath("/v1/stats/overview")).toBe("/v1/stats/overview")
  })

  it("rejects empty paths or duplicate /v1 prefixes", () => {
    expect(() => normalizeApiPath("   ")).toThrow(/empty/)
    expect(() => normalizeApiPath("/v1/v1/campaigns")).toThrow(/duplicate/)
  })
})

describe("isRetryableDbUnavailable", () => {
  it("matches HTTP 503 or DB_UNAVAILABLE code", () => {
    expect(isRetryableDbUnavailable(503)).toBe(true)
    expect(isRetryableDbUnavailable(500, "DB_UNAVAILABLE")).toBe(true)
    expect(isRetryableDbUnavailable(409, "CONFLICT")).toBe(false)
  })
})

describe("sleepWithAbort", () => {
  it("rejects immediately when signal is aborted", async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(sleepWithAbort(50, controller.signal)).rejects.toMatchObject({
      name: "AbortError",
    })
  })
})

describe("parseJwtPayload", () => {
  it("decodes valid JWT claims safely and returns null on malformed tokens", () => {
    const payload = Buffer.from(
      JSON.stringify({ sub: "user-123", email: "qa@example.com" }),
      "utf8",
    ).toString("base64url")
    const fakeJwt = `eyJhbGciOiJSUzI1NiJ9.${payload}.sig`
    expect(parseJwtPayload(fakeJwt)).toEqual({
      sub: "user-123",
      email: "qa@example.com",
    })
    expect(parseJwtPayload("not-a-jwt")).toBeNull()
    expect(parseJwtPayload("a.invalid_json.c")).toBeNull()
  })
})
