import {
  campaignApi,
  type AuditLogEntry,
  type AuditLogFilters,
  type AuditLogListResponse,
} from "@/lib/api"

export type AuditLog = AuditLogEntry
export type AuditLogResponse = AuditLogListResponse
export type { AuditLogFilters }

export async function getAuditLogs(
  filters: AuditLogFilters = {},
  signal?: AbortSignal,
): Promise<AuditLogResponse> {
  return campaignApi.listAuditLogs(filters, signal)
}
