import "server-only";
import { z } from "zod";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { requireAuthSession } from "@/lib/auth/bff-scope";
import { requireVerifiedFinancialWrites } from "@/lib/api/verified-financial-writes";
import { isoDateToApi } from "@/lib/date-format";
import type { SiList } from "./si-mandate.types";
import { STATUS_PENDING, STATUS_POSTED } from "@/features/deposits/savings-transaction/savings-transaction.constants";

const id = z.coerce.number().int().positive();
const decimal = z.union([z.string().regex(/^\d+(?:\.\d+)?$/), z.number().finite().nonnegative()]).transform(String);
const nullableText = z.union([z.string(), z.number()]).nullish().transform((v) => v == null ? "" : String(v));
const nullableId = z.preprocess((v) => v == null || v === "" ? null : v, id.nullable());
const bool = z.union([z.boolean(), z.literal(0), z.literal(1), z.literal("0"), z.literal("1")]).nullish().transform((v) => v === true || v === 1 || v === "1");
const querySchema = z.object({
  page: id.default(1), per_page: id.max(200).default(50), branch_id: id.optional(), account_id: id.optional(),
  is_paid: z.enum(["0", "1"]).optional(), keyword: z.string().trim().max(100).optional(),
  from_date: z.iso.date().optional(), to_date: z.iso.date().optional(),
}).refine((q) => !q.from_date || !q.to_date || q.from_date <= q.to_date);
const rowSchema = z.object({
  schedule_id: id, account_id: id, account_no: nullableText, holder_name: nullableText,
  branch_name: nullableText, scheme_name: nullableText, sb_account_no: nullableText,
  sb_is_active: bool, instl_no: id, due_date: z.string(), instl_amount: decimal, paid_amount: decimal,
  outstanding_amount: decimal, paid_date: nullableText, days_overdue: z.coerce.number(),
  status_desc: nullableText, transaction_status_cd: nullableId, voucher_no: nullableText,
  deposit_trans_id: nullableId,
});
const listSchema = z.object({ success: z.literal(true), data: z.array(rowSchema), meta: z.object({
  page: id, per_page: id, total: z.coerce.number().int().nonnegative(), last_page: z.coerce.number().int().nonnegative(),
  amounts: z.object({ scheduled: decimal, paid: decimal, outstanding: decimal }),
}) });

export async function listSiSchedules(input: unknown, signal?: AbortSignal): Promise<SiList> {
  await requireVerifiedFinancialWrites("rd_si_collections", signal);
  const q = querySchema.safeParse(input);
  if (!q.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid standing instruction filters" });
  const { token } = await requireAuthSession();
  const response = await api.get<unknown>(endpoints.depositAccount.siMandateList, {
    accessToken: token, expectEnvelope: false, signal,
    searchParams: { ...q.data, from_date: isoDateToApi(q.data.from_date), to_date: isoDateToApi(q.data.to_date) },
  });
  const parsed = listSchema.safeParse(response);
  if (!parsed.success) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Unexpected standing instruction list response" });
  return {
    items: parsed.data.data.map((v) => ({ scheduleId: v.schedule_id, accountId: v.account_id, accountNo: v.account_no,
      holderName: v.holder_name, branchName: v.branch_name, schemeName: v.scheme_name, savingsAccountNo: v.sb_account_no,
      savingsActive: v.sb_is_active, installmentNo: v.instl_no, dueDate: v.due_date, installmentAmount: v.instl_amount,
      paidAmount: v.paid_amount, outstandingAmount: v.outstanding_amount, paidDate: v.paid_date,
      overdueDays: v.days_overdue, status: v.status_desc, transactionStatus: v.transaction_status_cd,
      voucherNo: v.voucher_no, depositTransactionId: v.deposit_trans_id })),
    meta: { page: parsed.data.meta.page, perPage: parsed.data.meta.per_page, total: parsed.data.meta.total,
      lastPage: Math.max(1, parsed.data.meta.last_page), amounts: parsed.data.meta.amounts },
  };
}

export async function collectSiSchedules(input: unknown) {
  await requireVerifiedFinancialWrites("rd_si_collections");
  const parsed = z.object({ scheduleIds: z.array(z.number().int().positive()).min(1).max(100)
    .refine((ids) => new Set(ids).size === ids.length) }).safeParse(input);
  if (!parsed.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid schedule selection" });
  const { token } = await requireAuthSession();
  const ids = parsed.data.scheduleIds;
  const response = await api.post<unknown>(endpoints.depositAccount.siMandateCollect,
    ids.length === 1 ? { si_schedule_id: ids[0] } : { si_schedule_ids: ids },
    { accessToken: token, expectEnvelope: false });
  const item = z.object({ schedule_id: id, account_id: id, status_cd: z.union([z.literal(1), z.literal(2)]),
    deposit_trans_id: id, withdrawal_trans_id: id, voucher_id: nullableId, voucher_no: nullableText });
  const result = z.object({ success: z.literal(true), message: z.string(), data: z.unknown() }).safeParse(response);
  if (!result.success) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Collection result could not be confirmed. Refresh the list before retrying." });
  const single = item.safeParse(result.data.data);
  const batch = z.object({ items: z.array(item), count: z.number().int() }).safeParse(result.data.data);
  const items = single.success ? [single.data] : batch.success && batch.data.count === batch.data.items.length ? batch.data.items : [];
  if (items.length !== ids.length || new Set(items.map((v) => v.schedule_id)).size !== ids.length ||
      items.some((v) => !ids.includes(v.schedule_id) || (v.status_cd === STATUS_POSTED && (!v.voucher_id || !v.voucher_no)) || (v.status_cd === STATUS_PENDING && (v.voucher_id || v.voucher_no)))) {
    throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Collection result could not be confirmed. Refresh the list before retrying." });
  }
  return { message: result.data.message, items };
}
