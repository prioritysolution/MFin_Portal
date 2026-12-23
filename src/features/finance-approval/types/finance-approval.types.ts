export const FINANCE_APPROVAL_ITEM_TYPES = [
  "deposit_account",
  "share_subscription",
  "savings_transaction",
  "td_settlement",
  "savings_closure",
] as const;

export type FinanceApprovalItemType =
  (typeof FINANCE_APPROVAL_ITEM_TYPES)[number];

export const VOUCHER_APPROVAL_PAGES = ["voucher", "banking", "investment", "borrowings"] as const;
export type VoucherApprovalPage = (typeof VOUCHER_APPROVAL_PAGES)[number];
export type FinanceApprovalPage = "membership" | "deposit" | VoucherApprovalPage;

export function isVoucherApprovalPage(value: string): value is VoucherApprovalPage {
  return VOUCHER_APPROVAL_PAGES.some((page) => page === value);
}

export type FinanceApprovalTransferLeg = {
  accountId: number;
  accountNo: string;
  transactionId: number;
  transactionNo: string;
};

export type FinanceApprovalTransfer = {
  source: FinanceApprovalTransferLeg;
  destination: FinanceApprovalTransferLeg;
};

export type FinanceApprovalItem = {
  itemType: string;
  recordId: number;
  referenceNo: string;
  title: string;
  partyName: string;
  amount: number | null;
  branchId: number;
  branchName: string;
  statusCode: number;
  statusDescription: string;
  requestedBy: number | null;
  requestedByName: string;
  requestedAt: string;
  canApprove: boolean;
  canReject?: boolean;
  requiresSeparateChecker?: boolean | null;
  loanFee?: { applicationId: number; applicationNo: string | null; stageCode: number; requiresSeparateChecker: boolean } | null;
  settlementTypeCode?: number | null;
  paymentModeCode?: number | null;
  utrNo?: string | null;
  openingTransactionRef?: string | null;
  transfer?: FinanceApprovalTransfer | null;
  closure?: Record<string, unknown> | null;
};

export type FinanceApprovalMeta = {
  total: number;
  page: number;
  perPage: number;
  lastPage: number;
  hasMore: boolean;
};

export type FinanceApprovalListResult = {
  items: FinanceApprovalItem[];
  meta: FinanceApprovalMeta;
};

export type FinanceApprovalListQuery = {
  itemType?: FinanceApprovalItemType;
  branchId?: number;
  keyword?: string;
  excludeBatched?: boolean;
  page?: number;
  perPage?: number;
};

export type FinanceApprovalActionInput = {
  itemType: FinanceApprovalItemType;
  recordId: number;
  approve: boolean;
  remarks?: string;
};

export type FinanceApprovalActionResult = {
  message: string;
  data: unknown;
};

export type VoucherApprovalDetails = {
  date: string;
  reference: string;
  status: string;
  maker: string;
  checker: string;
  particulars: string;
  totalDebit: number | null;
  totalCredit: number | null;
  lines: { ledger: string; subledger: string; debit: number | null; credit: number | null }[];
};
