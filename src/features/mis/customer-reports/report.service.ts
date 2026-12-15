import "server-only";
import { z } from "zod";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { requireAuthSession } from "@/lib/auth/bff-scope";
import type { ReportKind, ReportResult } from "./report.types";

const positive = z.coerce.number().int().positive();
const date = z.iso.date();
const base = { branch_id: positive.optional(), page: positive.default(1), per_page: positive.max(200).default(50) };
const customerQuery = z.object({ ...base, as_on_date: date, from_date: date.optional(), to_date: date.optional(), group_id: positive.optional() });
const savingsQuery = z.object({ ...base, from_date: date, to_date: date, report_type: z.enum(["details", "summary"]), group_id: positive.optional(), member_id: positive.optional() });
const scalar = z.union([z.string(), z.number(), z.boolean()]).nullish().transform((value) => value == null ? null : String(value));
const id = z.preprocess((value) => value == null || value === "" ? null : value, positive.nullable());
const code = z.preprocess((value) => value == null || value === "" ? null : value, z.coerce.number().int().nullable());
const row = z.object({
  group_id: id, group_code: scalar, group_name: scalar, member_id: id, member_code: scalar, ref_no: scalar, member_name: scalar,
  father_guardian_name: scalar, date_of_birth: scalar, gender: scalar, contact_no: scalar, joining_date: scalar, address: scalar,
  pan_no: scalar, aadhaar_no: scalar, voter_id_no: scalar, occupation: scalar, admission_fees: scalar, bank_name: scalar,
  ifsc: scalar, account_no: scalar, nominee_registered: scalar, status_cd: code, status: scalar,
  account_id: id, transaction_id: id, date: scalar, particulars: scalar, deposit: scalar, withdrawal: scalar, savings_balance: scalar,
});
const envelope = z.object({ success: z.literal(true), data: z.array(row), meta: z.object({ total: z.coerce.number().int().nonnegative(), page: positive, per_page: positive, last_page: z.coerce.number().int().nonnegative() }) });

export async function listReport(kind: ReportKind, input: unknown, signal: AbortSignal): Promise<ReportResult> {
  const parsed = (kind === "savings-collection" ? savingsQuery : customerQuery).safeParse(input);
  if (!parsed.success || (parsed.data.from_date && parsed.data.to_date && parsed.data.from_date > parsed.data.to_date))
    throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid report filters" });
  const { token } = await requireAuthSession();
  const path = kind === "group-members" ? endpoints.reports.groupMembers : kind === "new-customers" ? endpoints.reports.newCustomers : endpoints.reports.savingsCollection;
  const params = { ...parsed.data };
  if (kind === "new-customers") delete (params as { group_id?: number }).group_id;
  const payload = await api.get<unknown>(path, { accessToken: token, expectEnvelope: false, searchParams: params, signal });
  const result = envelope.safeParse(payload);
  if (!result.success) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Unexpected report response" });
  return { items: result.data.data, meta: { total: result.data.meta.total, page: result.data.meta.page, perPage: result.data.meta.per_page, lastPage: Math.max(1, result.data.meta.last_page) } };
}
