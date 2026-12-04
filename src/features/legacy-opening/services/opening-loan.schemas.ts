import { z } from "zod";

const id = z.number().int().positive();
const money = z.string().trim().regex(/^\d{1,8}(?:\.\d{1,2})?$/, "Enter a valid non-negative amount up to 99999999.99 with at most 2 decimals.");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid YYYY-MM-DD calendar date.");

export const loanIdsSchema = z
  .array(id)
  .min(1)
  .max(200)
  .refine((ids) => new Set(ids).size === ids.length, "Duplicate draft IDs are not allowed.");

export const loanInputSchema = z
  .object({
    opening_id: id.optional(),
    scheme_id: id,
    cust_type_cd: z.union([z.literal(1), z.literal(2)]).optional(),
    customer_id: id,
    guarantor_id: id.nullable().optional(),
    opening_od_intt: money.nullable().optional(),
    application_no: z.string().trim().max(255).nullable(),
    ref_ac_no: z.string().trim().max(25).nullable().optional(),
    sanc_amount: money,
    disb_date: date.nullable(),
    loan_amount: money,
    intt_rate: money,
    repay_type_cd: id,
    repay_schedule_cd: id.nullable(),
    loan_duration: z.number().int().min(1).max(32767).nullable(),
    duration_cd: id.nullable(),
    emi_amount: money.nullable(),
    opening_balance_prn: money.nullable(),
    opening_balance_intt: money.nullable(),
    intt_paid_upto: date.nullable(),
    remarks: z.string().trim().max(100).nullable(),
  })
  .superRefine((v, ctx) => {
    const issue = (message: string) => ctx.addIssue({ code: "custom", message });
    if (+v.sanc_amount <= 0 || +v.loan_amount <= 0 || +v.loan_amount > +v.sanc_amount) {
      issue("Enter positive amounts; disbursement cannot exceed sanction.");
    }
    if (+v.intt_rate > 100) issue("Interest rate cannot exceed 100%.");
    if ((v.loan_duration == null) !== (v.duration_cd == null)) issue("Enter both tenure and unit.");
    if (v.emi_amount != null && +v.emi_amount <= 0) issue("EMI must be positive.");
    if (v.opening_balance_prn != null && +v.opening_balance_prn > +v.loan_amount) {
      issue("Principal cannot exceed disbursement.");
    }
    if (v.disb_date && v.intt_paid_upto && v.intt_paid_upto < v.disb_date) {
      issue("Interest paid-through date cannot precede disbursement.");
    }
  });

export type LoanInput = z.infer<typeof loanInputSchema>;

const text = z.string().nullable().optional();
const number = z.number().int().nullable().optional();

export const loanRowSchema = z.object({
  opening_id: id,
  scheme_id: number,
  cust_type_cd: z.union([z.literal(1), z.literal(2)]).nullable().optional(),
  scheme_code: text,
  scheme_name: text,
  customer_id: number,
  customer_code: text,
  customer_name: text,
  branch_id: number,
  branch_name: text,
  application_no: text,
  ref_ac_no: text,
  sanc_amount: text,
  disb_date: text,
  loan_amount: text,
  intt_rate: text,
  repay_type_cd: number,
  repay_schedule_cd: number,
  loan_duration: number,
  duration_cd: number,
  emi_amount: text,
  guarantor_id: number,
  opening_balance_prn: text,
  opening_balance_intt: text,
  opening_od_intt: text,
  intt_paid_upto: text,
  remarks: text,
  entry_date: text,
});

export type LoanDraft = z.infer<typeof loanRowSchema>;

export const loanListSchema = z.object({
  success: z.literal(true),
  data: z.array(loanRowSchema),
  meta: z.object({
    total: z.number().int().nonnegative(),
    page: id,
    per_page: id,
    last_page: z.number().int().nonnegative(),
    has_more: z.boolean().optional(),
    total_outstanding: text,
  }),
});

export const loanInstallmentOverrideSchema = z.object({
  due_date: date,
  principal_due: money,
  interest_due: money,
});

export const loanChargeOverrideSchema = z.object({
  charge_id: id,
  charge_amount: money,
  tax_amount: money,
});

export const loanFinalizeDetailSchema = z.object({
  opening_id: id,
  installments: z.array(loanInstallmentOverrideSchema).optional(),
  charges: z.array(loanChargeOverrideSchema).optional(),
});

export const loanFinalizeInputSchema = z
  .object({
    opening_ids: loanIdsSchema,
    as_on_date: date,
    branch_id: z.coerce.number().int().min(1).max(32767).optional(),
    details: z.array(loanFinalizeDetailSchema).optional(),
  })
  .superRefine((v, ctx) => {
    const selectedSet = new Set(v.opening_ids);
    const seenDetails = new Set<number>();
    for (const detail of v.details ?? []) {
      if (!selectedSet.has(detail.opening_id)) {
        ctx.addIssue({
          code: "custom",
          message: `Finalization detail for draft #${detail.opening_id} is outside the selected batch.`,
        });
        return;
      }
      if (seenDetails.has(detail.opening_id)) {
        ctx.addIssue({
          code: "custom",
          message: `Duplicate finalization details provided for draft #${detail.opening_id}.`,
        });
        return;
      }
      seenDetails.add(detail.opening_id);
      const installments = detail.installments ?? [];
      for (let i = 1; i < installments.length; i += 1) {
        if (installments[i]!.due_date < installments[i - 1]!.due_date) {
          ctx.addIssue({
            code: "custom",
            message: `Installments for draft #${detail.opening_id} must be ordered by due date.`,
          });
          return;
        }
      }
    }
  });

export type LoanInstallmentOverride = z.infer<typeof loanInstallmentOverrideSchema>;
export type LoanChargeOverride = z.infer<typeof loanChargeOverrideSchema>;
export type LoanFinalizeDetail = z.infer<typeof loanFinalizeDetailSchema>;
export type LoanFinalizeInput = z.infer<typeof loanFinalizeInputSchema>;

export const loanFinalizeResultSchema = z.object({
  items: z.array(
    z.object({
      opening_id: id,
      application_id: id,
      account_id: id,
      already_finalized: z.boolean(),
    }),
  ),
  count: z.number().int(),
});

export type LoanFinalizeResult = z.infer<typeof loanFinalizeResultSchema>;
