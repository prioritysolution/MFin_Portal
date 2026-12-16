import "server-only";
import { z } from "zod";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { requireAuthSession } from "@/lib/auth/bff-scope";
import { groupRegisterQuerySchema } from "@/features/mis/group-register/group-register.service";
import { reportRequest } from "./report.service";
import type { ReportKind } from "./report.types";

const reports = { "group-register": "group-register", "group-members": "group-member-report", "new-customers": "new-customer-report", "savings-collection": "savings-collection", "loan-collection": "loan-collection", "collection-summary": "collection-summary" } as const;
export type ExportKind = keyof typeof reports;
export const exportKinds = Object.keys(reports) as ExportKind[];
export const exportIdSchema = z.uuid();
const statusSchema = z.object({ export_id: exportIdSchema, status: z.enum(["queued", "running", "ready", "failed"]), rows_processed: z.coerce.number().int().nonnegative(), total_rows: z.coerce.number().int().nonnegative().nullable(), expires_at: z.string().nullish(), message: z.string().nullish(), download_path: z.string().nullish() });
const submitSchema = statusSchema.extend({
  status: z.literal("queued"),
  rows_processed: z.coerce.number().int().nonnegative().default(0),
  total_rows: z.coerce.number().int().nonnegative().nullable().default(null),
});
type Upstream = { data: unknown; retryAfter: string | null };
function parseStatus(result: Upstream, submission = false) {
  const envelope = result.data && typeof result.data === "object" && "success" in result.data ? result.data as { success: unknown; data?: unknown } : null;
  if (envelope && envelope.success !== true) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Report export was not accepted" });
  const parsed = (submission ? submitSchema : statusSchema).safeParse(envelope ? envelope.data : result.data);
  if (!parsed.success) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Unexpected report export status" });
  const seconds = Number(result.retryAfter);
  return { ...parsed.data, retryAfter: Number.isFinite(seconds) && seconds > 0 ? Math.max(1, Math.min(seconds, 2_147_000)) : 3 };
}
export async function submitReportExport(kind: ExportKind, format: "xlsx" | "pdf", input: Record<string, unknown>, signal: AbortSignal) {
  let filters: Record<string, unknown>;
  if (kind === "group-register") {
    const parsed = groupRegisterQuerySchema.safeParse(input);
    if (!parsed.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid report filters" });
    filters = { ...parsed.data };
  } else filters = { ...reportRequest(kind as ReportKind, input).params };
  delete filters.page; delete filters.per_page;
  const { token } = await requireAuthSession();
  return parseStatus(await api.post<Upstream>(endpoints.reports.exportSubmit, { ...filters, report: reports[kind], format }, { accessToken: token, signal, expectEnvelope: false, includeRetryAfter: true }), true);
}
export async function reportExportStatus(id: string, signal: AbortSignal) {
  const { token } = await requireAuthSession();
  const status = parseStatus(await api.get<Upstream>(endpoints.reports.exportStatus, { accessToken: token, signal, expectEnvelope: false, includeRetryAfter: true, searchParams: { export_id: id } }));
  if (status.export_id !== id) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Unexpected report export ID" });
  return status;
}
export async function downloadReportExport(id: string, signal: AbortSignal) {
  const { token } = await requireAuthSession();
  return api.get<{ data: ArrayBuffer; contentDisposition: string | null; contentType: string }>(endpoints.reports.exportDownload, { accessToken: token, signal, responseType: "binary", headers: { Accept: "application/pdf, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }, searchParams: { export_id: id } });
}
