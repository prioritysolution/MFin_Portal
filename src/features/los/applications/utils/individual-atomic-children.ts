import type { LoanApplicationDetail } from "../../types/los.types";
import type { IndividualLoanChildren } from "../../schemas/loan-individual-children.schema";
import type { PendingGuarantorDraft } from "../components/LoanGuarantorSection";
import type { PendingMortgageDraft } from "../components/LoanMortgageSection";
import type { ProjectFormDraft } from "../components/LoanProjectsSection";
import { projectExtraFields } from "../components/LoanProjectsSection";
import { apiDateToIso } from "@/lib/date-format";
import { atomicDepositLiensMatch } from "./deposit-lien-status";

export function buildIndividualChildren(guarantors: PendingGuarantorDraft[], mortgages: PendingMortgageDraft[], project: ProjectFormDraft, calculatedForecast = false): IndividualLoanChildren {
  return {
    ...(guarantors.length ? { guarantors: guarantors.map((item) => ({ guarantor_id: item.guarantorId, relationship_with_borrower: item.relationship.trim() || undefined, guarantee_amount: item.guaranteeAmount ?? undefined, consent_date: item.consentDate || undefined, remarks: item.remarks?.trim() || undefined })) } : {}),
    ...(mortgages.length ? { mortgages: mortgages.map((item) => ({ collateral_type_cd: item.collateralTypeCd, mortgage_description: item.description.trim(), ownership_type_cd: item.ownershipTypeCd, market_value: item.marketValue ?? undefined, mortgage_execution_date: item.executionDate || undefined, expiry_date: item.expiryDate || undefined })) } : {}),
    ...(project.projectName.trim() ? { project: { project_name: project.projectName.trim(), project_category: project.projectCategory.trim() || undefined, business_activity: project.businessActivity.trim() || undefined, project_address: project.memberLocId ? undefined : project.projectAddress.trim() || undefined, ...projectExtraFields(project), total_project_cost: project.totalProjectCost ? Number(project.totalProjectCost) : undefined, applicant_contribution: project.applicantContribution ? Number(project.applicantContribution) : undefined, other_funding: project.otherFunding ? Number(project.otherFunding) : undefined, proposed_loan_amount: project.proposedLoanAmount ? Number(project.proposedLoanAmount) : undefined, ...(project.expectedMonthlyRevenue && project.expectedMonthlyExpenditure ? { expected_monthly_revenue: Number(project.expectedMonthlyRevenue), expected_monthly_expenditure: Number(project.expectedMonthlyExpenditure) } : !calculatedForecast && project.expectedMonthlyNetIncome ? { expected_monthly_net_income: Number(project.expectedMonthlyNetIncome) } : {}), existing_monthly_income: project.existingMonthlyIncome ? Number(project.existingMonthlyIncome) : undefined } } : {}),
  };
}

/** Do not repeat child writes if the atomic create committed but read-back differs. */
export function atomicChildrenMatch(detail: LoanApplicationDetail, children: IndividualLoanChildren): boolean {
  if (!atomicDepositLiensMatch(detail, children.deposit_freezes)) return false;
  const guarantors = children.guarantors ?? [];
  const mortgages = children.mortgages ?? [];
  if (!guarantors.length && !mortgages.length && !children.project) return true;
  const savedGuarantors = detail.guarantors ?? [];
  const savedMortgages = detail.mortgages ?? [];
  if (savedGuarantors.length !== guarantors.length || savedMortgages.length !== mortgages.length) return false;
  const sameNumber = (actual: number | null | undefined, expected: number | null | undefined) => expected === undefined || (expected === null ? actual === null : actual != null && Number(actual) === expected);
  const sameDate = (actual: string | null | undefined, expected: string | undefined) => expected === undefined || Boolean(actual && (apiDateToIso(actual) ?? actual) === (apiDateToIso(expected) ?? expected));
  if (!guarantors.every((item) => savedGuarantors.some((saved) => saved.loan_application_id === detail.application_id && saved.guarantor_id === item.guarantor_id && (item.relationship_with_borrower === undefined || saved.relationship_with_borrower === item.relationship_with_borrower) && (item.remarks === undefined || saved.remarks === item.remarks) && sameNumber(saved.guarantee_amount, item.guarantee_amount) && sameDate(saved.consent_date, item.consent_date)))) return false;
  const remaining = [...savedMortgages];
  for (const item of mortgages) {
    const index = remaining.findIndex((saved) => saved.loan_application_id === detail.application_id && saved.collateral_type_cd === item.collateral_type_cd && saved.mortgage_description === item.mortgage_description && (item.ownership_type_cd === undefined || saved.ownership_type_cd === item.ownership_type_cd) && sameNumber(saved.market_value, item.market_value) && sameDate(saved.mortgage_execution_date, item.mortgage_execution_date) && sameDate(saved.expiry_date, item.expiry_date));
    if (index < 0) return false;
    remaining.splice(index, 1);
  }
  if (!children.project) return detail.project == null;
  const project = detail.project;
  const expected = children.project;
  if (!project || !Number.isInteger(project.project_id) || project.project_id < 1 || project.loan_application_id !== detail.application_id || project.project_name !== expected.project_name) return false;
  return (expected.project_category === undefined || project.project_category === expected.project_category)
    && (expected.business_activity === undefined || project.business_activity === expected.business_activity)
    && (expected.member_loc_id !== undefined || expected.project_address === undefined || project.project_address === expected.project_address)
    && (expected.existing_project === undefined || project.existing_project === expected.existing_project)
    && sameDate(project.project_start_date, expected.project_start_date)
    && sameNumber(project.latitude, expected.latitude) && sameNumber(project.longitude, expected.longitude)
    && sameNumber(project.total_project_cost, expected.total_project_cost)
    && sameNumber(project.applicant_contribution, expected.applicant_contribution)
    && sameNumber(project.other_funding, expected.other_funding)
    && sameNumber(project.proposed_loan_amount, expected.proposed_loan_amount)
    && sameNumber(project.expected_monthly_net_income, expected.expected_monthly_net_income)
    && sameNumber(project.expected_monthly_revenue, expected.expected_monthly_revenue)
    && sameNumber(project.expected_monthly_expenditure, expected.expected_monthly_expenditure)
    && sameNumber(project.existing_monthly_income, expected.existing_monthly_income);
}
