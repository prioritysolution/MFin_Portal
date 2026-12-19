export type MemberLedgerMember = {
  memberId: number;
  memberCode: string;
  refCode: string;
  memberName: string;
  mobileNo: string;
  branchId: number | null;
};

export type MemberLedgerAccount = {
  accountId: number;
  holderRole: string;
  fullAccountNo: string;
  applNo: string;
  holderName: string;
  depositTypeCd: number;
  depositTypeDesc: string;
  schemeCode: string;
  schemeName: string;
  prodTypeDesc: string;
  statusCd: number;
  statusDesc: string;
  isClosed: boolean;
  closingDate: string | null;
  currentBalance: number | null;
  instAmount: number | null;
  instNo: number | null;
  maturityDate: string | null;
  maturityAmt: number | null;
};

export type MemberLedgerSection = {
  accountCount: number;
  openAccountCount: number;
  totalBalance: number;
  totalCredit: number;
  totalDebit: number;
  accounts: MemberLedgerAccount[];
};

export type MemberLedger = {
  member: MemberLedgerMember;
  savings: MemberLedgerSection;
  termDeposit: MemberLedgerSection;
};

export type MemberLedgerSummary = {
  fromDate: string | null;
  toDate: string | null;
  openingBalance: number;
  openingDate?: string | null;
  accountOpeningDeposit?: number | null;
  openingEntryMatched?: boolean | null;
  totalCredit: number;
  totalDebit: number;
  closingBalance: number;
  postedCount: number;
  pendingCount: number;
  rejectedCount: number;
};

export type GroupLedgerQuery = {
  groupId: number;
  branchId?: number;
  depositTypeCd: 1 | 2;
  accountState: "all" | "open" | "closed";
  schemeId?: number;
  keyword?: string;
  page: number;
  perPage: number;
};

export type GroupLedgerResult = {
  accounts: import("../member-ledger.utils").LedgerAccountItem[];
  savingsCount: number;
  termCount: number;
  sections: { savings: { totalBalance: number | null; unknownCount: number }; term: { totalBalance: number | null; unknownCount: number } };
  meta: MemberLedgerMeta;
};

export type MemberLedgerPageSummary = {
  firstDate: string | null;
  lastDate: string | null;
  openingBalance: number | null;
  closingBalance: number | null;
};

export type MemberLedgerTransaction = {
  transId: number;
  transNo: string;
  transDate: string;
  transModeDesc: string;
  transTypeDesc: string;
  creditAmount: number;
  debitAmount: number;
  runningBalance: number | null;
  ledgerNarration: string;
  voucherNo: string;
  statusCd: number;
  statusDesc: string;
};

export type MemberLedgerMeta = {
  total: number;
  page: number;
  perPage: number;
  lastPage: number;
  hasMore: boolean;
};

export type MemberLedgerTransactions = {
  summary: MemberLedgerSummary;
  pageSummary: MemberLedgerPageSummary | null;
  transactions: MemberLedgerTransaction[];
  meta: MemberLedgerMeta;
};

export type MemberLedgerSectionKey = "savings" | "term";

export type MemberLedgerTransactionQuery = {
  memberId: number;
  accountId: number;
  section: MemberLedgerSectionKey;
  fromDate?: string;
  toDate?: string;
  includePending?: boolean;
  sort?: "asc" | "desc";
  page?: number;
  perPage?: number;
};
