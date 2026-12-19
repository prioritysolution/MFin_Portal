import { z } from "zod";
import { loanHouseholdSchema } from "./loan-household.schema";
const id = z.number().int().positive();
const money = z.number().finite().positive().max(9999999999.99).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) <= Math.max(0.0000001, Number.EPSILON * Math.abs(v * 100) * 2));
const nonnegativeMoney = z.number().finite().nonnegative().max(9999999999.99).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) <= Math.max(0.0000001, Number.EPSILON * Math.abs(v * 100) * 2));
const member = z.object({
  customer_id: id, requested_amount: money,
  purpose_id: id.optional(), appl_tenure: id.max(600).optional(), repay_duration_cd: id.max(127).optional(),
  beneficiary_name: z.string().max(150).optional(), bank_account_no: z.string().max(40).refine((v) => !v.includes("*")).optional(), ifsc_code: z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/).optional(), sb_account_id: id.optional(),
  household: loanHouseholdSchema.optional(),
  prev_outs_amt: nonnegativeMoney.optional(), remarks: z.string().max(500).optional(),
}).strict();
export const loanMemberBatchSchema = z.object({
 member_terms_mode: z.literal("member"), request_id: z.string().uuid(), group_id: id, scheme_id: id, appl_tenure: id.max(600), repay_duration_cd: id.max(127),
 application_date: z.string().optional(), branch_id: id.optional(), fo_id: id.optional(), purpose_id: id.optional(), remarks: z.string().max(500).optional(), members: z.array(member).min(1),
}).strict().refine((input) => new Set(input.members.map((item) => item.customer_id)).size === input.members.length);

const legacyAmount = nonnegativeMoney.max(99999999.99);
export const loanLegacyBatchSchema = z.object({
 member_terms_mode: z.literal("legacy").optional(), group_id: id, scheme_id: id, appl_tenure: id.max(600), repay_duration_cd: id.max(127),
 application_date: z.string().optional(), purpose_id: id.nullable().optional(), fo_id: id.nullable().optional(), branch_id: id.nullable().optional(), remarks: z.string().max(500).nullable().optional(),
 beneficiary_name: z.string().max(150).nullable().optional(), bank_account_no: z.string().max(40).refine((v) => !v.includes("*")).nullable().optional(), ifsc_code: z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/).nullable().optional(), sb_account_id: id.nullable().optional(), prev_outs_amt: nonnegativeMoney.nullable().optional(),
 members: z.array(z.object({customer_id: id, requested_amount: money, loan_purpose: z.string().max(100).nullable().optional(), monthly_income: legacyAmount.nullable().optional(), monthly_expense: legacyAmount.nullable().optional(), existing_loan_obligation: legacyAmount.nullable().optional()}).strict()).min(1),
}).strict().refine((input) => new Set(input.members.map((item) => item.customer_id)).size === input.members.length);
