import type { LoanFeePaymentInput, LoanFeePaymentResult, loanFeeStatuses } from "../schemas/loan-fee-payment.schema";

export type LoanBorrowerLookupItem = {
  member_id: number;
  ref_code: string;
  member_name: string;
  mobile_no: string;
  group_id: number | null;
  group_name: string | null;
  center_id: number | null;
  center_name: string | null;
  branch_id: number;
  branch_name: string;
  fo_id: number | null;
  fo_name: string | null;
  date_of_birth: string;
  joining_date: string;
  monthly_income: number;
  monthly_expense: number;
  bank_name: string | null;
  bank_account_no: string | null;
  ifsc_code: string | null;
  active_loan_count: number;
  loan_cycle: number;
  pending_application_no: string | null;
  overdue_amount: number;
  kyc_verified: boolean;
};

export type LoanBorrowerLookupQuery = {
  keyword?: string;
  branch_id?: number;
  group_id?: number;
  center_id?: number;
  cust_type_cd?: number;
  eligible_only?: boolean;
  page?: number;
  per_page?: number;
};

export type LoanApplicationSummary = {
  total_count: number;
  field_verification_count: number;
  approval_count: number;
  sanctioned_count: number;
  disbursed_count: number;
  rejected_count: number;
  total_requested: number;
  total_sanctioned: number;
};

export type LoanApplicationRow = {
  ecs_mode?: boolean | 0 | 1 | "0" | "1" | null;
  tentative_visit_date?: string | null;
  default_schedule_visit_date?: string | null;
  field_verification_max_offset_days?: number | null;
  application_id: number;
  batch_id?: number | null;
  application_no: string;
  application_date: string;
  cust_type_cd: number; // 1 Group / 2 Individual
  cust_type: string;
  cust_id_primary: number;
  member_name: string;
  member_ref_code: string;
  mobile_no: string;
  group_id: number | null;
  group_name?: string | null;
  group_code?: string | number | null;
  cust_id_joint1: number | null;
  joint1_name: string | null;
  cust_id_joint2: number | null;
  joint2_name: string | null;
  scheme_id: number;
  scheme_code: string;
  scheme_name: string;
  purpose_id: number | null;
  member_purposes: string | null;
  purpose: string | null;
  loan_cycle: number;
  appl_amount: number;
  appl_tenure: number;
  repay_duration_cd: number;
  repay_duration: string;
  /** `mst_appl_options` group 41: 1 Cash, 2 Bank Cheque, 3 Bank Transfer, 4 S/B Account, 5 Adjustment. */
  payment_mode_cd?: number | null;
  payment_mode?: string | null;
  beneficiary_name: string | null;
  bank_name?: string | null;
  bank_account_no: string | null;
  ifsc_code: string | null;
  sb_account_id?: number | null;
  sb_account_no?: string | null;
  prev_account_id?: number | null;
  prev_outsamt?: number | null;
  prev_outs_amt?: number | null;
  adjustment_ref?: string | null;
  guarantor_name: string | null;
  guarantor_count: number;
  mortgage_summary: string | null;
  collateral_summary: string | null;
  mortgage_count: number;
  freeze_count: number;
  charges_count: number;
  charges_total: number;
  charges_pending: number;
  application_charges_due?: number | string | null;
  sanction_charges_due?: number | string | null;
  member_count: number;
  sanctioned_amount: number | null;
  loan_account_id: number | null;
  loan_account_no: string | null;
  disbursed_amount: number | null;
  principal_outstanding: number | null;
  ln_status_cd: number | null;
  due_amount: number | null;
  collected_amount: number | null;
  appl_status_cd: number; // 1 Submitted, 2 Approved, 3 Rejected, 4 Resubmission
  appl_status: string;
  stage: string; // field_verification | approval | assessment | sanctioned | disbursed | rejected
  current_owner: string;
  recommendation_cd?: import("../schemas/credit-assessment.schema").CreditRecommendationCode | null;
  assessment_ref?: string | null;
  assessed_at?: string | null;
  remarks: string | null;
  branch_id: number;
  branch_code: string;
  branch_name: string;
  fo_id: number | null;
  fo_code: string | null;
  fo_name: string | null;
  created_by: number;
  created_by_name: string;
  created_at: string;
  modified_by: number | null;
  modified_by_name: string | null;
  modified_at: string | null;
};

