import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { z } from "zod";

import { api, unwrap, type Schema } from "@/api";

export type AuditLog = Schema<"AuditLogRead">;

export const auditSearchSchema = z.object({
  page: z.coerce.number().int().min(1).catch(1).default(1),
  action: z.string().max(100).optional().catch(undefined),
  resource_type: z.string().max(50).optional().catch(undefined),
  outcome: z.enum(["success", "failure", "denied"]).optional().catch(undefined),
  occurred_from: z.string().optional().catch(undefined),
  occurred_to: z.string().optional().catch(undefined),
});
export type AuditSearch = z.infer<typeof auditSearchSchema>;

export const PAGE_SIZE = 25;

/** Convert a `YYYY-MM-DD` date input to an ISO instant (start/end of that local day). */
function dayBoundary(value: string | undefined, end: boolean): string | undefined {
  if (!value) return undefined;
  const date = new Date(`${value}T${end ? "23:59:59.999" : "00:00:00"}`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function useAuditLogs(search: AuditSearch) {
  return useQuery({
    queryKey: ["audit", "list", search],
    queryFn: () =>
      unwrap(
        api.GET("/audit-logs", {
          params: {
            query: {
              page: search.page,
              page_size: PAGE_SIZE,
              action: search.action || undefined,
              resource_type: search.resource_type || undefined,
              outcome: search.outcome,
              occurred_from: dayBoundary(search.occurred_from, false),
              occurred_to: dayBoundary(search.occurred_to, true),
            },
          },
        }),
      ),
    placeholderData: keepPreviousData,
  });
}
