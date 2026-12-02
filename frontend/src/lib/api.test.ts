import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

vi.mock("@/lib/auth", () => ({
  getIdToken: vi.fn(),
  refreshIdToken: vi.fn(),
  notifyAuthExpired: vi.fn(),
}))

vi.mock("@/utils/httpRetry", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/utils/httpRetry")>()
  return { ...actual, sleepWithAbort: vi.fn(() => Promise.resolve()) }
})

import { ApiError, apiRequest, campaignApi, type ApiCustomer } from "@/lib/api"
import { getIdToken, notifyAuthExpired, refreshIdToken } from "@/lib/auth"

const fetchMock = vi.fn<typeof fetch>()

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  })
}

function requestInit(call = 0): RequestInit {
  return fetchMock.mock.calls[call][1] as RequestInit
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock)
  fetchMock.mockReset()
  vi.mocked(getIdToken).mockReset().mockResolvedValue("token-1")
  vi.mocked(refreshIdToken).mockReset().mockResolvedValue("token-2")
  vi.mocked(notifyAuthExpired).mockReset()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("apiRequest request building", () => {
  it("normalizes the path, keeps defined query values and attaches auth", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ data: [] }))

    await apiRequest("/templates", {
      query: { page: 2, search: "", limit: undefined },
    })

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.test.example/v1/templates?page=2",
    )
    const headers = new Headers(requestInit().headers)
    expect(headers.get("Authorization")).toBe("Bearer token-1")
    expect(headers.get("Accept")).toBe("application/json")
    expect(headers.get("Content-Type")).toBeNull()
  })

  it("serializes object bodies and switches to POST", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ customerId: "c-1" }))

    await apiRequest("/customers", { body: { email: "a@example.com" } })

    expect(requestInit().method).toBe("POST")
    expect(requestInit().body).toBe('{"email":"a@example.com"}')
    expect(new Headers(requestInit().headers).get("Content-Type")).toBe(
      "application/json",
    )
  })

  it("passes string bodies through untouched and honours an explicit method", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}))

    await apiRequest("/templates", { method: "PUT", body: "raw" })

    expect(requestInit().method).toBe("PUT")
    expect(requestInit().body).toBe("raw")
  })

  it("returns undefined for 204 and for a non-JSON success body", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }))
    await expect(
      apiRequest("/campaigns/c-1", { method: "DELETE" }),
    ).resolves.toBeUndefined()

    fetchMock.mockResolvedValueOnce(new Response("not json", { status: 200 }))
    await expect(apiRequest("/campaigns/c-1")).resolves.toBeUndefined()
  })
})

describe("apiRequest authentication failures", () => {
  it("rejects with AUTH_REQUIRED when no token is available", async () => {
    vi.mocked(getIdToken).mockResolvedValue(null)

    await expect(apiRequest("/templates")).rejects.toMatchObject({
      name: "ApiError",
      code: "AUTH_REQUIRED",
      status: 401,
      message: "Sign in is required.",
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it("wraps token lookup errors as AUTH_REQUIRED", async () => {
    vi.mocked(getIdToken).mockRejectedValue("offline")

    await expect(apiRequest("/templates")).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
      message: "Your session has expired. Please sign in again.",
    })
  })

  it("refreshes once on 401 and replays the request with the new token", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ error: { code: "AUTH_REQUIRED" } }, 401),
      )
      .mockResolvedValueOnce(jsonResponse({ data: [] }))

    await expect(apiRequest("/templates")).resolves.toEqual({ data: [] })

    expect(refreshIdToken).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(new Headers(requestInit(1).headers).get("Authorization")).toBe(
      "Bearer token-2",
    )
    expect(notifyAuthExpired).not.toHaveBeenCalled()
  })

  it("notifies and throws the envelope when the refresh does not help", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: "TOKEN_REVOKED",
            message: "Token revoked.",
            details: { reason: "rotation" },
          },
        },
        401,
      ),
    )

    await expect(apiRequest("/templates")).rejects.toMatchObject({
      name: "ApiError",
      code: "TOKEN_REVOKED",
      status: 401,
      message: "Token revoked.",
      details: { reason: "rotation" },
    })
    expect(notifyAuthExpired).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("wraps a failed refresh and a refresh without message", async () => {
    fetchMock.mockResolvedValue(jsonResponse({}, 401))
    vi.mocked(refreshIdToken).mockRejectedValue(new Error("Refresh failed."))

    await expect(apiRequest("/templates")).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
      message: "Refresh failed.",
    })

    fetchMock.mockClear()
    fetchMock.mockResolvedValue(jsonResponse({}, 401))
    vi.mocked(refreshIdToken).mockRejectedValue(undefined)

    await expect(apiRequest("/templates")).rejects.toMatchObject({
      code: "AUTH_REQUIRED",
      message: "Your session has expired. Please sign in again.",
    })
    expect(notifyAuthExpired).not.toHaveBeenCalled()
  })
})