export type LoanApplicationListQuery = {
  page?: number;
  per_page?: number;
  keyword?: string;
  stage?: string;
  application_id?: number;
  scheme_id?: number;
  purpose_id?: number;
  branch_id?: number;
  fo_id?: number;
  cust_type_cd?: number;
  appl_status_cd?: number;
  member_id?: number;
  group_id?: number;
  from_date?: string;
  to_date?: string;
};

export type LoanApplicationListResult = {
  items: LoanApplicationRow[];
  meta: {
    total: number;
    page: number;
    per_page: number;
    last_page: number;
    has_more: boolean;
    summary?: LoanApplicationSummary;
  };
};

export type LoanApplicationMember = {
  customer_id: number;
  member_name: string;
  ref_code: string;
  mobile_no: string;
  member_role: string;
  requested_amount: number;
  loan_purpose: string | null;
  monthly_income: number | null;
  monthly_expense: number | null;
  existing_loan_obligation: number | null;
  sanction_amount: number | null;
  disb_amount: number | null;
  appl_status: string | null;
};

export type LoanApplicationCharge = {
  loan_charge_id: number;
  loan_application_id: number;
  charge_id: number;
  charge_name: string;
  figure_cd: number;
  figure: string;
  charge_rate: number;
  deduct_during_cd: number;
  deduct_during?: string;
  is_refundable: boolean;
  charge_amount: number;
  tax_amount: number;
  total_charge: number;
  waived_amount: number;
  net_amount: number;
  payment_status?: (typeof loanFeeStatuses)[number] | null;
  payment_mode_cd?: number | null;
  paid_amount?: number | string | null;
  savings_trans_id?: number | null;
  savings_trans_no?: string | null;
  savings_status_cd?: number | null;
  waiver_reason: string | null;
  voucher_id: number | null;
  voucher_no: string | null;
  tr_status_cd: number;
  tr_status: string;
  created_by: number;
  created_by_name: string;
  created_at: string;
};

export type LoanApplicationGuarantor = {
  loan_guarantor_id: number;
  loan_application_id: number;
  guarantor_id: number;
  ref_code: string;
  guarantor_name: string;
  mobile_no: string;
  relationship_with_borrower: string | null;
  guarantee_amount: number | null;
  consent_date: string | null;
  consent_document_path: string | null;
  consent_document_url: string | null;
  release_date: string | null;
  release_by: number | null;
  release_by_name: string | null;
  remarks: string | null;
  created_by: number;
  created_by_name: string;
  created_at: string;
};

export type LoanApplicationMortgage = {
  mortgage_id: number;
  mortgage_no: string;
  loan_application_id: number;
  collateral_type_cd: number;
  collateral_type: string;
  mortgage_description: string;
  ownership_type_cd: number | null;
  ownership_type: string | null;
  market_value: number;
  expiry_date: string | null;
  mortgage_execution_date: string | null;
  release_date: string | null;
  released_by: number | null;
  released_by_name: string | null;
  release_reason: string | null;
  created_by: number;
  created_by_name: string;
  created_at: string;
  updated_at: string | null;
};

export type LoanApplicationProject = {
  project_id: number;
  loan_application_id: number;
  project_category: string | null;
  project_name: string;
  business_activity: string | null;
  project_address: string | null;
  member_loc_id?: number;
  add_type_cd?: number | null;
  add_type_name?: string | null;
  latitude: number | null;
  longitude: number | null;
  existing_project: boolean | null;
  project_start_date: string | null;
  total_project_cost: number | null;
  applicant_contribution: number | null;
  other_funding: number | null;
  proposed_loan_amount: number | null;
  expected_monthly_net_income: number | null;
  expected_monthly_revenue?: number | null;
  expected_monthly_expenditure?: number | null;
  feasibility_approved_by?: number | null;
  feasibility_approved_at?: string | null;
  feasibility_approval_remarks?: string | null;
  existing_monthly_income: number | null;
  created_by: number;
  created_by_name: string;
  created_at: string;
};

