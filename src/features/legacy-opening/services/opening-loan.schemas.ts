import { z } from "zod";

const id = z.number().int().positive();
const money = z.string().trim().regex(/^\d{1,8}(?:\.\d{1,2})?$/, "Enter a valid non-negative amount up to 99999999.99 with at most 2 decimals.");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid YYYY-MM-DD calendar date.");

function toPaise(value: string): number {
  const [whole, frac = ""] = value.trim().split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0").slice(0, 2));
}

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
    intt_amount: money.nullable().optional(),
    repay_type_cd: id,
    repay_schedule_cd: id.nullable(),
    loan_duration: z.number().int().min(1).max(32767).nullable(),
    duration_cd: id.nullable(),
    emi_amount: money.nullable(),
    opening_balance_prn: money.nullable(),
    opening_balance_intt: money.nullable(),
    intt_paid_upto: date,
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
    if ((v.cust_type_cd === 2 || (v.cust_type_cd == null && !v.opening_id)) && v.guarantor_id === v.customer_id) {
      issue("An individual borrower cannot be their own guarantor.");
    }
    if (v.intt_amount != null && v.repay_type_cd !== 1) {
      issue("Interest amount is only available for EMI repayment type.");
    }
    const emiInterestPaise =
      v.repay_type_cd === 1 && v.intt_amount != null ? toPaise(v.intt_amount) : 0;
    const maxPrincipalPaise = toPaise(v.loan_amount) + emiInterestPaise;
    // An omitted interest amount on an EMI edit retains the server's saved value.
    const receivableKnown = !(v.opening_id && v.repay_type_cd === 1 && v.intt_amount === undefined);
    if (receivableKnown && v.loan_duration != null && v.emi_amount != null && +v.emi_amount > 0) {
      const scheduleTotalPaise = v.loan_duration * toPaise(v.emi_amount);
      if (scheduleTotalPaise !== maxPrincipalPaise) {
        issue(
          v.repay_type_cd === 1
            ? "Disbursement plus interest amount must equal tenure multiplied by EMI amount."
            : "Disbursement amount must equal tenure multiplied by EMI amount.",
        );
      }
    }
    if (receivableKnown && v.opening_balance_prn != null && toPaise(v.opening_balance_prn) > maxPrincipalPaise) {
      issue(
        emiInterestPaise > 0
          ? "Opening principal cannot exceed disbursement plus interest amount."
          : "Principal cannot exceed disbursement.",
      );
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
  intt_amount: text,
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

export const loanFinalizeInputSchema = z.object({
  opening_ids: loanIdsSchema,
  branch_id: z.coerce.number().int().min(1).max(32767).optional(),
});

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
