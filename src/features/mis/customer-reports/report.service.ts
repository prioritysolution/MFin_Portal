import "server-only";
import { z } from "zod";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { requireAuthSession } from "@/lib/auth/bff-scope";
import type { ReportKind, ReportResult } from "./report.types";
import { nextReportPage } from "./report-pagination";

const positive = z.coerce.number().int().positive();
const date = z.iso.date();
const base = { branch_id: positive.optional(), page: positive.default(1), per_page: positive.max(200).default(50) };
const customerQuery = z.object({ ...base, as_on_date: date, from_date: date.optional(), to_date: date.optional(), group_id: positive.optional() });
const savingsQuery = z.object({ ...base, from_date: date, to_date: date, report_type: z.enum(["details", "summary", "workbook"]), group_id: positive.optional(), member_id: positive.optional() });
const batchSavingsQuery = savingsQuery.extend({
  report_version: z.union([z.literal(2), z.literal("2")]).transform(() => 2 as const),
  report_type: z.enum(["details", "summary"]),
  branch_id: positive,
  fo_id: positive.optional(),
  scheme_id: positive.optional(),
});
const scalar = z.union([z.string(), z.number(), z.boolean()]).nullish().transform((value) => value == null ? null : String(value));
const id = z.preprocess((value) => value == null || value === "" ? null : value, positive.nullable());
const code = z.preprocess((value) => value == null || value === "" ? null : value, z.coerce.number().int().nullable());
const count = z.coerce.number().int().nonnegative();
const row = z.object({
  batch_id: id, fo_id: id, fo_name: scalar, members_paid: z.preprocess((value) => value == null ? null : value, count.nullable()),
  scheme_id: id, scheme_name: scalar, trans_mode_cd: code, trans_mode_desc: scalar,
  group_id: id, group_code: scalar, group_name: scalar, member_id: id, member_code: scalar, ref_no: scalar, member_name: scalar,
  father_guardian_name: scalar, date_of_birth: scalar, gender: scalar, contact_no: scalar, joining_date: scalar, address: scalar,
  pan_no: scalar, aadhaar_no: scalar, voter_id_no: scalar, occupation: scalar, admission_fees: scalar, bank_name: scalar,
  ifsc: scalar, account_no: scalar, nominee_registered: scalar, status_cd: code, status: scalar,
  account_id: id, transaction_id: id, date: scalar, particulars: scalar, deposit: scalar, withdrawal: scalar, savings_balance: scalar,
  event_type: scalar, event_id: id, event_date: scalar, loan_repayment: scalar, charge_amount: scalar, total_collection: scalar,
  loan_amount: scalar, interest_rate: scalar, interest_amount: scalar, amount_receivable: scalar,
  installment_no: z.preprocess((value) => value == null || value === "" ? null : value, z.coerce.number().int().nonnegative().nullable()), installment_amount: scalar, loan_due: scalar, loan_outstanding: scalar,
  savings_interest: scalar, savings_charges: scalar, loan_disbursement: scalar, tenure_weeks: scalar, weekly_installment: scalar, net_collection: scalar,
  id_proof: scalar, id_proof_kyc_id: id,
});
const envelope = z.object({ success: z.literal(true), data: z.array(row), meta: z.object({ total: z.coerce.number().int().nonnegative(), page: positive, per_page: positive, last_page: z.coerce.number().int().nonnegative(), next_page: positive.nullable().optional() }) });
const decimal = z.string().regex(/^-?\d+(?:\.\d+)?$/);
const batchSummary = envelope.extend({ data: z.array(row.extend({ batch_id: positive, date, members_paid: z.number().int().nonnegative(), total_collection: decimal })) });
const batchDetails = envelope.extend({ data: z.array(row.extend({ transaction_id: positive, account_no: z.string(), date, deposit: decimal, savings_balance: decimal.nullable(), total_collection: decimal })) });

export function reportRequest(kind: ReportKind, input: unknown) {
  const collection = kind === "savings-collection" || kind === "loan-collection" || kind === "collection-summary";
  const batchSavings = kind === "savings-collection" && typeof input === "object" && input !== null && "report_version" in input;
  const parsed = (batchSavings ? batchSavingsQuery : collection ? savingsQuery : customerQuery).safeParse(input);
  if (!parsed.success || (parsed.data.from_date && parsed.data.to_date && parsed.data.from_date > parsed.data.to_date))
    throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid report filters" });
  if (kind !== "collection-summary" && "report_type" in parsed.data && parsed.data.report_type === "workbook") throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid report type" });
  const path = kind === "group-members" ? endpoints.reports.groupMembers : kind === "new-customers" ? endpoints.reports.newCustomers : kind === "savings-collection" ? endpoints.reports.savingsCollection : kind === "loan-collection" ? endpoints.reports.loanCollection : endpoints.reports.collectionSummary;
  const params = { ...parsed.data };
  if (kind === "new-customers") delete (params as { group_id?: number }).group_id;
  return { path, params };
}

export async function listReport(kind: ReportKind, input: unknown, signal: AbortSignal): Promise<ReportResult> {
  const { path, params } = reportRequest(kind, input);
  const { token } = await requireAuthSession();
  const payload = await api.get<unknown>(path, { accessToken: token, expectEnvelope: false, searchParams: params, signal });
  const batchSavings = kind === "savings-collection" && "report_version" in params;
  const schema = batchSavings ? ("report_type" in params && params.report_type === "summary" ? batchSummary : batchDetails) : envelope;
  const result = schema.safeParse(payload);
  if (!result.success) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Unexpected report response" });
  if (result.data.meta.page !== params.page) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "The report returned an unexpected page" });
  const { data, meta } = result.data;
  const nextPage = batchSavings ? (meta.next_page != null && meta.next_page > meta.page ? meta.next_page : null) : nextReportPage(meta, data.length);
  return { items: data, meta: { total: meta.total, page: meta.page, perPage: meta.per_page, lastPage: Math.max(1, meta.last_page), nextPage } };
}

export async function exportReport(kind: ReportKind, input: unknown, format: "xlsx" | "pdf", scope: "page" | "all", signal: AbortSignal) {
  const { path, params } = reportRequest(kind, input);
  const { token } = await requireAuthSession();
  return api.get<{ data: ArrayBuffer; contentDisposition: string | null; contentType: string }>(path, {
    accessToken: token, signal, responseType: "binary",
    headers: { Accept: format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" },
    searchParams: { ...params, format, export_scope: scope },
  });
}
