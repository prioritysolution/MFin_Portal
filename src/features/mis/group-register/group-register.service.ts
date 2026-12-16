import "server-only";
import { z } from "zod";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { requireAuthSession } from "@/lib/auth/bff-scope";
import { clearAuthSession } from "@/lib/auth/session";
import { isoDateToApi } from "@/lib/date-format";
import type { GroupRegisterResult } from "./group-register.types";
import { nextReportPage } from "@/features/mis/customer-reports/report-pagination";

const positive = z.coerce.number().int().positive();
const nonnegative = z.coerce.number().int().nonnegative();
const optionalDate = z.iso.date().optional();
export const groupRegisterQuerySchema = z.object({
  as_on_date: z.iso.date(), from_date: optionalDate, to_date: optionalDate,
  branch_id: positive.optional(), group_id: positive.optional(), page: positive.default(1), per_page: positive.max(200).default(50),
}).refine((value) => !value.from_date || !value.to_date || value.from_date <= value.to_date);
const text = z.string().nullish().transform((value) => value?.trim() ?? "");
const rowSchema = z.object({
  group_id: positive, group_code: text, ref_no: text, group_name: text, branch_name: text,
  formation_date: z.string().nullish(), member_no: nonnegative, address: text,
  fo_name: text, meeting_day: z.union([z.string(), z.number()]).nullish(), meeting_time: text,
  status_cd: z.preprocess((value) => value == null || value === "" ? null : value, z.coerce.number().int().nullable()),
  status: z.string().nullish(),
});
const listSchema = z.object({ success: z.literal(true), data: z.array(rowSchema), meta: z.object({
  total: nonnegative, page: positive, per_page: positive, last_page: nonnegative, next_page: positive.nullable().optional(),
}) });

export async function listGroupRegister(input: unknown, signal?: AbortSignal): Promise<GroupRegisterResult> {
  const parsed = groupRegisterQuerySchema.safeParse(input);
  if (!parsed.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid report filters" });
  const { token } = await requireAuthSession();
  const q = parsed.data;
  try {
    const payload = await api.get<unknown>(endpoints.reports.groupRegister, {
      accessToken: token, expectEnvelope: false, signal,
      searchParams: { ...q, as_on_date: isoDateToApi(q.as_on_date), from_date: isoDateToApi(q.from_date), to_date: isoDateToApi(q.to_date) },
    });
    const result = listSchema.safeParse(payload);
    if (!result.success) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Unexpected group register response" });
    if (result.data.meta.page !== q.page) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "The report returned an unexpected page" });
    return {
      items: result.data.data.map((row) => ({
        groupId: row.group_id, groupCode: row.group_code, referenceNo: row.ref_no, groupName: row.group_name, branchName: row.branch_name,
        formationDate: row.formation_date ?? null, memberCount: row.member_no, address: row.address,
        officerName: row.fo_name, meetingDay: row.meeting_day == null ? "" : String(row.meeting_day),
        meetingTime: row.meeting_time, statusCode: row.status_cd, status: row.status?.trim() || null,
      })),
      meta: { total: result.data.meta.total, page: result.data.meta.page, perPage: result.data.meta.per_page,
        lastPage: Math.max(1, result.data.meta.last_page), nextPage: nextReportPage(result.data.meta, result.data.data.length) },
    };
  } catch (error) {
    if (error instanceof ApiError && error.isUnauthorized) await clearAuthSession();
    throw error;
  }
}

export async function exportGroupRegister(input: unknown, format: "xlsx" | "pdf", scope: "page" | "all", signal: AbortSignal) {
  const parsed = groupRegisterQuerySchema.safeParse(input);
  if (!parsed.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid report filters" });
  const { token } = await requireAuthSession();
  return api.get<{ data: ArrayBuffer; contentDisposition: string | null; contentType: string }>(endpoints.reports.groupRegister, {
    accessToken: token, signal, responseType: "binary",
    headers: { Accept: format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
    searchParams: { ...parsed.data, format, export_scope: scope },
  });
}
