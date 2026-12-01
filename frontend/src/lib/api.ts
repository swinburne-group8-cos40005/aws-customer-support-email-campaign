import { getIdToken, notifyAuthExpired, refreshIdToken } from "@/lib/auth"
import { config } from "@/lib/config"
import {
  isRetryableDbUnavailable,
  normalizeApiPath,
  sleepWithAbort,
} from "@/utils/httpRetry"
import {
  type CustomerAttributes,
  type CustomerAttributeValue,
} from "@/utils/customerAttributes"

export type { CustomerAttributes, CustomerAttributeValue }

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message)
    this.name = "ApiError"
  }
}

type ErrorEnvelope = {
  error?: {
    code?: string
    message?: string
    details?: unknown
  }
}

export type ApiRequestOptions = {
  method?: string
  query?: Record<string, string | number | undefined>
  body?: unknown
  signal?: AbortSignal
  headers?: HeadersInit
}

const DB_RETRY_DELAYS_MS = [600, 1400]

function buildUrl(
  path: string,
  query?: Record<string, string | number | undefined>,
): string {
  const normalizedPath = normalizeApiPath(path)
  if (!config.apiBaseUrl) {
    throw new ApiError("API base URL is not configured.", "CONFIG_ERROR", 0)
  }

  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== "") {
      params.set(key, String(value))
    }
  }
  const qs = params.toString()
  return `${config.apiBaseUrl}${normalizedPath}${qs ? `?${qs}` : ""}`
}

async function parseBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined
  const text = await response.text()
  if (!text) return undefined

  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/**
 * Shared HTTP client for all Campaign API (`/v1/*`) endpoints:
 * - attaches Cognito ID token as Bearer JWT
 * - retries transient 503 / DB_UNAVAILABLE responses up to 2 times
 * - performs single-flight token refresh and single retry on 401
 * - parses standard backend `{ error: { code, message, details } }` envelopes
 */
export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const url = buildUrl(path, options.query)
  const method = options.method ?? (options.body !== undefined ? "POST" : "GET")
  const serializedBody =
    options.body === undefined
      ? undefined
      : typeof options.body === "string"
        ? options.body
        : JSON.stringify(options.body)

  const getTokenOrThrow = async (): Promise<string> => {
    let token: string | null
    try {
      token = await getIdToken()
    } catch (cause) {
      throw new ApiError(
        cause instanceof Error
          ? cause.message
          : "Your session has expired. Please sign in again.",
        "AUTH_REQUIRED",
        401,
      )
    }

    if (!token) {
      throw new ApiError("Sign in is required.", "AUTH_REQUIRED", 401)
    }
    return token
  }

  const executeAttempt = async (token: string): Promise<Response> => {
    const headers = new Headers(options.headers)
    headers.set("Authorization", `Bearer ${token}`)
    headers.set("Accept", "application/json")
    if (serializedBody !== undefined) {
      headers.set("Content-Type", "application/json")
    }

    try {
      return await fetch(url, {
        method,
        headers,
        body: serializedBody,
        signal: options.signal,
      })
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        throw err
      }
      throw new ApiError(
        "Could not reach the API. Check your connection and retry.",
        "NETWORK_ERROR",
        0,
      )
    }
  }

  let token = await getTokenOrThrow()
  let authRefreshed = false

  for (let dbAttempt = 0; ; dbAttempt++) {
    let response = await executeAttempt(token)

    if (response.status === 401 && !authRefreshed) {
      authRefreshed = true
      try {
        token = await refreshIdToken()
      } catch (cause) {
        throw new ApiError(
          cause instanceof Error
            ? cause.message
            : "Your session has expired. Please sign in again.",
          "AUTH_REQUIRED",
          401,
        )
      }
      response = await executeAttempt(token)
    }

    const payload = await parseBody(response)
    const envelope = payload as ErrorEnvelope | undefined

    if (response.status === 401) {
      notifyAuthExpired()
      throw new ApiError(
        envelope?.error?.message ?? "Your session is not authorized. Please sign in again.",
        envelope?.error?.code ?? "AUTH_REQUIRED",
        401,
        envelope?.error?.details,
      )
    }

    if (
      isRetryableDbUnavailable(response.status, envelope?.error?.code) &&
      dbAttempt < DB_RETRY_DELAYS_MS.length
    ) {
      await sleepWithAbort(DB_RETRY_DELAYS_MS[dbAttempt], options.signal)
      continue
    }

    if (!response.ok) {
      const message = isRetryableDbUnavailable(response.status, envelope?.error?.code)
        ? "The database is starting up or temporarily unavailable. Please try again in a moment."
        : envelope?.error?.message ?? `Request failed (${response.status}).`

      throw new ApiError(
        message,
        envelope?.error?.code ?? `HTTP_${response.status}`,
        response.status,
        envelope?.error?.details,
      )
    }

    return payload as T
  }
}