describe("apiRequest retries and error envelopes", () => {
  it("retries a transient 503 and returns the eventual response", async () => {
    fetchMock
      .mockResolvedValueOnce(
        jsonResponse({ error: { code: "DB_UNAVAILABLE" } }, 503),
      )
      .mockResolvedValueOnce(jsonResponse({ ok: true }))

    await expect(apiRequest("/customers")).resolves.toEqual({ ok: true })
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it("retries transient 503s up to two times, then reports the outage", async () => {
    fetchMock.mockImplementation(async () => jsonResponse({}, 503))

    await expect(apiRequest("/customers")).rejects.toMatchObject({
      name: "ApiError",
      code: "HTTP_503",
      status: 503,
      message:
        "The database is starting up or temporarily unavailable. Please try again in a moment.",
    })
    expect(fetchMock).toHaveBeenCalledTimes(3)
  })

  it("uses the backend envelope for a non-retryable error", async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "Email is invalid.",
            details: { field: "email" },
          },
        },
        400,
      ),
    )

    await expect(apiRequest("/customers")).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
      message: "Email is invalid.",
      details: { field: "email" },
    })
  })

  it("falls back to an HTTP status message when the envelope is missing", async () => {
    fetchMock.mockResolvedValue(new Response("", { status: 500 }))

    await expect(apiRequest("/customers")).rejects.toMatchObject({
      code: "HTTP_500",
      status: 500,
      message: "Request failed (500).",
    })
  })

  it("maps transport failures to NETWORK_ERROR but lets AbortError through", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"))

    await expect(apiRequest("/customers")).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      status: 0,
      message: "Could not reach the API. Check your connection and retry.",
    })

    const abort = new DOMException("The operation was aborted.", "AbortError")
    fetchMock.mockRejectedValueOnce(abort)

    await expect(apiRequest("/customers")).rejects.toBe(abort)
  })
})

