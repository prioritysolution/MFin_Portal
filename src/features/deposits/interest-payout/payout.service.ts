import "server-only";
import { z } from "zod";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { requireAuthSession } from "@/lib/auth/bff-scope";
import { isoDateToApi } from "@/lib/date-format";
import type { PayoutList } from "./payout.types";

const positiveId = z.coerce.number().int().positive();
const date = z.iso.date().optional();
const querySchema = z.object({
  page: positiveId.default(1), per_page: positiveId.max(200).default(50),
  branch_id: positiveId.optional(), prod_type_cd: positiveId.optional(),
  tab_mode_cd: z.enum(["1", "4"]), is_paid: z.enum(["0", "1"]).optional(),
  from_date: date, to_date: date, paid_from_date: date, paid_to_date: date,
  keyword: z.string().trim().max(100).optional(),
}).refine((v) => !v.from_date || !v.to_date || v.from_date <= v.to_date)
  .refine((v) => !v.paid_from_date || !v.paid_to_date || v.paid_from_date <= v.paid_to_date);

const decisionSchema = z.object({
  payoutIds: z.array(z.number().int().positive()).min(1).max(200)
    .refine((ids) => new Set(ids).size === ids.length),
  paymentMode: z.union([z.literal(1), z.literal(4)]),
  paidDate: z.iso.date().optional(),
});
const amount = z.union([z.string().regex(/^\d+(?:\.\d+)?$/), z.number().finite().nonnegative()]).transform(String);
const row = z.object({
  payout_id: positiveId, account_id: positiveId, full_account_no: z.union([z.string(), z.number()]).nullish(),
  holder_name: z.string().nullish(), scheme_name: z.string().nullish(),
  principal: amount.nullish(), due_date: z.string().nullish(), due_amount: amount,
  paid_date: z.string().nullish(), paid_at: z.string().nullish(), renewal_date: z.string().nullish(),
  sb_account_no: z.union([z.string(), z.number()]).nullish(), status_cd: z.coerce.number().int(),
  status_desc: z.string().nullish(), is_payable: z.union([z.boolean(), z.literal(0), z.literal(1)]),
  voucher_no: z.string().nullish(),
});
const envelope = z.object({ success: z.literal(true), data: z.array(row), meta: z.object({
  total: z.coerce.number().int().nonnegative(), page: positiveId, per_page: positiveId,
  last_page: z.coerce.number().int().nonnegative(),
  amounts: z.object({ total: amount, paid: amount, unpaid: amount, due: amount }),
}) });

export async function listPayouts(input: unknown, signal?: AbortSignal): Promise<PayoutList> {
  const parsed = querySchema.safeParse(input);
  if (!parsed.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid payout filters" });
  const { token } = await requireAuthSession();
  const q = parsed.data;
  const response = await api.get<unknown>(endpoints.depositAccount.payoutList, {
    accessToken: token, expectEnvelope: false, signal,
    searchParams: { ...q, from_date: isoDateToApi(q.from_date), to_date: isoDateToApi(q.to_date),
      paid_from_date: isoDateToApi(q.paid_from_date), paid_to_date: isoDateToApi(q.paid_to_date) },
  });
  const result = envelope.safeParse(response);
  if (!result.success) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Unexpected payout list response" });
  return { items: result.data.data.map((v) => ({
    payoutId: v.payout_id, accountId: v.account_id, accountNo: String(v.full_account_no ?? ""),
    holderName: v.holder_name ?? "", schemeName: v.scheme_name ?? "", principal: v.principal == null ? null : Number(v.principal),
    dueDate: v.due_date ?? "", amount: Number(v.due_amount), paidDate: v.paid_date ?? "", paidAt: v.paid_at ?? "",
    renewalDate: v.renewal_date ?? "", savingsAccount: String(v.sb_account_no ?? ""), status: v.status_desc ?? "",
    statusCode: v.status_cd, payable: v.is_payable === true || v.is_payable === 1, voucherNo: v.voucher_no ?? "",
  })), meta: { total: result.data.meta.total, page: result.data.meta.page, perPage: result.data.meta.per_page,
    lastPage: Math.max(1, result.data.meta.last_page), amounts: result.data.meta.amounts } };
}

export async function payPayouts(input: unknown): Promise<{ message: string }> {
  const parsed = decisionSchema.safeParse(input);
  if (!parsed.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid payout selection" });
  const { token } = await requireAuthSession();
  const { payoutIds, paymentMode, paidDate } = parsed.data;
  const payload = await api.post<unknown>(endpoints.depositAccount.payoutPay, {
    ...(payoutIds.length === 1 ? { payout_id: payoutIds[0] } : { payout_ids: payoutIds }),
    payment_mode_cd: paymentMode, ...(paidDate ? { paid_date: isoDateToApi(paidDate) } : {}),
  }, { accessToken: token, expectEnvelope: false });
  const result = z.object({ success: z.literal(true), message: z.string(), data: z.unknown() }).safeParse(payload);
  if (!result.success) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Unexpected payout response. Check the list before retrying." });
  const paidRow = z.object({ payout_id: positiveId, voucher_id: positiveId, voucher_no: z.string().trim().min(1) });
  const batch = z.object({ items: z.array(paidRow), count: z.coerce.number().int() }).safeParse(result.data.data);
  const single = paidRow.safeParse(result.data.data);
  const items = batch.success && batch.data.count === batch.data.items.length ? batch.data.items : single.success ? [single.data] : [];
  if (items.length !== payoutIds.length || new Set(items.map((item) => item.payout_id)).size !== payoutIds.length ||
      items.some((item) => !payoutIds.includes(item.payout_id))) {
    throw new ApiError({ status: 502, code: "UNEXPECTED", message: "The payout response could not be confirmed. Check the list before retrying." });
  }
  return { message: `${result.data.message} · ${items.map((item) => item.voucher_no).join(", ")}` };
}
