import {
  SAVINGS_DEPOSIT_TYPE,
  TERM_DEPOSIT_TYPE,
} from "@/features/deposits/savings/deposit-account.constants";
import type { DepositAccount } from "@/features/deposits/savings/types/deposit-account.types";
import {
  STATUS_POSTED,
  TRANS_WITHDRAWAL,
} from "@/features/deposits/savings-transaction/savings-transaction.constants";
import type { SavingsTransaction } from "@/features/deposits/savings-transaction/types/savings-transaction.types";
import type { FinYear } from "@/features/master/fin-year/types/fin-year.types";
import { apiDateToIso } from "@/lib/date-format";
import type {
  MemberLedgerSectionKey,
  MemberLedgerTransaction,
} from "./types/member-ledger.types";

export type LedgerAccountItem = DepositAccount & {
  groupName?: string | null;
  resolvedMemberId?: number | null;
};

export type LedgerAccountStatusFilter = "all" | "open" | "closed";
export type LedgerTxnTypeFilter = "" | "1" | "2";
export type LedgerTxnStatusFilter = "posted" | "posted_pending" | "pending" | "rejected";
export type LedgerDatePreset =
  | "all"
  | "today"
  | "this_month"
  | "last_month"
  | "fin_year"
  | "custom";

export type LedgerDisplayRow = {
  transId: number;
  transNo: string;
  transDate: string;
  transTypeCd: number | null;
  transTypeDesc: string;
  transMode: string;
  transModeDesc: string;
  creditAmount: number;
  debitAmount: number;
  runningBalance: number | null;
  ledgerNarration: string;
  voucherNo: string;
  statusCd: number;
  statusDesc: string;
};

export type LedgerTrendPoint = {
  transId: number;
  date: string;
  transNo: string;
  balance: number;
  creditAmount: number;
  debitAmount: number;
};

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function parseIsoYmdParts(iso: string): { year: number; month: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!Number.isInteger(year) || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function normalizeFinYearDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  const converted = apiDateToIso(trimmed);
  if (converted && /^\d{4}-\d{2}-\d{2}$/.test(converted)) return converted;
  return null;
}

export function computeLedgerDatePresetRange(
  preset: Exclude<LedgerDatePreset, "custom">,
  businessDate: string,
  activeFinYear?: FinYear | null,
): { fromDate: string; toDate: string } {
  if (preset === "all") return { fromDate: "", toDate: "" };
  if (preset === "fin_year") {
    const fyStart = normalizeFinYearDate(activeFinYear?.startDate);
    const fyEnd = normalizeFinYearDate(activeFinYear?.endDate);
    return fyStart && fyEnd && fyStart <= fyEnd ? { fromDate: fyStart, toDate: fyEnd } : { fromDate: "", toDate: "" };
  }
  const parts = parseIsoYmdParts(businessDate);
  if (!parts) return { fromDate: "", toDate: "" };

  if (preset === "today") {
    return { fromDate: businessDate, toDate: businessDate };
  }

  if (preset === "this_month") {
    return {
      fromDate: `${parts.year}-${pad2(parts.month)}-01`,
      toDate: businessDate,
    };
  }

  if (preset === "last_month") {
    const firstOfCurrent = new Date(parts.year, parts.month - 1, 1);
    const lastOfPrev = new Date(firstOfCurrent.getFullYear(), firstOfCurrent.getMonth(), 0);
    const py = lastOfPrev.getFullYear();
    const pm = lastOfPrev.getMonth() + 1;
    const pd = lastOfPrev.getDate();
    return {
      fromDate: `${py}-${pad2(pm)}-01`,
      toDate: `${py}-${pad2(pm)}-${pad2(pd)}`,
    };
  }

  return { fromDate: "", toDate: "" };
}

export function resolveAccountMemberId(
  account: Pick<LedgerAccountItem, "custTypeCd" | "custIdPrimary" | "resolvedMemberId"> | null,
  selectedMemberId: number | null,
): number | null {
  if (!account) return null;
  if (selectedMemberId != null && selectedMemberId > 0) {
    // Only return selectedMemberId if this account belongs to an individual member or resolved member
    if (account.custTypeCd !== 1) return selectedMemberId;
  }
  if (account.resolvedMemberId != null && account.resolvedMemberId > 0) {
    return account.resolvedMemberId;
  }
  if (account.custTypeCd === 2 && account.custIdPrimary > 0) {
    return account.custIdPrimary;
  }
  return null;
}

export function filterLedgerAccounts(
  accounts: LedgerAccountItem[],
  filters: {
    schemeId: string;
    statusFilter: LedgerAccountStatusFilter;
    keyword: string;
  },
): LedgerAccountItem[] {
  const schemeIdNum = filters.schemeId ? Number(filters.schemeId) : null;
  const kw = filters.keyword.trim().toLowerCase();

  return accounts.filter((item) => {
    if (schemeIdNum && item.schemeId !== schemeIdNum) return false;
    if (filters.statusFilter === "open" && item.isClosed) return false;
    if (filters.statusFilter === "closed" && !item.isClosed) return false;
    if (kw) {
      const haystack = [
        item.fullAccountNo,
        item.accountNo != null ? String(item.accountNo) : "",
        item.applNo,
        item.holderName,
        item.primaryName,
        item.primaryRefCode,
        item.schemeCode,
        item.schemeName,
        item.groupName,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(kw)) return false;
    }
    return true;
  });
}