describe("campaignApi endpoint mapping", () => {
  const customer: ApiCustomer = {
    customerId: "customer-1",
    email: "a@example.com",
    firstName: null,
    attributes: {},
    createdAt: "2026-12-02T00:00:00.000Z",
  }

  beforeEach(() => {
    fetchMock.mockImplementation(async () =>
      jsonResponse({ data: [], pagination: {} }),
    )
  })

  it("maps template and segment mutations to the API contract", async () => {
    await campaignApi.createTemplate({
      name: "Welcome",
      subjectTemplate: "Hi",
    })
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.test.example/v1/templates",
    )
    expect(requestInit(0).method).toBe("POST")
    expect(JSON.parse(String(requestInit(0).body))).toEqual({
      name: "Welcome",
      subjectTemplate: "Hi",
    })

    await campaignApi.updateSegment("segment-1", { name: "VIP" })
    expect(fetchMock.mock.calls[1][0]).toBe(
      "https://api.test.example/v1/segments/segment-1",
    )
    expect(requestInit(1).method).toBe("PUT")

    await campaignApi.removeSegmentCustomer("segment-1", "customer-1")
    expect(fetchMock.mock.calls[2][0]).toBe(
      "https://api.test.example/v1/segments/segment-1/customers/customer-1",
    )
    expect(requestInit(2).method).toBe("DELETE")
  })

  it("maps list queries and unwraps list responses", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        data: [customer],
        pagination: { currentPage: 1, totalPages: 1, totalItems: 1 },
      }),
    )

    const customers = await campaignApi.segmentCustomers("segment-1", {
      search: "an",
      page: 2,
      limit: 10,
    })

    expect(customers.data).toEqual([customer])
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.test.example/v1/segments/segment-1/customers?search=an&page=2&limit=10",
    )
  })

  it("maps audit filters and unwraps template lists", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ data: [], nextCursor: null }),
    )
    await campaignApi.listAuditLogs({ entityType: "campaign", limit: 5 })
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.test.example/v1/audit-logs?entityType=campaign&limit=5",
    )

    fetchMock.mockResolvedValueOnce(jsonResponse({ data: [] }))
    await expect(campaignApi.templates()).resolves.toEqual([])
  })

  const endpointCases: Array<{
    name: string
    call: () => Promise<unknown>
    path: string
    method: string
  }> = [
    {
      name: "getTemplate",
      call: () => campaignApi.getTemplate("t/1"),
      path: "/v1/templates/t%2F1",
      method: "GET",
    },
    {
      name: "updateTemplate",
      call: () => campaignApi.updateTemplate("t-1", { name: "New" }),
      path: "/v1/templates/t-1",
      method: "PUT",
    },
    {
      name: "deleteTemplate",
      call: () => campaignApi.deleteTemplate("t-1"),
      path: "/v1/templates/t-1",
      method: "DELETE",
    },
    {
      name: "segments",
      call: () => campaignApi.segments(),
      path: "/v1/segments",
      method: "GET",
    },
    {
      name: "createSegment",
      call: () =>
        campaignApi.createSegment({ name: "VIP", rules: { tier: "gold" } }),
      path: "/v1/segments",
      method: "POST",
    },
    {
      name: "deleteSegment",
      call: () => campaignApi.deleteSegment("s-1"),
      path: "/v1/segments/s-1",
      method: "DELETE",
    },
    {
      name: "addSegmentCustomers",
      call: () => campaignApi.addSegmentCustomers("s-1", ["c-1"]),
      path: "/v1/segments/s-1/customers",
      method: "POST",
    },
    {
      name: "previewSegment",
      call: () => campaignApi.previewSegment("s-1"),
      path: "/v1/segments/s-1/preview",
      method: "POST",
    },
    {
      name: "listCampaigns",
      call: () =>
        campaignApi.listCampaigns({ status: "draft", page: 2, limit: 5 }),
      path: "/v1/campaigns?status=draft&page=2&limit=5",
      method: "GET",
    },
    {
      name: "getCampaign",
      call: () => campaignApi.getCampaign("c-1"),
      path: "/v1/campaigns/c-1",
      method: "GET",
    },
    {
      name: "createDraft",
      call: () =>
        campaignApi.createDraft({
          name: "Draft",
          templateId: "t-1",
          segmentId: "s-1",
        }),
      path: "/v1/campaigns",
      method: "POST",
    },
    {
      name: "updateDraft",
      call: () => campaignApi.updateDraft("c-1", { name: "Renamed" }),
      path: "/v1/campaigns/c-1",
      method: "PUT",
    },
    {
      name: "deleteCampaign",
      call: () => campaignApi.deleteCampaign("c-1"),
      path: "/v1/campaigns/c-1",
      method: "DELETE",
    },
    {
      name: "schedule",
      call: () => campaignApi.schedule("c-1", "2026-12-03T00:00:00.000Z"),
      path: "/v1/campaigns/c-1/schedule",
      method: "POST",
    },
    {
      name: "sendNow",
      call: () => campaignApi.sendNow("c-1"),
      path: "/v1/campaigns/c-1/send",
      method: "POST",
    },
    {
      name: "cancel",
      call: () => campaignApi.cancel("c-1"),
      path: "/v1/campaigns/c-1/cancel",
      method: "POST",
    },
    {
      name: "getCampaignLogs",
      call: () => campaignApi.getCampaignLogs("c-1"),
      path: "/v1/campaigns/c-1/logs",
      method: "GET",
    },
    {
      name: "listCustomers",
      call: () =>
        campaignApi.listCustomers({ search: "an", page: 1, limit: 10 }),
      path: "/v1/customers?search=an&page=1&limit=10",
      method: "GET",
    },
    {
      name: "getCustomer",
      call: () => campaignApi.getCustomer("c-1"),
      path: "/v1/customers/c-1",
      method: "GET",
    },
    {
      name: "createCustomer",
      call: () => campaignApi.createCustomer({ email: "a@example.com" }),
      path: "/v1/customers",
      method: "POST",
    },
    {
      name: "updateCustomer",
      call: () => campaignApi.updateCustomer("c-1", { firstName: "An" }),
      path: "/v1/customers/c-1",
      method: "PUT",
    },
    {
      name: "deleteCustomer",
      call: () => campaignApi.deleteCustomer("c-1"),
      path: "/v1/customers/c-1",
      method: "DELETE",
    },
    {
      name: "getCustomerPreferences",
      call: () => campaignApi.getCustomerPreferences("c-1"),
      path: "/v1/customers/c-1/preferences",
      method: "GET",
    },
    {
      name: "updateCustomerPreferences",
      call: () =>
        campaignApi.updateCustomerPreferences("c-1", { isOptedOut: false }),
      path: "/v1/customers/c-1/preferences",
      method: "PUT",
    },
    {
      name: "listAuditLogs",
      call: () => campaignApi.listAuditLogs({ userId: "u-1", cursor: "next" }),
      path: "/v1/audit-logs?userId=u-1&cursor=next",
      method: "GET",
    },
  ]

  it.each(endpointCases)("maps $name to $method $path", async (endpoint) => {
    await endpoint.call()

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toBe(
      `https://api.test.example${endpoint.path}`,
    )
    expect(requestInit().method).toBe(endpoint.method)
  })
})

describe("ApiError", () => {
  it("keeps the API details and a stable name", () => {
    const error = new ApiError("Nope", "SOME_CODE", 418, { tea: true })

    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe("ApiError")
    expect(error.message).toBe("Nope")
    expect(error.code).toBe("SOME_CODE")
    expect(error.status).toBe(418)
    expect(error.details).toEqual({ tea: true })
  })
})
