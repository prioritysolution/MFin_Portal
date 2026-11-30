export const FINANCE_APPROVAL_ITEM_TYPES = [
  "deposit_account",
  "share_subscription",
  "savings_transaction",
  "td_settlement",
] as const;

export type FinanceApprovalItemType =
  (typeof FINANCE_APPROVAL_ITEM_TYPES)[number];

export type FinanceApprovalItem = {
  itemType: FinanceApprovalItemType;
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
