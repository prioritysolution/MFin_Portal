import { z } from "zod";
import { FINANCE_APPROVAL_ITEM_TYPES } from "../types/finance-approval.types";

const booleanDto = z
  .union([z.boolean(), z.literal(0), z.literal(1)])
  .transform((value) => value === true || value === 1);

export const approvalQueuePaginationSchema = z.looseObject({
  total: z.union([z.number(), z.string().trim().regex(/^\d+$/).transform(Number)])
    .pipe(z.number().int().nonnegative()),
});

export const approvalQueueEnvelopeSchema = z.object({
  success: z.literal(true),
  data: z.array(z.unknown()),
  meta: approvalQueuePaginationSchema,
});

export const financeApprovalListQuerySchema = z.object({
  itemType: z.enum(FINANCE_APPROVAL_ITEM_TYPES).optional(),
  branchId: z.number().int().positive().optional(),
  keyword: z.string().trim().max(100).optional(),
  excludeBatched: z.boolean().optional(),
  page: z.number().int().min(1).optional(),
  perPage: z.number().int().min(1).max(200).optional(),
});

const transferLegDtoSchema = z.object({
  account_id: z.coerce.number().int().positive(),
  account_no: z.string().nullish().transform((value) => value ?? ""),
  transaction_id: z.coerce.number().int().positive(),
  transaction_no: z.string().nullish().transform((value) => value ?? ""),
});

const transferDtoSchema = z.object({
  source: transferLegDtoSchema,
  destination: transferLegDtoSchema,
});

const openingTransactionRefDtoSchema = z.union([
  z.string().trim(),
  z.number().transform((value) => String(value)),
  z
    .object({
      trans_id: z.coerce.number().int().positive().nullable().optional(),
      trans_no: z.string().nullish(),
      payment_mode_cd: z.coerce.number().int().nullable().optional(),
      utr_no: z.string().nullish(),
    })
    .passthrough(),
]);

export const financeApprovalItemDtoSchema = z.object({
  item_type: z.string().trim().min(1),
  record_id: z.coerce.number().int().positive(),
  reference_no: z.string().nullish().transform((value) => value ?? ""),
  title: z.string().nullish().transform((value) => value ?? ""),
  party_name: z.string().nullish().transform((value) => value ?? ""),
  amount: z.coerce.number().finite().nullable(),
  branch_id: z.coerce.number().int().positive(),
  branch_name: z.string().nullish().transform((value) => value ?? ""),
  status_cd: z.coerce.number().int(),
  status_desc: z.string().nullish().transform((value) => value ?? ""),
  requested_by: z.coerce.number().int().positive().nullable(),
  requested_by_name: z.string().nullish().transform((value) => value ?? ""),
  requested_at: z.string().nullish().transform((value) => value ?? ""),
  can_approve: booleanDto,
  can_reject: booleanDto.nullish(),
  requires_separate_checker: booleanDto.nullish(),
  loan_fee: z.object({ application_id: z.coerce.number().int().positive(), application_no: z.string().nullish(), stage_cd: z.coerce.number().int(), requires_separate_checker: booleanDto }).nullish(),
  settlement_type_cd: z.coerce.number().int().nullish(),
  payment_mode_cd: z.coerce.number().int().nullable().optional().transform((value) => value ?? null),
  utr_no: z.string().nullish().transform((value) => value?.trim() || null),
  opening_transaction: openingTransactionRefDtoSchema.nullish().transform((value) => value ?? null),
  transfer: transferDtoSchema.nullish().transform((value) => value ?? null),
  closure: z.record(z.string(), z.unknown()).nullish(),
});

export const financeApprovalMetaDtoSchema = z.object({
  total: z.coerce.number().int().min(0),
  page: z.coerce.number().int().min(1),
  per_page: z.coerce.number().int().min(1),
  last_page: z.coerce.number().int().min(0).transform((value) => Math.max(1, value)),
  has_more: booleanDto.optional(),
});

export const queueDecisionSchema = z
  .object({
    itemType: z.string().optional(),
    recordId: z.number().int().positive(),
    approve: z.boolean(),
    remarks: z.string().trim().max(500).optional(),
  })
  .superRefine((value, context) => {
    if (!value.approve && !value.remarks) {
      context.addIssue({
        code: "custom",
        path: ["remarks"],
        message: "Remarks are required when rejecting an item.",
      });
    }
    if (value.itemType === "deposit_account" && !value.approve) {
      context.addIssue({
        code: "custom",
        path: ["approve"],
        message: "Deposit accounts support approval only.",
      });
    }
  });

export const financeApprovalActionSchema = queueDecisionSchema.safeExtend({
  itemType: z.enum(FINANCE_APPROVAL_ITEM_TYPES),
});