export type LoanApplicationDepositFreeze = {
  freeze_id: number;
  loan_application_id: number;
  application_no: string | null;
  deposit_account_id: number;
  deposit_appl_no: string | null;
  holder_name: string | null;
  deposit_type_cd: number;
  deposit_type: string | null;
  deposit_account_no: string | null;
  current_balance: number | null;
  available_balance: number | null;
  freeze_reference_no: string;
  freeze_type_cd: number;
  freeze_type: string;
  freeze_amount: number;
  freeze_date: string;
  freeze_status_cd: number;
  freeze_status: string;
  release_date: string | null;
  release_by: number | null;
  release_by_name: string | null;
  release_reason: string | null;
  created_by: number;
  created_by_name: string | null;
  created_at: string;
  updated_at: string | null;
};

export type LoanApplicationDetail = LoanApplicationRow & {
  application_charge_payment?: LoanFeePaymentResult | null;
  household?: import("../schemas/loan-household.schema").LoanHouseholdRecord | null;
  charges: LoanApplicationCharge[];
  guarantors: LoanApplicationGuarantor[];
  mortgages: LoanApplicationMortgage[];
  project: LoanApplicationProject | null;
  deposit_freezes: LoanApplicationDepositFreeze[];
  members: LoanApplicationMember[];
  inspections: LoanInspectionRow[];
  approvals: LoanApprovalRow[];
};

export type LoanApplicationQuoteInput = {
  scheme_id: number;
  application_date?: string;
  appl_amount: number;
  appl_tenure: number;
  repay_duration_cd: number;
  purpose_id?: number;
  member_id?: number;
};

export type LoanApplicationQuote = {
  default_schedule_visit_date?: string | null;
  field_verification_max_offset_days?: number | null;
  scheme_id: number;
  scheme_code?: string | null;
  scheme_name?: string | null;
  slab_id: number;
  slab_min_amount?: number | null;
  slab_max_amount?: number | null;
  slab_max_duration: number;
  repay_schedule_cd: number;
  repay_schedule: string;
  repay_duration_cd: number;
  repay_duration?: string | null;
  intt_type_cd?: number | null;
  intt_type: string;
  intt_on_cd?: number | null;
  intt_on?: string | null;
  repay_type_cd?: number | null;
  repay_type?: string | null;
  interest_rate: number;
  principal_amount: number;
  tenure: number;
  installment_amount: number;
  final_installment_amount: number;
  total_interest: number;
  total_repayable: number;
  application_charges_total: number;
  sanction_charges_total: number;
  disbursement_charges_total: number;
  total_charges: number;
  upfront_payment_total?: number;
  apr_net_amount?: number;
  net_disbursal_amount: number;
  apr_percent: number | null;
  purpose_id?: number | null;
  purpose_name?: string | null;
  project_required?: boolean | null;
  verification_required?: boolean;
  is_guarantor_reqd?: boolean;
  is_mortgage_reqd?: boolean;
  is_savings_linked_cr?: boolean;
  chk_cibil_enabled?: boolean;
  savings_balance: number | null;
  required_savings: number | null;
  schedule_installment_count?: number;
  schedule_expected_count?: number;
  schedule_complete?: boolean;
  schedule_kind?: "bullet_maturity" | "interest_only_balloon" | "periodic_amortized";
  schedule_frequency_basis?: "daily_365" | "weekly_52" | "actual_365" | "monthly_12";
  holiday_shift_policy?: "shift_next_working_day" | "allow_on_holiday";
  fee_reconciliation_basis?: string | null;
  first_due_date?: string | null;
  final_due_date?: string | null;
  fees: { charge_id: number; charge_name: string; deduct_during_cd: number; deduct_during?: string | null; charge_source?: string | null; charge_amount: number; tax_amount: number; waived_amount?: number; total_charge: number }[];
  schedule_preview: { installment_no: number; due_date: string; opening_principal: number; principal_due: number; interest_due: number; total_due: number; closing_principal: number }[];
};

