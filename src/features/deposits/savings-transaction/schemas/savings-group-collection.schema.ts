import { z } from "zod";
import { apiDateToIso } from "@/lib/date-format";
import { STATUS_PENDING, STATUS_POSTED, STATUS_REJECTED, UTR_PATTERN } from "../savings-transaction.constants";

const id = z.number().int().positive();
const apiId = z.coerce.number().int().positive();
const decimal = z
  .union([z.string().trim().regex(/^-?\d+(?:\.\d+)?$/), z.number()])
  .transform(Number)
  .pipe(z.number().finite());

export const groupCollectionTypeSchema = z.union([z.literal(1), z.literal(2)]);
export const groupCollectionIdSchema = z.string().regex(/^\d+$/).transform(Number).pipe(id);

const listDate = z.string().transform((value) => apiDateToIso(value.trim()) ?? "").pipe(z.iso.date()).optional();
const batchType = z.union([z.literal(1), z.literal(2), z.literal("1"), z.literal("2")])
  .transform((value) => value === 1 || value === "1" ? 1 as const : 2 as const);
const count = z.union([z.number(), z.string().regex(/^\d+$/)]).transform(Number).pipe(z.number().int().nonnegative());

export const groupCollectionBatchListQuerySchema = z.object({
  group_id: groupCollectionIdSchema.optional(),
  trans_type_cd: batchType.optional(),
  keyword: z.string().trim().max(150).optional(),
  from_date: listDate,
  to_date: listDate,
  page: groupCollectionIdSchema.optional(),
  per_page: groupCollectionIdSchema.refine((value) => value <= 200).optional(),
}).refine(({ from_date, to_date }) => !from_date || !to_date || from_date <= to_date, {
  path: ["to_date"],
  message: "The end date must be on or after the start date.",
});

export const groupCollectionBatchSummaryDto = z.object({
  batch_id: apiId,
  group_id: apiId,
  group_code: z.string().nullish(),
  group_name: z.string().nullish(),
  branch_id: apiId,
  trans_type_cd: batchType,
  trans_date: z.string().nullish(),
  created_at: z.string().nullish(),
  member_count: count,
  total_amount: decimal,
  posted_count: count,
  pending_count: count,
  rejected_count: count,
  utr_no: z.string().nullish(),
});

export const groupCollectionBatchListDto = z.object({
  success: z.literal(true),
  data: z.array(groupCollectionBatchSummaryDto),
  meta: z.object({
    total: count,
    page: apiId.optional(),
    per_page: apiId.optional(),
    last_page: count.optional(),
    has_more: z.union([z.boolean(), z.literal(0), z.literal(1)]).optional(),
  }),
});

export const groupCollectionInputSchema = z.object({
  groupId: id,
  requestId: z.uuid(),
  transactionType: groupCollectionTypeSchema,
  mode: z.enum(["CA", "CQ", "TR", "OL"]).optional(),
  utrNo: z.preprocess(
    (value) => (typeof value === "string" ? value.trim().toUpperCase() || null : value),
    z
      .string()
      .regex(
        UTR_PATTERN,
        "Enter a valid bank transfer reference (up to 25 characters).",
      )
      .nullable()
      .optional(),
  ),
  transDate: z.iso.date().optional(),
  effectDate: z.iso.date().optional(),
  foId: id.optional(),
  narration: z.string().trim().max(75).optional(),
  remarks: z.string().trim().max(250).optional(),
  items: z.array(z.object({
    memberId: id,
    accountId: id,
    amount: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/).refine((value) => Number(value) > 0),
  })).min(1).max(200),
}).superRefine(({ transactionType, mode, utrNo, items, transDate, effectDate }, ctx) => {
  if (transactionType === 1 && mode && mode !== "CA" && mode !== "OL") {
    ctx.addIssue({ code: "custom", path: ["mode"], message: "Group deposits only accept Cash (CA) or Bank Transfer (OL)." });
  }
  if (transactionType === 1 && mode === "OL" && !utrNo) {
    ctx.addIssue({ code: "custom", path: ["utrNo"], message: "Bank transfer UTR reference is required." });
  }
  if (new Set(items.map((item) => item.memberId)).size !== items.length ||
      new Set(items.map((item) => item.accountId)).size !== items.length) {
    ctx.addIssue({ code: "custom", path: ["items"], message: "Each member and account may be used once per batch." });
  }
  if (transDate && effectDate && effectDate > transDate) {
    ctx.addIssue({ code: "custom", path: ["effectDate"], message: "Effective date must be on or before the transaction date." });
  }
});

export const groupCollectionMembersDto = z.object({
  group_id: apiId,
  members: z.array(z.object({
    serial_no: apiId,
    member_id: apiId,
    member_no: z.union([z.string(), z.number()]),
    member_name: z.string(),
    accounts: z.array(z.object({
      account_id: apiId,
      account_no: z.union([z.string(), z.number()]),
      deposit_type_cd: apiId.nullish(),
      prod_type_cd: apiId.nullish(),
      scheme_name: z.string().nullish(),
      start_date: z.string().nullish(),
      photo_url: z.string().nullish(),
      signature_url: z.string().nullish(),
      available_balance: decimal,
    })),
  })),
});

const boolish = z
  .union([z.boolean(), z.literal(0), z.literal(1)])
  .transform((value) => value === true || value === 1);

export const groupCollectionBatchDto = z.object({
  batch_id: apiId,
  group_id: apiId,
  trans_type_cd: groupCollectionTypeSchema,
  approval_scope: z.string().nullish(),
  pending_count: count.optional(),
  posted_count: count.optional(),
  rejected_count: count.optional(),
  utr_no: z.string().nullish(),
  items: z.array(z.object({
    member_id: apiId,
    account_id: apiId,
    trans_id: apiId,
    trans_no: z.string(),
    member_name: z.string().nullish(),
    account_no: z.union([z.string(), z.number()]).nullish(),
    status_cd: z.union([z.literal(STATUS_PENDING), z.literal(STATUS_POSTED), z.literal(STATUS_REJECTED)]),
    can_approve: boolish.optional(),
    amount: decimal,
    balance_after: decimal.nullable(),
    voucher_id: apiId.nullish(),
    voucher_no: z.string().nullish(),
    utr_no: z.string().nullish(),
  })),
});

export const groupCollectionBatchDecisionSchema = z.object({
  batchId: id,
  approve: z.boolean(),
  remarks: z.string().trim().max(250).optional(),
}).superRefine((value, ctx) => {
  if (!value.approve && !value.remarks) {
    ctx.addIssue({
      code: "custom",
      path: ["remarks"],
      message: "Rejection reason is required.",
    });
  }
});
