import { z } from "zod";

const number = z.number().finite();
const id = number.int().positive();
export const loanQuoteRequestSchema = z.object({
  scheme_id: id, application_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  appl_amount: number.positive().max(9999999999.99).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.0001),
  appl_tenure: id.max(600), repay_duration_cd: id.max(127),
  purpose_id: id.optional(), member_id: id.optional(),
}).strict();

export const loanQuoteResponseSchema = z.object({
  scheme_id: id, scheme_code: z.string().nullable().optional(), scheme_name: z.string().nullable().optional(),
  slab_id: id, slab_min_amount: number.nullable().optional(), slab_max_amount: number.nullable().optional(), slab_max_duration: id,
  repay_schedule_cd: id, repay_schedule: z.string(), repay_duration_cd: id, repay_duration: z.string().nullable().optional(),
  intt_type_cd: id.nullable().optional(), intt_type: z.string(),
  intt_on_cd: id.nullable().optional(), intt_on: z.string().nullable().optional(),
  repay_type_cd: id.nullable().optional(), repay_type: z.string().nullable().optional(),
  interest_rate: number, principal_amount: number,
  tenure: id, installment_amount: number, final_installment_amount: number,
  total_interest: number, total_repayable: number,
  application_charges_total: number, sanction_charges_total: number,
  disbursement_charges_total: number, total_charges: number, net_disbursal_amount: number,
  upfront_payment_total: number.optional(), apr_net_amount: number.optional(),
  apr_percent: number.nullable(),
  purpose_id: id.nullable().optional(), purpose_name: z.string().nullable().optional(),
  project_required: z.boolean().nullable().optional(), verification_required: z.boolean().optional(),
  default_schedule_visit_date: z.string().nullable().optional(), field_verification_max_offset_days: number.int().nonnegative().nullable().optional(),
  is_guarantor_reqd: z.boolean().optional(), is_mortgage_reqd: z.boolean().optional(),
  is_savings_linked_cr: z.boolean().optional(), chk_cibil_enabled: z.boolean().optional(),
  savings_balance: number.nullable(), required_savings: number.nullable(),
  schedule_installment_count: number.int().nonnegative().optional(),
  schedule_expected_count: number.int().positive().optional(),
  schedule_complete: z.boolean().optional(),
  schedule_kind: z.enum(["bullet_maturity", "interest_only_balloon", "periodic_amortized"]).optional(),
  schedule_frequency_basis: z.enum(["daily_365", "weekly_52", "actual_365", "monthly_12"]).optional(),
  holiday_shift_policy: z.enum(["shift_next_working_day", "allow_on_holiday"]).optional(),
  fee_reconciliation_basis: z.string().nullable().optional(),
  first_due_date: z.string().nullable().optional(),
  final_due_date: z.string().nullable().optional(),
  fees: z.array(z.object({ charge_id: id, charge_name: z.string(), deduct_during_cd: id, deduct_during: z.string().nullable().optional(), charge_source: z.string().nullable().optional(), charge_amount: number, tax_amount: number, waived_amount: number.optional(), total_charge: number.optional(), net_amount: number.optional() }).refine((fee) => fee.total_charge != null || fee.net_amount != null)
    .transform(({ net_amount, ...fee }) => ({ ...fee, total_charge: net_amount ?? fee.total_charge! }))),
  schedule_preview: z.array(z.object({ installment_no: id, due_date: z.string(), opening_principal: number, principal_due: number, interest_due: number, total_due: number, closing_principal: number })),
});
