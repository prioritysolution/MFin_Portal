export type LoanDisbursementRow = {
  disbursement_id: number;
  disbursement_no: string;
  loan_account_id: number;
  loan_account_no: string;
  application_id: number;
  application_no: string;
  cust_type_cd: number;
  member_id: number | null;
  member_name: string;
  group_id: number | null;
  group_name: string | null;
  batch_id?: number | null;
  disbursement_date: string;
  gross_amount: number;
  charge_deduction: number;
  other_deduction: number;
  net_amount: number;
  payment_mode_cd: number;
  payment_mode: string;
  reference_no: string | null;
  cheque_no: string | null;
  sb_account_id: number | null;
  sb_account_no: string | null;
  is_final: boolean;
  status: string; // "Final" | "Draft"
  approval_status: string; // "Approved" | "Pending" | "rejected"
  voucher_id: number | null;
  voucher_no: string | null;
  voucher_note: string | null;
  approved_at?: string | null;
  savings_trans_id?: number | null;
  savings_status_cd?: number | null;
  savings_voucher_id?: number | null;
  savings_post_status?: "posted" | "pending_approval" | "voucher_pending" | null;
  approved_by: number | null;
  approved_by_name: string | null;
  remarks: string | null;
  branch_id: number;
  branch_name: string;
  created_by: number;
  requires_separate_checker?: boolean | number | null;
  created_by_name: string;
  created_on: string;
};

export type LoanDisbursementReadyRow = {
  loan_account_id: number;
  loan_account_no: string;
  application_id: number;
  application_no: string;
  member_name: string;
  borrower_code?: string | null;
  group_name?: string | null;
  scheme_name?: string | null;
  branch_name?: string | null;
  loan_date?: string | null;
  loan_amount: number | string;
  disbursed_amount: number | string;
  undisbursed_amount: number | string;
};

export type LoanDisbursementListQuery = {
  disbursement_id?: number;
  loan_account_id?: number;
  branch_id?: number;
  approval?: "ready" | "pending" | "approved";
  is_final?: boolean;
  payment_mode_cd?: number;
  from_date?: string;
  to_date?: string;
  keyword?: string;
  page?: number;
  per_page?: number;
};

export type LoanDisbursementListResult<T = LoanDisbursementRow> = {
  items: T[];
  total: number;
  meta?: { total: number; page: number; per_page: number; last_page: number; has_more: boolean };
};

export type DisbursementChargeItem = {
  loan_charge_id: number | null;
  charge_id: number;
  charge_name: string;
  deduct_during_cd: number;
  deduct_during?: string;
  source: "application" | "scheme" | "slab";
  member_id?: number | null;
  slab_id?: number | null;
  charge_amount: number;
  tax_amount: number;
  waived_amount: number;
  net_amount: number;
};

export type LoanDisbursementPreviewQuery = {
  loan_account_id: number;
  gross_amount?: number;
  other_deduction?: number;
};

export type LoanDisbursementPreviewResult = {
  loan_account_id: number;
  loan_amount: number;
  disbursed_amount: number;
  undisbursed_amount: number;
  pending_disbursements: number;
  gross_amount: number;
  application_charges_total?: number;
  sanction_charges_total?: number;
  disbursement_charges_total?: number;
  waived_charges_total?: number;
  previously_collected_charges_total?: number;
  charge_deduction: number;
  other_deduction: number;
  net_amount: number;
  will_be_final: boolean;
  charges: DisbursementChargeItem[];
  default_disbursement_mode?: 1 | 2 | 3 | null;
  default_payment_mode_cd?: 1 | 3 | 4 | null;
  group_member_savings_route_cd?: 1 | 2 | null;
  default_savings_route_cd?: 1 | 2 | null;
  default_sb_account_id?: number | null;
  savings_accounts?: { sb_account_id: number; account_no: string; holder_name: string; scheme_name: string | null; savings_route_cd: 1 | 2 }[] | null;
};

export type LoanDisbursementAddInput = {
  loan_account_id: number;
  disbursement_date?: string;
  gross_amount: number;
  other_deduction?: number;
  payment_mode_cd: 1 | 3 | 4;
  reference_no?: string;
  sb_account_id?: number;
  is_final?: boolean;
  remarks?: string;
};

export type LoanDisbursementAddResult = LoanDisbursementRow & {
  charges?: DisbursementChargeItem[];
  savings_transaction?: {
    trans_id: number;
    trans_no: string;
    status_cd: number;
    balance_after: number;
    savings_voucher?: {
      voucher_id: number;
      voucher_no: string;
    } | null;
    message: string;
  } | null;
  schedule_summary?: {
    loan_account_id: number;
    installments: number;
    installment_amount: number;
    final_due_date: string;
    message: string;
  } | null;
  reschedule_amount?: number | null;
  reschedule_status?: "not_required" | "blocked_existing_collections" | "pending_reschedule" | "rescheduled" | null;
  savings_post_status?: "posted" | "pending_approval" | "voucher_pending" | null;
};

export type LoanDisbursementApproveInput = {
  disbursement_id: number;
  approve?: boolean;
  remarks?: string;
};