export type LoanApplicationAddInput = {
  ecs_mode?: boolean | null;
  tentative_visit_date?: string | null;
  application_charge_payment?: LoanFeePaymentInput;
  deposit_freezes?: import("../schemas/loan-individual-children.schema").IndividualLoanChildren["deposit_freezes"];
  guarantors?: import("../schemas/loan-individual-children.schema").IndividualLoanChildren["guarantors"];
  mortgages?: import("../schemas/loan-individual-children.schema").IndividualLoanChildren["mortgages"];
  project?: import("../schemas/loan-individual-children.schema").IndividualLoanChildren["project"];
  household?: import("../schemas/loan-household.schema").LoanHouseholdInput | null;
  application_date?: string;
  cust_type_cd: number; // 2
  cust_id_primary: number;
  cust_id_joint1?: number | null;
  cust_id_joint2?: number | null;
  scheme_id: number;
  purpose_id?: number | null;
  appl_amount: number;
  appl_tenure: number;
  repay_duration_cd: number;
  payment_mode_cd?: number | null;
  beneficiary_name?: string | null;
  bank_name?: string | null;
  bank_account_no?: string | null;
  ifsc_code?: string | null;
  sb_account_id?: number | null;
  prev_account_id?: number | null;
  prev_outs_amt?: number | null;
  fo_id?: number | null;
  branch_id?: number | null;
  remarks?: string | null;
};

export type LoanApplicationBulkAddMember = {
  customer_id: number;
  requested_amount: number;
  loan_purpose?: string | null;
  monthly_income?: number | null;
  monthly_expense?: number | null;
  existing_loan_obligation?: number | null;
};

/** Member-batch response can omit borrower identity; resolve it via LoanApplicationGet. */
export type LoanMemberBatchResult = {
  batch_id: number;
  request_id: string;
  replayed: boolean;
  applications: { application_id: number; cust_id_primary?: number; batch_id?: number; application_no?: string | null; appl_status_cd?: number | null; appl_status?: string | null; ecs_mode?: boolean | 0 | 1 | "0" | "1" | null; tentative_visit_date?: string | null; application_charge_payment?: LoanFeePaymentResult | null }[];
};

export type LoanMemberBatchMember = {
  ecs_mode?: boolean | null;
  tentative_visit_date?: string | null;
  application_charge_payment?: LoanFeePaymentInput;
  household?: import("../schemas/loan-household.schema").LoanHouseholdInput;
  customer_id: number;
  requested_amount: number;
  scheme_id?: number;
  cust_id_joint1?: number;
  cust_id_joint2?: number;
  guarantors?: import("../schemas/loan-individual-children.schema").IndividualLoanChildren["guarantors"];
  mortgages?: import("../schemas/loan-individual-children.schema").IndividualLoanChildren["mortgages"];
  project?: import("../schemas/loan-individual-children.schema").IndividualLoanChildren["project"];
  deposit_freezes?: import("../schemas/loan-individual-children.schema").IndividualLoanChildren["deposit_freezes"];
  purpose_id?: number;
  appl_tenure?: number;
  repay_duration_cd?: number;
  beneficiary_name?: string;
  bank_account_no?: string;
  ifsc_code?: string;
  sb_account_id?: number;
  prev_outs_amt?: number;
  remarks?: string;
};

export type LoanMemberBatchInput = {
  member_terms_mode?: "member";
  request_id: string;
  group_id: number;
  application_date?: string;
  scheme_id?: number;
  branch_id?: number;
  fo_id?: number;
  purpose_id?: number;
  remarks?: string;
  appl_tenure?: number;
  repay_duration_cd?: number;
  members: LoanMemberBatchMember[];
};

export type LoanApplicationBulkAddInput = {
  application_date?: string;
  group_id: number;
  center_id?: number | null;
  scheme_id: number;
  purpose_id?: number | null;
  appl_tenure: number;
  repay_duration_cd: number;
  fo_id?: number | null;
  branch_id?: number | null;
  remarks?: string | null;
  payment_mode_cd?: number | null;
  beneficiary_name?: string | null;
  bank_name?: string | null;
  bank_account_no?: string | null;
  ifsc_code?: string | null;
  members: LoanApplicationBulkAddMember[];
};

