import { z } from "zod";
import { loanHouseholdSchema } from "./loan-household.schema";
import { individualGuarantorSchema, individualMortgageSchema, individualProjectSchema } from "./loan-individual-children.schema";
import { queuedDepositFreezesSchema } from "./loan-deposit-freeze.schema";
const id = z.number().int().positive();
const money = z.number().finite().positive().max(9999999999.99).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) <= Math.max(0.0000001, Number.EPSILON * Math.abs(v * 100) * 2));
const nonnegativeMoney = z.number().finite().nonnegative().max(9999999999.99).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) <= Math.max(0.0000001, Number.EPSILON * Math.abs(v * 100) * 2));
const memberFields = z.object({
  customer_id: id, requested_amount: money,
  scheme_id: id.optional(), purpose_id: id.optional(), appl_tenure: id.max(600).optional(), repay_duration_cd: id.max(127).optional(),
  cust_id_joint1: id.optional(), cust_id_joint2: id.optional(),
  beneficiary_name: z.string().max(150).optional(), bank_account_no: z.string().max(40).refine((v) => !v.includes("*")).optional(), ifsc_code: z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/).optional(), sb_account_id: id.optional(),
  household: loanHouseholdSchema.optional(),
  prev_outs_amt: nonnegativeMoney.optional(), remarks: z.string().max(500).optional(),
  guarantors: z.array(individualGuarantorSchema).max(20).optional(),
  mortgages: z.array(individualMortgageSchema.extend({ market_value: money })).max(20).optional(),
  project: individualProjectSchema.optional(),
  deposit_freezes: queuedDepositFreezesSchema.optional(),
}).strict().superRefine((item, ctx) => {
  const guarantorIds = item.guarantors?.map((row) => row.guarantor_id) ?? [];
  if (new Set(guarantorIds).size !== guarantorIds.length) ctx.addIssue({ code: "custom", path: ["guarantors"], message: "Guarantors must be unique" });
  const borrowers = [item.customer_id, item.cust_id_joint1, item.cust_id_joint2].filter((value) => value != null);
  if (new Set(borrowers).size !== borrowers.length) ctx.addIssue({ code: "custom", path: ["cust_id_joint1"], message: "Borrowers must be distinct" });
});
const numberStrings = (value: unknown, fields: readonly string[]) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const result = { ...value } as Record<string, unknown>;
  for (const field of fields) {
    const item = result[field];
    if (typeof item === "string" && /^-?\d+(?:\.\d+)?$/.test(item)) result[field] = Number(item);
  }
  return result;
};
const member = z.preprocess((value) => {
  const item = numberStrings(value, ["requested_amount", "prev_outs_amt"]);
  if (!item || typeof item !== "object" || Array.isArray(item)) return item;
  const row = item as Record<string, unknown>;
  if (row.household) row.household = numberStrings(row.household, ["family_member", "earning_member", "monthly_income", "agri_income", "business_income", "other_income", "monthly_expenses", "existing_loan_emi", "proposed_loan_emi"]);
  if (Array.isArray(row.guarantors)) row.guarantors = row.guarantors.map((entry) => numberStrings(entry, ["guarantee_amount"]));
  if (Array.isArray(row.mortgages)) row.mortgages = row.mortgages.map((entry) => numberStrings(entry, ["market_value"]));
  if (row.project) row.project = numberStrings(row.project, ["total_project_cost", "applicant_contribution", "other_funding", "proposed_loan_amount", "expected_monthly_net_income", "expected_monthly_revenue", "expected_monthly_expenditure", "existing_monthly_income", "latitude", "longitude"]);
  return row;
}, memberFields);
export const loanMemberBatchSchema = z.object({
 member_terms_mode: z.literal("member").optional(), request_id: z.string().uuid(), group_id: id, scheme_id: id.optional(), appl_tenure: id.max(600).optional(), repay_duration_cd: id.max(127).optional(),
 application_date: z.string().optional(), branch_id: id.optional(), fo_id: id.optional(), purpose_id: id.optional(), remarks: z.string().max(500).optional(), members: z.array(member).min(1),
}).strict().superRefine((input, ctx) => {
 if (new Set(input.members.map((item) => item.customer_id)).size !== input.members.length) ctx.addIssue({ code: "custom", path: ["members"], message: "Members must be unique" });
 input.members.forEach((item, index) => {
   for (const key of ["scheme_id", "appl_tenure", "repay_duration_cd"] as const) {
     if (item[key] == null && input[key] == null) ctx.addIssue({ code: "custom", path: ["members", index, key], message: "A member or shared value is required" });
   }
 });
});

const legacyAmount = nonnegativeMoney.max(99999999.99);
export const loanLegacyBatchSchema = z.object({
 member_terms_mode: z.literal("legacy").optional(), group_id: id, scheme_id: id, appl_tenure: id.max(600), repay_duration_cd: id.max(127),
 application_date: z.string().optional(), purpose_id: id.nullable().optional(), fo_id: id.nullable().optional(), branch_id: id.nullable().optional(), remarks: z.string().max(500).nullable().optional(),
 beneficiary_name: z.string().max(150).nullable().optional(), bank_account_no: z.string().max(40).refine((v) => !v.includes("*")).nullable().optional(), ifsc_code: z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/).nullable().optional(), sb_account_id: id.nullable().optional(), prev_outs_amt: nonnegativeMoney.nullable().optional(),
 members: z.array(z.preprocess((value) => numberStrings(value, ["requested_amount", "monthly_income", "monthly_expense", "existing_loan_obligation"]), z.object({customer_id: id, requested_amount: money, loan_purpose: z.string().max(100).nullable().optional(), monthly_income: legacyAmount.nullable().optional(), monthly_expense: legacyAmount.nullable().optional(), existing_loan_obligation: legacyAmount.nullable().optional()}).strict())).min(1),
}).strict().refine((input) => new Set(input.members.map((item) => item.customer_id)).size === input.members.length);
