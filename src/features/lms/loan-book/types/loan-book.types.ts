import type { LoanScheduleRow } from "@/features/lms/repayment-schedule/types/repayment-schedule.types";
import type { LoanDisbursementRow } from "@/features/lms/disbursement/types/disbursement.types";
import type {
  LoanApplicationCharge,
  LoanApplicationDepositFreeze,
  LoanApplicationGuarantor,
  LoanApplicationMortgage,
} from "@/features/los/types/los.types";

export type LoanBookBucket =
  | "current"
  | "par"
  | "npa"
  | "closed"
  | "approval_pending"
  | "par_1_30"
  | "par_31_60"
  | "par_61_90"
  | "npa_90_plus"
  | string;

export type LoanBookRow = {
  loan_account_id: number;
  loan_account_no: string;
  application_id: number;
  application_no: string;
  batch_id?: number | null;
  cust_type_cd: number;
  cust_type: string;
  member_id: number | null;
  member_name: string;
  member_ref_code: string | null;
  mobile_no: string | null;
  group_id: number | null;
  group_name: string | null;
  center_id: number | null;
  center_name: string | null;
  scheme_id: number;
  scheme_name: string;
  loan_date: string | null;
  loan_amount: number;
  interest_rate: number;
  disbursed_amount: number;
  undisbursed_amount?: number | null;
  principal_outstanding: number;
  total_collected: number;
  principal_collected: number;
  interest_collected: number;
  installment_amount: number | null;
  tenure: number;
  repay_duration_cd?: number | null;
  repay_duration_desc?: string | null;
  paid_installments: number;
  next_due_date: string | null;
  next_due_amount: number | null;
  principal_due: number;
  interest_due: number;
  overdue_principal: number;
  overdue_interest: number;
  overdue_amount: number;
  overdue_installments: number;
  penalty_due: number;
  oldest_due_date: string | null;
  dpd: number;
  bucket: LoanBookBucket;
  is_defaulter: boolean;
  is_npa: boolean;
  final_due_date: string | null;
  ln_status_cd: number;
  ln_status: string;
  branch_id: number | null;
  branch_name: string;
  fo_id: number | null;
  fo_name: string | null;
};

export type LoanBookSummary = {
  total_count: number;
  active_count: number;
  total_outstanding: number;
  total_overdue: number;
  par_count: number;
  par_amount: number;
  npa_count: number;
  npa_amount: number;
  current_count: number;
  closed_count: number;
};

export type LoanBookListQuery = {
  loan_account_id?: number;
  branch_id?: number;
  group_id?: number;
  center_id?: number;
  scheme_id?: number;
  fo_id?: number;
  member_id?: number;
  ln_status_cd?: number;
  bucket?: LoanBookBucket;
  is_defaulter?: boolean;
  is_npa?: boolean;
  as_on_date?: string;
  keyword?: string;
  page?: number;
  per_page?: number;
};

export type LoanBookListResult = {
  items: LoanBookRow[];
  total: number;
  summary: LoanBookSummary | null;
};

export type LoanAccountDetail = LoanBookRow & {
  schedule?: unknown[];
  mappedSchedule?: LoanScheduleRow[];
  collections?: Array<Record<string, unknown>>;
  disbursements?: LoanDisbursementRow[];
  adjustments?: Array<Record<string, unknown>>;
  charges?: LoanApplicationCharge[];
  guarantors?: LoanApplicationGuarantor[];
  mortgages?: LoanApplicationMortgage[];
  deposit_freezes?: LoanApplicationDepositFreeze[];
  purpose_id?: number | null;
  purpose_name?: string | null;
  payment_mode_cd?: number | null;
  payment_mode?: string | null;
  bank_name?: string | null;
  bank_branch?: string | null;
  bank_account_no?: string | null;
  bank_ifsc_code?: string | null;
  sb_account_id?: number | null;
};

export type LoanMemberLedgerEntry = {
  date: string;
  entry_date: string;
  loan_account_id: number;
  loan_account_no: string;
  entry_type: "disbursement" | "collection" | "adjustment" | string;
  ref_no: string;
  voucher_id: number | null;
  voucher_no: string | null;
  narration: string;
  debit: number;
  credit: number;
  interest: number;
  penalty: number;
  total: number;
  balance: number;
};

export type LoanMemberLedgerQuery = {
  loan_account_id?: number;
  member_id?: number;
  from_date?: string;
  to_date?: string;
};

export type LoanMemberLedgerResult = {
  opening_balance: number;
  entries: LoanMemberLedgerEntry[];
  closing_balance: number;
};