export type LoanApplicationEditInput = Partial<Omit<LoanApplicationAddInput, "guarantors" | "mortgages" | "project" | "deposit_freezes" | "application_charge_payment">> & {
  application_id: number;
  group_id?: number | null;
  members?: LoanApplicationBulkAddMember[];
};

export type LoanApplicationStatusInput = {
  application_id: number;
  appl_status_cd: number; // 3 Reject, 4 Send back, 1 Resubmit
  remarks?: string;
};

export type LoanTimelineKycDocument = {
  doc_type: string;
  masked_number?: string | null;
  status: string;
  verified_at?: string | null;
  verified_by_name?: string | null;
};

export type LoanApplicationTimelineEvent = {
  seq: number;
  stage: string;
  date: string | null;
  by: string | null;
  result: string | null;
  amount: number | null;
  ref_no: string | null;
  remarks: string | null;
  details?: {
    status?: "verified" | "incomplete" | "missing" | null;
    verified_count?: number | null;
    document_count?: number | null;
    documents?: LoanTimelineKycDocument[] | null;
    doc_photo_verified?: boolean | null;
    inspection_date?: string | null;
    fo_name?: string | null;
    recorded_at?: string | null;
  } | null;
};

export type LoanEligibilityCheckItem = {
  member_id: number;
  member_name: string;
  param_id: number;
  parameter_name: string;
  rule: string;
  actual_value: string;
  passed: boolean | null;
  is_mandatory: boolean;
};

export type LoanEligibilityResult = {
  application_id: number;
  cust_type_cd: number;
  all_mandatory_passed: boolean;
  not_evaluated_count: number;
  income_basis?: string | null;
  monthly_income: number | null;
  internal_monthly_debt?: number | null;
  external_monthly_debt?: number | null;
  existing_obligation: number | null;
  proposed_monthly_installment: number | null;
  interest_rate: number | null;
  foir_percent: number | null;
  max_eligible_amount: number | null;
  outstanding_principal?: number | null;
  overdue_amount?: number | null;
  max_dpd?: number | null;
  active_loan_count?: number | null;
  closed_loan_count?: number | null;
  loan_cycle?: number | null;
  savings_linked_required?: boolean;
  savings_balance?: number | null;
  required_savings?: number | null;
  savings_link_passed?: boolean;
  chk_cibil_enabled?: boolean;
  sanction_blocked_by_cibil?: boolean;
  cibil_blocker_reason?: string | null;
  bureau_verification_status?: string | null;
  internal_score?: number | null;
  score_status?: string | null;
  failure_reasons?: string[] | null;
  checks: LoanEligibilityCheckItem[];
};

export type LoanInspectionFindings = {
  residence_address?: string | null;
  residence_status?: string | null;
  family_member?: number | string | null;
  earning_member?: number | string | null;
  income_sources?: string | null;
  monthly_income?: number | string | null;
  business_activity?: string | null;
  monthly_expenses?: number | string | null;
  existing_loan_emi?: number | string | null;
  financial_condition?: string | null;
};

export type LoanInspectionRow = {
  default_schedule_visit_date?: string | null;
  field_verification_max_offset_days?: number | null;
  inspection_id: number | null;
  loan_application_id: number;
  batch_id?: number | null;
  application_no: string;
  application_date: string;
  appl_amount: number;
  cust_type_cd: number;
  cust_type: string;
  customer_id: number;
  member_name: string;
  member_code?: string | number | null;
  group_name: string | null;
  scheme_name: string;
  inspection_date: string;
  schedule_visit_date?: string | null;
  fo_id: number | null;
  fo_code: string | null;
  fo_name: string;
  all_verified: boolean;
  applicant_verified?: boolean;
  residence_verified?: boolean;
  income_verified?: boolean;
  business_verified?: boolean;
  doc_photo_verified?: boolean;
  recommended_amount: number | null;
  inspection_notes: string | null;
  inspection_result_cd: number; // 1 Positive, 2 Negative, 3 Re-Inspection
  inspection_result: string;
  verification_status?: "pending" | "positive" | "negative" | "reinspection" | null;
  verification_details?: LoanInspectionFindings | null;
  gps_consent?: boolean | 0 | 1 | null;
  is_gps_consent_required?: boolean | 0 | 1 | null;
  evidence_files?: { name: string; kind: string; url: string }[] | null;
  latitude: number | null;
  longitude: number | null;
  photo_path: string | null;
  photo_url: string | null;
  appl_status_cd: number;
  appl_status: string;
  stage: string;
  branch_id: number;
  branch_name: string;
  created_by: number;
  created_by_name: string;
  created_at: string;
};