export type ApiTemplate = {
  templateId: string
  name: string
  subjectTemplate: string
  bodyHtml: string | null
  bodyText: string | null
  createdAt?: string
  updatedAt?: string
}

export type CreateTemplateBody = {
  name: string
  subjectTemplate: string
  bodyHtml?: string
  bodyText?: string
}

export type UpdateTemplateBody = {
  name?: string
  subjectTemplate?: string
  bodyHtml?: string
  bodyText?: string
}

export type ApiSegment = {
  segmentId: string
  name: string
  description: string | null
  rules?: Record<string, unknown>
  createdAt?: string
}

export type CreateSegmentBody = {
  name: string
  description?: string
  rules: Record<string, unknown>
}

export type UpdateSegmentBody = Partial<CreateSegmentBody>

export type AddSegmentCustomersResponse = {
  addedCount: number
}

export type SegmentPreview = {
  segmentId: string
  segmentName: string
  estimatedRecipients: number
  suppressedExcluded: number
  netAudience: number
  calculatedAt: string
}

export type CampaignStatus =
  | "draft"
  | "scheduled"
  | "sending"
  | "completed"
  | "failed"
  | "cancelled"

export type DispatchMode = "scheduled" | "immediate"

export type Campaign = {
  campaignId: string
  name: string
  templateId: string
  segmentId: string
  status: CampaignStatus
  dispatchMode?: DispatchMode
  scheduledAt: string | null
  createdBy?: string
  createdAt?: string
  updatedAt?: string
}

export type CampaignDetail = Campaign & {
  template: {
    templateId: string
    name: string
    subjectTemplate: string
  }
  segment: {
    segmentId: string
    name: string
  }
}

export type CampaignListResponse = {
  data: Campaign[]
  pagination: {
    currentPage: number
    totalPages: number
    totalItems: number
  }
}

export type ListCampaignsQuery = {
  status?: CampaignStatus
  page?: number
  limit?: number
}

export type CampaignDraftBody = {
  name: string
  templateId: string
  segmentId: string
}

export type EmailSendStatus =
  | "pending"
  | "queued"
  | "sent"
  | "delivered"
  | "bounced"
  | "complained"
  | "failed"

export type EmailLogEntry = {
  emailLogId: string
  recipientEmail: string
  sendStatus: EmailSendStatus
  sesMessageId: string | null
  attemptCount: number
  updatedAt: string
}

export type CampaignLogsResponse = {
  campaignId: string
  logs: EmailLogEntry[]
}

export type ApiCustomer = {
  customerId: string
  email: string
  firstName: string | null
  attributes: CustomerAttributes
  createdAt: string
}

export type CustomerListResponse = {
  data: ApiCustomer[]
  pagination: {
    currentPage: number
    totalPages: number
    totalItems: number
  }
}

export type ListCustomersQuery = {
  search?: string
  page?: number
  limit?: number
}

export type CreateCustomerBody = {
  email: string
  firstName?: string | null
  attributes?: CustomerAttributes
}

