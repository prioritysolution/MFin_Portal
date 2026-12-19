import { z } from "zod";
const count = z.number().int().min(0).max(127).nullable().optional();
const money = z.number().finite().min(0).max(999999.99).refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 0.000001).nullable().optional();
export const loanHouseholdSchema = z.object({ family_member: count, earning_member: count, monthly_income: money, agri_income: money, business_income: money, other_income: money, monthly_expenses: money, existing_loan_emi: money, proposed_loan_emi: money }).strict().refine((v) => Object.values(v).some((x) => x != null), "At least one household value is required").refine((v) => v.family_member == null || v.earning_member == null || v.earning_member <= v.family_member, "Earning members cannot exceed family members");
export type LoanHouseholdInput = z.infer<typeof loanHouseholdSchema>;
export type LoanHouseholdRecord = LoanHouseholdInput & { id: number; loan_application_id: number; total_monthly_income: number | null };