export type LoanInspectionListQuery = {
  page?: number;
  per_page?: number;
  pending_only?: boolean;
  application_id?: number;
  inspection_id?: number;
  fo_id?: number;
  branch_id?: number;
  inspection_result_cd?: number;
  from_date?: string;
  to_date?: string;
  keyword?: string;
};

export type LoanInspectionAddInput = {
  loan_application_id: number;
  customer_id?: number | null;
  inspection_date: string;
  schedule_visit_date?: string | null;
  fo_id: number;
  applicant_verified?: boolean;
  residence_verified?: boolean;
  income_verified?: boolean;
  business_verified?: boolean;
  doc_photo_verified?: boolean;
  recommended_amount?: number | null;
  inspection_notes?: string | null;
  inspection_result_cd: number;
  verification_details?: LoanInspectionFindings;
  gps_consent?: 0 | 1;
  latitude?: number | null;
  longitude?: number | null;
};

export type LoanInspectionEditInput = Partial<LoanInspectionAddInput> & {
  inspection_id: number;
};

export type LoanSanctionPreviewUpfrontDeduction = {
  member_id?: number | null;
  slab_id?: number | null;
  charge_id: number;
  charge_name: string;
  deduct_during_cd: number;
  deduct_during: string;
  source: string;
  charge_amount: number;
  amount: number;
  tax_amount: number;
  waived_amount: number;
  net_amount: number;
};

export type LoanSanctionPreviewScheduleItem = {
  installment_no: number;
  due_date: string;
  principal_due: number;
  interest_due: number;
  total_due: number;
  outs_principal: number;
};

export type LoanSanctionPreviewResult = {
  sanction_ready?: boolean;
  sanction_blockers?: string[];
  sanction_blocker_details?: { code: string; message?: string | null; amount_due?: string | number | null; project_ids?: number[] | null; setting_code?: string | null }[] | null;
  can_approve?: boolean | 0 | 1;
  eligibility_checks?: {
    member_id?: number | null;
    member_name?: string | null;
    param_id?: number | null;
    parameter_name: string;
    rule_text?: string | null;
    actual_value: string | number | boolean | null;
    passed: boolean | null;
    is_mandatory: boolean;
  }[];
  app_interest_rate?: number | null;
  repricing_changed?: boolean;
  application_id: number;
  sanctioned_amount: number;
  interest_rate: number;
  intt_type_cd: number;
  intt_type: string;
  interest_type: string;
  repay_type_cd: number;
  repay_type: string;
  loan_duration: number;
  repay_schedule_cd: number;
  repay_schedule: string;
  moratorium_days: number;
  installment_amount: number;
  total_interest: number;
  total_repayable: number;
  schedule_anchor_date?: string | null;
  first_due_date: string;
  last_due_date: string;
  total_deductions: number;
  total_charges?: number;
  upfront_payment_total?: number;
  apr_net_amount?: number;
  application_charges_total?: number;
  sanction_charges_total?: number;
  disbursement_charges_total?: number;
  waived_charges_total?: number;
  already_settled_charges_total?: number;
  schedule_installment_count?: number;
  schedule_expected_count?: number;
  schedule_complete?: boolean;
  schedule_kind?: "bullet_maturity" | "interest_only_balloon" | "periodic_amortized";
  schedule_frequency_basis?: "daily_365" | "weekly_52" | "actual_365" | "monthly_12";
  holiday_shift_policy?: "shift_next_working_day" | "allow_on_holiday";
  net_disbursal_amount: number;
  apr_percent: number | null;
  upfront_deductions: LoanSanctionPreviewUpfrontDeduction[];
  schedule_preview: LoanSanctionPreviewScheduleItem[];
};

