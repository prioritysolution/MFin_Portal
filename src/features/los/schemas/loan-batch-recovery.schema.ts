import { z } from "zod";

const positiveId = z.number().int().positive();
export const loanBatchLookupSchema = z.object({
  request_id: z.string().uuid().optional(),
  batch_id: positiveId.optional(),
  branch_id: positiveId.optional(),
}).refine((value) => value.request_id != null || value.batch_id != null);

export const loanBatchRecoverySchema = z.object({
  batch_id: positiveId,
  request_id: z.string().uuid(),
  payload_hash: z.string().nullable(),
  batch_date: z.string().nullable(),
  group_id: positiveId,
  group_name: z.string().nullable(),
  branch_id: positiveId,
  created_by: z.number().int().nullable(),
  created_at: z.string().nullable(),
  application_count: z.number().int().nonnegative(),
  total_appl_amount: z.number().finite(),
  recovery_status: z.enum(["empty", "completed"]),
  applications: z.array(z.object({
    application_id: positiveId,
    application_no: z.string().nullable(),
    member_id: positiveId,
    ecs_mode: z.union([z.boolean(), z.literal(0), z.literal(1), z.literal("0"), z.literal("1")]).nullish(),
    tentative_visit_date: z.string().nullish(),
    member_name: z.string().nullable(),
    scheme_id: positiveId.nullable(),
    scheme_name: z.string().nullable(),
    purpose_id: positiveId.nullable(),
    appl_amount: z.number().finite(),
    appl_tenure: z.number().int().nullable(),
    repay_duration_cd: z.number().int().nullable(),
    appl_status_cd: z.number().int().nullable(),
    appl_status: z.string().nullable(),
    loan_account_id: positiveId.nullable(),
    loan_account_no: z.union([z.string(), z.number()]).nullable(),
    disbursed_amount: z.number().finite().nullable(),
    ln_status_cd: z.number().int().nullable(),
  })),
});
export type LoanBatchLookup = z.infer<typeof loanBatchLookupSchema>;
export type LoanBatchRecovery = z.infer<typeof loanBatchRecoverySchema>;