export function splitAccountsBySection(accounts: LedgerAccountItem[]): {
  savings: LedgerAccountItem[];
  term: LedgerAccountItem[];
} {
  const savings: LedgerAccountItem[] = [];
  const term: LedgerAccountItem[] = [];
  for (const item of accounts) {
    if (item.depositTypeCd === TERM_DEPOSIT_TYPE) term.push(item);
    else if (item.depositTypeCd === SAVINGS_DEPOSIT_TYPE) savings.push(item);
  }
  return { savings, term };
}

export function depositTypeForSection(section: MemberLedgerSectionKey): number {
  return section === "term" ? TERM_DEPOSIT_TYPE : SAVINGS_DEPOSIT_TYPE;
}

export function fromMemberLedgerTransaction(row: MemberLedgerTransaction): LedgerDisplayRow {
  return {
    transId: row.transId,
    transNo: row.transNo,
    transDate: row.transDate,
    transTypeCd: null,
    transTypeDesc: row.transTypeDesc,
    transMode: "",
    transModeDesc: row.transModeDesc,
    creditAmount: row.creditAmount,
    debitAmount: row.debitAmount,
    runningBalance: row.runningBalance,
    ledgerNarration: row.ledgerNarration,
    voucherNo: row.voucherNo,
    statusCd: row.statusCd,
    statusDesc: row.statusDesc,
  };
}

export function fromSavingsTransaction(row: SavingsTransaction): LedgerDisplayRow {
  const isWithdrawal = row.transTypeCd === TRANS_WITHDRAWAL;
  return {
    transId: row.transId,
    transNo: row.transNo,
    transDate: row.transDate,
    transTypeCd: row.transTypeCd,
    transTypeDesc: row.transTypeDesc,
    transMode: row.transMode,
    transModeDesc: row.transModeDesc,
    creditAmount: isWithdrawal ? 0 : row.transAmount,
    debitAmount: isWithdrawal ? row.transAmount : 0,
    runningBalance: row.balanceAfter,
    ledgerNarration: row.ledgerNarration || row.remarks,
    voucherNo: row.voucherNo,
    statusCd: row.statusCd,
    statusDesc: row.statusDesc,
  };
}

export function toPrintSavingsTransaction(
  row: LedgerDisplayRow,
  account: DepositAccount,
): SavingsTransaction {
  const isDebit = row.debitAmount > 0 && row.creditAmount <= 0;
  return {
    transId: row.transId,
    batchId: null,
    collectionGroupId: null,
    transNo: row.transNo,
    accountId: account.accountId,
    applNo: account.applNo,
    holderName: account.holderName || account.primaryName,
    custTypeCd: account.custTypeCd,
    memberName: account.primaryName,
    memberRefCode: account.primaryRefCode,
    accountNo: account.accountNo,
    fullAccountNo: account.fullAccountNo ?? "",
    depositTypeCd: account.depositTypeCd,
    depositTypeDesc: account.depositTypeDesc,
    schemeCode: account.schemeCode,
    schemeName: account.schemeName,
    transDate: row.transDate,
    effectDate: row.transDate,
    transMode: row.transMode,
    transModeDesc: row.transModeDesc,
    transTypeCd: row.transTypeCd ?? (isDebit ? TRANS_WITHDRAWAL : 1),
    transTypeDesc: row.transTypeDesc,
    transAmount: isDebit ? row.debitAmount : row.creditAmount,
    balanceAfter: row.runningBalance,
    ledgerNarration: row.ledgerNarration,
    branchName: account.branchName,
    foName: account.foName,
    remarks: "",
    statusCd: row.statusCd,
    statusDesc: row.statusDesc,
    createdBy: null,
    createdByName: "",
    createdAt: null,
    approvedByName: "",
    approvedAt: null,
    voucherId: null,
    voucherNo: row.voucherNo,
    voucherNote: "",
  };
}

export function buildBalanceTrendPoints(rows: MemberLedgerTransaction[]): LedgerTrendPoint[] {
  const posted = rows.filter(
    (row) => row.statusCd === STATUS_POSTED && row.runningBalance != null && Number.isFinite(row.runningBalance),
  );
  posted.sort((left, right) => {
    const byDate = left.transDate.localeCompare(right.transDate);
    return byDate !== 0 ? byDate : left.transId - right.transId;
  });
  return posted.map((row) => ({
    transId: row.transId,
    date: row.transDate,
    transNo: row.transNo || String(row.transId),
    balance: row.runningBalance as number,
    creditAmount: row.creditAmount,
    debitAmount: row.debitAmount,
  }));
}

export function getAccountDisplayNumber(account: Pick<DepositAccount, "fullAccountNo" | "accountNo" | "applNo">): string {
  return account.fullAccountNo || (account.accountNo != null ? String(account.accountNo) : account.applNo);
}
