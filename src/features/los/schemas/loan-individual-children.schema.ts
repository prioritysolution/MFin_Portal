import { z } from "zod";
import { queuedDepositFreezesSchema } from "./loan-deposit-freeze.schema";

const amount = z.number().finite().nonnegative().refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.0001);
const projectAmount = z.number().finite().nonnegative();
const revenueAmount = z.preprocess((value) => typeof value === "string" && /^\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value, z.number().finite().nonnegative().max(9999999999.99).refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 0.0001));
const optionalText = z.string().optional();

export const individualGuarantorSchema = z.object({
  guarantor_id: z.number().int().positive(),
  relationship_with_borrower: z.string().max(50).optional(),
  guarantee_amount: amount.optional(),
  consent_date: optionalText,
  remarks: optionalText,
}).strict();

export const individualMortgageSchema = z.object({
  collateral_type_cd: z.number().int().positive(),
  mortgage_description: z.string().trim().min(1),
  ownership_type_cd: z.number().int().positive().optional(),
  market_value: amount.optional(),
  mortgage_execution_date: optionalText,
  expiry_date: optionalText,
}).strict();

export const individualProjectSchema = z.object({
  project_name: z.string().trim().min(1),
  project_category: optionalText,
  business_activity: optionalText,
  project_address: optionalText,
  member_loc_id: z.number().int().positive().optional(),
  add_type_cd: z.number().int().positive().nullable().optional(),
  latitude: z.number().finite().min(-90).max(90).optional(),
  longitude: z.number().finite().min(-180).max(180).optional(),
  project_start_date: optionalText,
  existing_project: z.boolean().optional(),
  total_project_cost: projectAmount.optional(),
  applicant_contribution: projectAmount.optional(),
  other_funding: projectAmount.optional(),
  proposed_loan_amount: projectAmount.optional(),
  expected_monthly_net_income: projectAmount.optional(),
  expected_monthly_revenue: revenueAmount.optional(),
  expected_monthly_expenditure: revenueAmount.optional(),
  existing_monthly_income: projectAmount.optional(),
}).strict().superRefine((project, ctx) => {
  if ((project.expected_monthly_revenue === undefined) !== (project.expected_monthly_expenditure === undefined)) ctx.addIssue({ code: "custom", path: ["expected_monthly_revenue"], message: "Revenue and expenditure must be supplied together" });
});

export const individualChildrenSchema = z.object({
  guarantors: z.array(individualGuarantorSchema).max(20).optional(),
  mortgages: z.array(individualMortgageSchema).max(20).optional(),
  project: individualProjectSchema.optional(),
  deposit_freezes: queuedDepositFreezesSchema.optional(),
}).strict().superRefine((input, ctx) => {
  const ids = input.guarantors?.map((item) => item.guarantor_id) ?? [];
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: "custom", path: ["guarantors"], message: "Guarantors must be unique" });
});

export type IndividualLoanChildren = z.infer<typeof individualChildrenSchema>;
