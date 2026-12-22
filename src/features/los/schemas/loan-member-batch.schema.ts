import { z } from "zod";
import { apiDateToIso } from "@/lib/date-format";
import { loanHouseholdSchema } from "./loan-household.schema";
import { individualGuarantorSchema, individualMortgageSchema, individualProjectSchema } from "./loan-individual-children.schema";
import { queuedDepositFreezesSchema } from "./loan-deposit-freeze.schema";
import { loanFeePaymentSchema, loanFeePaymentResultSchema } from "./loan-fee-payment.schema";
import { ecsPreferenceSchema, tentativeVisitDateSchema } from "./loan-visit-preferences.schema";
const id = z.number().int().positive();
const money = z.number().finite().positive().max(9999999999.99).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) <= Math.max(0.0000001, Number.EPSILON * Math.abs(v * 100) * 2));
const nonnegativeMoney = z.number().finite().nonnegative().max(9999999999.99).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) <= Math.max(0.0000001, Number.EPSILON * Math.abs(v * 100) * 2));
const calendarDate = z.string().refine((value) => z.iso.date().safeParse(apiDateToIso(value)).success, "Enter a valid calendar date");
const mortgage = individualMortgageSchema.extend({
  market_value: money,
  mortgage_execution_date: calendarDate.optional(),
  expiry_date: calendarDate.optional(),
}).refine((row) => !row.mortgage_execution_date || !row.expiry_date ||
  apiDateToIso(row.expiry_date)! > apiDateToIso(row.mortgage_execution_date)!,
{ path: ["expiry_date"], message: "Expiry must follow execution" });

const project = individualProjectSchema.superRefine((row, context) => {
  const amounts = ["applicant_contribution", "other_funding", "proposed_loan_amount", "total_project_cost", "existing_monthly_income"] as const;
  for (const field of amounts) {
    if (row[field] !== undefined && !nonnegativeMoney.safeParse(row[field]).success) {
      context.addIssue({ code: "custom", path: [field], message: "Enter a valid amount with up to two decimal places" });
    }
  }
  const funding = [row.applicant_contribution, row.other_funding, row.proposed_loan_amount];
  const totalFunding = funding.reduce<number>((sum, amount) => sum + Math.round((amount ?? 0) * 100), 0);
  if (row.total_project_cost != null && totalFunding > Math.round(row.total_project_cost * 100)) {
    context.addIssue({ code: "custom", path: ["total_project_cost"], message: "Funding must be within the total project cost" });
  }
});
const memberFields = z.object({
  customer_id: id, requested_amount: money,
  ecs_mode: ecsPreferenceSchema, tentative_visit_date: tentativeVisitDateSchema,
  scheme_id: id.optional(), purpose_id: id.optional(), appl_tenure: id.max(600).optional(), repay_duration_cd: id.max(127).optional(),
  cust_id_joint1: id.optional(), cust_id_joint2: id.optional(),
  beneficiary_name: z.string().max(150).optional(), bank_account_no: z.string().max(40).refine((v) => !v.includes("*")).optional(), ifsc_code: z.string().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/).optional(), sb_account_id: id.optional(),
  household: loanHouseholdSchema.optional(),
  prev_outs_amt: nonnegativeMoney.optional(), remarks: z.string().max(500).optional(),
  guarantors: z.array(individualGuarantorSchema).max(20).optional(),
  mortgages: z.array(mortgage).max(20).optional(),
  project: project.optional(),
  deposit_freezes: queuedDepositFreezesSchema.optional(),
  application_charge_payment: loanFeePaymentSchema.optional(),
}).strict().superRefine((item, ctx) => {
  const guarantorIds = item.guarantors?.map((row) => row.guarantor_id) ?? [];
  if (new Set(guarantorIds).size !== guarantorIds.length) ctx.addIssue({ code: "custom", path: ["guarantors"], message: "Guarantors must be unique" });
  const borrowers = [item.customer_id, item.cust_id_joint1, item.cust_id_joint2].filter((value) => value != null);
  if (new Set(borrowers).size !== borrowers.length) ctx.addIssue({ code: "custom", path: ["cust_id_joint1"], message: "Borrowers must be distinct" });
  if (guarantorIds.some((value) => borrowers.includes(value))) ctx.addIssue({ code: "custom", path: ["guarantors"], message: "A borrower cannot be a guarantor" });
  if (Boolean(item.bank_account_no) !== Boolean(item.ifsc_code)) ctx.addIssue({ code: "custom", path: ["bank_account_no"], message: "Bank account number and IFSC are required together" });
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
 application_date: calendarDate.optional(), branch_id: id.optional(), fo_id: id.optional(), purpose_id: id.optional(), remarks: z.string().max(500).optional(), members: z.array(member).min(1),
}).strict().superRefine((input, ctx) => {
 if (new Set(input.members.map((item) => item.customer_id)).size !== input.members.length) ctx.addIssue({ code: "custom", path: ["members"], message: "Members must be unique" });
 input.members.forEach((item, index) => {
   for (const key of ["scheme_id", "appl_tenure", "repay_duration_cd"] as const) {
     if (item[key] == null && input[key] == null) ctx.addIssue({ code: "custom", path: ["members", index, key], message: "A member or shared value is required" });
   }
 });
});

const batchResultId = z.number().int().positive();
export const loanMemberBatchResultSchema = z.object({
  batch_id: batchResultId,
  request_id: z.string().uuid(),
  replayed: z.boolean(),
  applications: z.array(z.object({
    application_id: batchResultId,
    cust_id_primary: batchResultId.nullish(),
    member_id: batchResultId.nullish(),
    application_no: z.string().nullish(),
    appl_status_cd: z.number().int().nullish(),
    appl_status: z.string().nullish(),
    ecs_mode: z.union([z.boolean(), z.literal(0), z.literal(1), z.literal("0"), z.literal("1")]).nullish(),
    tentative_visit_date: z.string().nullish(),
    application_charge_payment: loanFeePaymentResultSchema.nullish(),
  }).transform(({ member_id, cust_id_primary, ...application }) => ({
    ...application,
    cust_id_primary: cust_id_primary ?? member_id ?? undefined,
  }))).min(1),
});
