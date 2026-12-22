import { z } from "zod";

const id = z.number().int().positive();
const amount = z.union([z.number(), z.string().trim().regex(/^\d+(?:\.\d{1,2})?$/)])
  .transform(Number)
  .refine((value) => Number.isFinite(value) && value > 0 && value <= 9999999999.99 &&
    Math.abs(value * 100 - Math.round(value * 100)) <= Math.max(0.000001, Number.EPSILON * value * 200),
  "Enter a positive amount with up to two decimals")
  .transform((value) => value.toFixed(2));

const payment = z.object({
  payment_mode_cd: z.union([z.literal(1), z.literal(4)]),
  sb_account_id: id.optional(),
  expected_amount: amount,
});

type Payment = z.output<typeof payment>;
function validateSource(value: Payment, ctx: z.RefinementCtx) {
  if ((value.payment_mode_cd === 4) !== (value.sb_account_id != null)) {
    ctx.addIssue({ code: "custom", path: ["sb_account_id"], message: value.payment_mode_cd === 4 ? "Select a savings account" : "Cash does not use a savings account" });
  }
}

export const loanFeePaymentSchema = payment.strict().superRefine(validateSource);
export const loanFeeCollectSchema = payment.extend({ application_id: id }).strict().superRefine(validateSource);
export type LoanFeePaymentInput = z.input<typeof payment>;

export const loanFeeStatuses = ["unpaid", "pending_approval", "payment_rejected", "paid", "waived"] as const;
export const loanFeePaymentResultSchema = z.object({
  application_id: id.optional(),
  stage_cd: z.number().int().optional(),
  amount: z.union([z.number(), z.string()]).transform(Number).pipe(z.number().nonnegative()),
  payment_status: z.enum(loanFeeStatuses),
  payment_mode_cd: z.number().int().nullish(),
  voucher_id: id.nullish(),
  voucher_no: z.string().nullish(),
  savings_trans_id: id.nullish(),
  savings_trans_no: z.string().nullish(),
  savings_status_cd: z.number().int().nullish(),
  message: z.string().optional(),
});
export type LoanFeePaymentResult = z.infer<typeof loanFeePaymentResultSchema>;