export type UpdateCustomerBody = {
  email?: string
  firstName?: string | null
  attributes?: CustomerAttributes
}

export type ApiOptOutReason = "customer_requested" | "manual_opt_out"

export type SuppressionReason =
  | "bounce"
  | "complaint"
  | "customer_requested"
  | "manual_opt_out"

export type CustomerPreferences = {
  customerId: string
  email: string
  isOptedOut: boolean
  reason: SuppressionReason | null
  suppressedAt: string | null
}

export type UpdateCustomerPreferencesBody =
  | { isOptedOut: true; reason?: ApiOptOutReason }
  | { isOptedOut: false }

export type AuditEntityType =
  | "campaign"
  | "template"
  | "segment"
  | "customer"
  | "customer_preference"

export type AuditLogEntry = {
  auditLogId: string
  userId: string
  action: string
  entityType: string
  entityId: string
  changes: {
    before?: Record<string, unknown> | null
    after?: Record<string, unknown> | null
    [key: string]: unknown
  }
  createdAt: string
}

export type AuditLogFilters = {
  entityType?: string
  entityId?: string
  userId?: string
  cursor?: string
  limit?: number
}

export type AuditLogListResponse = {
  data: AuditLogEntry[]
  nextCursor: string | null
}

export const campaignApi = {
  // Templates (5 endpoints)
  async templates(signal?: AbortSignal): Promise<ApiTemplate[]> {
    return (await apiRequest<{ data: ApiTemplate[] }>("/templates", { signal })).data
  },

  getTemplate(id: string, signal?: AbortSignal): Promise<ApiTemplate> {
    return apiRequest(`/templates/${encodeURIComponent(id)}`, { signal })
  },

  createTemplate(body: CreateTemplateBody): Promise<ApiTemplate> {
    return apiRequest("/templates", { method: "POST", body })
  },

  updateTemplate(id: string, body: UpdateTemplateBody): Promise<ApiTemplate> {
    return apiRequest(`/templates/${encodeURIComponent(id)}`, {
      method: "PUT",
      body,
    })
  },

  deleteTemplate(id: string): Promise<void> {
    return apiRequest(`/templates/${encodeURIComponent(id)}`, {
      method: "DELETE",
    })
  },

  // Segments
  async segments(signal?: AbortSignal): Promise<ApiSegment[]> {
    return (await apiRequest<{ data: ApiSegment[] }>("/segments", { signal })).data
  },

  createSegment(body: CreateSegmentBody): Promise<ApiSegment> {
    return apiRequest("/segments", { method: "POST", body })
  },

  updateSegment(id: string, body: UpdateSegmentBody): Promise<ApiSegment> {
    return apiRequest(`/segments/${encodeURIComponent(id)}`, { method: "PUT", body })
  },

  deleteSegment(id: string): Promise<void> {
    return apiRequest(`/segments/${encodeURIComponent(id)}`, { method: "DELETE" })
  },

  segmentCustomers(
    id: string,
    query: ListCustomersQuery = {},
    signal?: AbortSignal,
  ): Promise<CustomerListResponse> {
    return apiRequest(`/segments/${encodeURIComponent(id)}/customers`, {
      query: {
        search: query.search,
        page: query.page,
        limit: query.limit,
      },
      signal,
    })
  },

  addSegmentCustomers(
    id: string,
    customerIds: string[],
  ): Promise<AddSegmentCustomersResponse> {
    return apiRequest(`/segments/${encodeURIComponent(id)}/customers`, {
      method: "POST",
      body: { customerIds },
    })
  },

  removeSegmentCustomer(id: string, customerId: string): Promise<void> {
    return apiRequest(
      `/segments/${encodeURIComponent(id)}/customers/${encodeURIComponent(customerId)}`,
      { method: "DELETE" },
    )
  },

  previewSegment(segmentId: string, signal?: AbortSignal): Promise<SegmentPreview> {
    return apiRequest(`/segments/${encodeURIComponent(segmentId)}/preview`, {
      method: "POST",
      signal,
    })
  },

  // Campaigns (9 endpoints)
  listCampaigns(
    query: ListCampaignsQuery = {},
    signal?: AbortSignal,
  ): Promise<CampaignListResponse> {
    return apiRequest("/campaigns", {
      query: {
        status: query.status,
        page: query.page,
        limit: query.limit,
      },
      signal,
    })
  },

  getCampaign(id: string, signal?: AbortSignal): Promise<CampaignDetail> {
    return apiRequest(`/campaigns/${encodeURIComponent(id)}`, { signal })
  },

  createDraft(body: CampaignDraftBody): Promise<Campaign> {
    return apiRequest("/campaigns", { method: "POST", body })
  },

  updateDraft(id: string, body: Partial<CampaignDraftBody>): Promise<Campaign> {
    return apiRequest(`/campaigns/${encodeURIComponent(id)}`, {
      method: "PUT",
      body,
    })
  },

  deleteCampaign(id: string): Promise<void> {
    return apiRequest(`/campaigns/${encodeURIComponent(id)}`, {
      method: "DELETE",
    })
  },

  schedule(id: string, scheduledAt: string): Promise<Campaign> {
    return apiRequest(`/campaigns/${encodeURIComponent(id)}/schedule`, {
      method: "POST",
      body: { scheduledAt },
    })
  },

  sendNow(id: string): Promise<Campaign> {
    return apiRequest(`/campaigns/${encodeURIComponent(id)}/send`, {
      method: "POST",
    })
  },

  cancel(id: string): Promise<Campaign> {
    return apiRequest(`/campaigns/${encodeURIComponent(id)}/cancel`, {
      method: "POST",
    })
  },

  getCampaignLogs(id: string, signal?: AbortSignal): Promise<CampaignLogsResponse> {
    return apiRequest(`/campaigns/${encodeURIComponent(id)}/logs`, { signal })
  },

  // Customers (5 endpoints)
  listCustomers(
    query: ListCustomersQuery = {},
    signal?: AbortSignal,
  ): Promise<CustomerListResponse> {
    return apiRequest("/customers", {
      query: {
        search: query.search,
        page: query.page,
        limit: query.limit,
      },
      signal,
    })
  },

  getCustomer(id: string, signal?: AbortSignal): Promise<ApiCustomer> {
    return apiRequest(`/customers/${encodeURIComponent(id)}`, { signal })
  },

  createCustomer(body: CreateCustomerBody): Promise<ApiCustomer> {
    return apiRequest("/customers", { method: "POST", body })
  },

  updateCustomer(
    id: string,
    body: UpdateCustomerBody,
  ): Promise<ApiCustomer> {
    return apiRequest(`/customers/${encodeURIComponent(id)}`, {
      method: "PUT",
      body,
    })
  },

  deleteCustomer(id: string): Promise<void> {
    return apiRequest(`/customers/${encodeURIComponent(id)}`, {
      method: "DELETE",
    })
  },

  // Customer Preferences (2 endpoints)
  getCustomerPreferences(
    customerId: string,
    signal?: AbortSignal,
  ): Promise<CustomerPreferences> {
    return apiRequest(
      `/customers/${encodeURIComponent(customerId)}/preferences`,
      { signal },
    )
  },

  updateCustomerPreferences(
    customerId: string,
    body: UpdateCustomerPreferencesBody,
  ): Promise<CustomerPreferences> {
    return apiRequest(
      `/customers/${encodeURIComponent(customerId)}/preferences`,
      { method: "PUT", body },
    )
  },

  // Audit Logs (1 endpoint)
  listAuditLogs(
    filters: AuditLogFilters = {},
    signal?: AbortSignal,
  ): Promise<AuditLogListResponse> {
    return apiRequest("/audit-logs", {
      query: {
        entityType: filters.entityType,
        entityId: filters.entityId,
        userId: filters.userId,
        cursor: filters.cursor,
        limit: filters.limit,
      },
      signal,
    })
  },
}