export type LoanSanctionPreviewQuery = {
  application_id: number;
  sanctioned_amount?: number | string;
  interest_rate?: number | string;
  loan_duration?: number | string;
  repay_schedule_cd?: number | string;
  moratorium_days?: number | string;
  first_due_date?: string;
};

export type LoanApprovalRow = {
  loan_approval_id: number | null;
  application_id?: number;
  loan_application_id: number;
  application_no: string;
  application_date: string;
  cust_type_cd: number;
  cust_type: string;
  cust_id_primary: number;
  member_name: string;
  member_code?: string | number | null;
  group_name?: string | null;
  inspection_id?: number | null;
  inspection_date?: string | null;
  can_approve?: boolean | 0 | 1;
  scheme_id: number;
  scheme_name: string;
  application_amount: number;
  application_charges_due?: number | string | null;
  approval_queue_blocker?: string | null;
  appl_tenure: number;
  recommended_amount: number | null;
  sanctioned_amount: number | null;
  interest_rate: number | null;
  loan_duration: number | null;
  repay_schedule_cd: number | null;
  repay_schedule: string | null;
  moratorium_days: number | null;
  first_due_date: string | null;
  final_due_date?: string | null;
  schedule_anchor_date?: string | null;
  estimated_deductions?: number | null;
  estimated_net_disbursal_amount?: number | null;
  rejection_reason?: string | null;
  approval_date: string | null;
  approved_by: number;
  approver_name: string;
  approval_status_cd: number | null; // 1 Approved, 2 Rejected, 3 Revision
  approval_status: string;
  remarks: string | null;
  appl_status_cd: number;
  appl_status: string;
  branch_id: number;
  branch_name: string;
  fo_id: number | null;
  fo_name: string | null;
  loan_account_id: number | null;
  loan_account_no: string | null;
};

export type LoanApprovalListQuery = {
  page?: number;
  per_page?: number;
  pending_only?: boolean;
  approval_status_cd?: number;
  application_id?: number;
  loan_approval_id?: number;
  branch_id?: number;
  from_date?: string;
  to_date?: string;
  keyword?: string;
};

export type LoanApprovalListResult = {
  items: LoanApprovalRow[];
  total: number;
  meta: import("@/types/api").PaginationMeta;
};

export type LoanApprovalAddInput = {
  sanction_charge_payment?: LoanFeePaymentInput;
  loan_application_id: number;
  approval_status_cd: number; // 1 Approved, 2 Rejected, 3 Revision
  sanctioned_amount?: number;
  interest_rate?: number;
  loan_duration?: number;
  repay_schedule_cd?: number;
  moratorium_days?: number;
  first_due_date?: string;
  remarks?: string;
};

export type LoanApprovalAddResult = {
  sanction_charge_payment?: LoanFeePaymentResult | null;
  total_slab_charges?: number;
  slab_charges?: Array<{
    member_id: number | null;
    slab_id: number;
    charge_id: number;
    charge_name: string;
    deduct_during_cd: number;
    sanctioned_amount: number;
    charge_amount: number;
    tax_amount: number;
    net_amount: number;
  }>;
  loan_approval_id: number;
  application_id?: number;
  loan_application_id: number;
  appl_status_cd?: number;
  approval_status_cd: number;
  approval_status?: string;
  sanctioned_amount: number | null;
  interest_rate: number | null;
  loan_duration: number | null;
  loan_account_id?: number | null;
  loan_account_no?: string | null;
  estimated_deductions?: number | null;
  estimated_net_disbursal_amount?: number | null;
  released_deposit_freeze_ids?: number[];
  loan_account?: {
    loan_account_id: number;
    loan_account_no: string;
    loan_amount: number;
    disbursed_amount?: number;
    installment_amount?: number;
    next_due_date?: string | null;
    ln_status?: string;
  } | null;
  schedule_summary?: {
    loan_account_id: number;
    installments: number;
    installment_amount: number;
    total_interest?: number;
    amount_receivable?: number;
    first_due_date?: string;
    final_due_date: string;
    message?: string;
  } | null;
};
