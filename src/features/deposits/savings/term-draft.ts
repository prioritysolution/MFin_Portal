import {
  MATU_INS_PAY_TO_SB,
  MATU_INS_RENEW_PAY_INTEREST,
  PAYMENT_MODE_BANK_TRANSFER,
  PAYMENT_MODE_CASH,
  PAYMENT_MODE_SB_ACCOUNT,
  TD_PROD_DAILY,
  TD_PROD_RECURRING,
  UTR_PATTERN,
} from "./deposit-account.constants";
import { todayYmd } from "./deposit-account.rules";
import type { DepositAccountTdInput } from "./types/deposit-account.types";

export type TermDraft = {
  startDate: string;
  startTouched: boolean;
  refAcNo: string;
  periodYy: string;
  periodMm: string;
  periodDd: string;
  instAmount: string;
  instNo: string;
  matuInsCd: string;
  sbCreditAcId: string;
  autoDebit: boolean;
  tdsDeduct: boolean;
  collectDeposit: boolean;
  paymentModeCd: string;
  utrNo: string;
  sbDebitAcId: string;
  remarks: string;
};

export type TermField =
  | "tdStartDate"
  | "tdRefAcNo"
  | "tdPeriod"
  | "tdInstAmount"
  | "tdInstNo"
  | "tdSbCreditAcId"
  | "tdUtrNo"
  | "tdSbDebitAcId";

export type TermIssue =
  | "start"
  | "ref"
  | "periodRange"
  | "periodRequired"
  | "periodWholeMonths"
  | "amount"
  | "instNo"
  | "sbCredit"
  | "utr"
  | "sbDebit";

const MAX_AMOUNT = 99999999.99;

export function emptyTermDraft(): TermDraft {
  return {
    startDate: "",
    startTouched: false,
    refAcNo: "",
    periodYy: "",
    periodMm: "",
    periodDd: "",
    instAmount: "",
    instNo: "",
    matuInsCd: "",
    sbCreditAcId: "",
    autoDebit: false,
    tdsDeduct: false,
    collectDeposit: true,
    paymentModeCd: String(PAYMENT_MODE_CASH),
    utrNo: "",
    sbDebitAcId: "",
    remarks: "",
  };
}

/** Daily and recurring deposits collect installments; others take one deposit. */
export function takesInstallments(prodTypeCd: number | null): boolean {
  return prodTypeCd === TD_PROD_DAILY || prodTypeCd === TD_PROD_RECURRING;
}

export function needsSbCredit(matuInsCd: string): boolean {
  const code = Number(matuInsCd);
  return code === MATU_INS_RENEW_PAY_INTEREST || code === MATU_INS_PAY_TO_SB;
}

export function sbCreditRequired(matuInsCd: string): boolean {
  return Number(matuInsCd) === MATU_INS_PAY_TO_SB;
}

function wholeNumber(value: string): number {
  return value.trim() ? Number(value) : 0;
}

function addTermCalendarDays(startYmd: string, yy: number, mm: number, dd: number): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(startYmd)) return null;
  const [y, m, d] = startYmd.split("-").map(Number);
  if (!y || !m || !d) return null;
  const startUtc = Date.UTC(y, m - 1, d);
  const totalMonths = yy * 12 + mm;
  const targetYear = y + Math.floor((m - 1 + totalMonths) / 12);
  const targetMonth = (m - 1 + totalMonths) % 12;
  const maxDayInMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(d, maxDayInMonth);
  const endUtc = Date.UTC(targetYear, targetMonth, clampedDay + dd);
  const days = Math.round((endUtc - startUtc) / 86_400_000);
  return days > 0 ? Math.min(days, 32767) : null;
}

/** Default full-period installment count for Daily and Recurring deposits. */
export function fullTermInstallments(
  draft: Pick<TermDraft, "periodYy" | "periodMm" | "periodDd">,
  prodTypeCd: number | null,
  startDate: string,
): number | null {
  if (!takesInstallments(prodTypeCd)) return null;
  const yy = wholeNumber(draft.periodYy);
  const mm = wholeNumber(draft.periodMm);
  const dd = wholeNumber(draft.periodDd);
  if (![yy, mm, dd].every(Number.isInteger) || yy < 0 || mm < 0 || dd < 0 || yy + mm + dd === 0) {
    return null;
  }
  if (prodTypeCd === TD_PROD_RECURRING) {
    const months = yy * 12 + mm;
    return months > 0 ? Math.min(months, 32767) : null;
  }
  if (prodTypeCd === TD_PROD_DAILY) {
    if (yy === 0 && mm === 0) return dd > 0 ? Math.min(dd, 32767) : null;
    return addTermCalendarDays(startDate, yy, mm, dd);
  }
  return null;
}

export function termStartDate(draft: TermDraft, applDate: string): string {
  return draft.startTouched ? draft.startDate : applDate;
}

export function termIssues(
  draft: TermDraft,
  applDate: string,
  prodTypeCd: number | null,
  minStartDate?: string,
): Partial<Record<TermField, TermIssue>> {
  const issues: Partial<Record<TermField, TermIssue>> = {};
  const start = termStartDate(draft, applDate);
  const floor = minStartDate || "";
  if (!start || (applDate && start < applDate) || (floor && start < floor) || start > todayYmd()) issues.tdStartDate = "start";
  if (draft.refAcNo.trim().length > 15) issues.tdRefAcNo = "ref";

  const yy = wholeNumber(draft.periodYy);
  const mm = wholeNumber(draft.periodMm);
  const dd = wholeNumber(draft.periodDd);
  if (
    ![yy, mm, dd].every(Number.isInteger) ||
    yy < 0 ||
    yy > 50 ||
    mm < 0 ||
    mm > 120 ||
    dd < 0 ||
    dd > 120
  ) {
    issues.tdPeriod = "periodRange";
  } else if (yy + mm + dd === 0) {
    issues.tdPeriod = "periodRequired";
  } else if (prodTypeCd === TD_PROD_RECURRING && dd > 0) {
    issues.tdPeriod = "periodWholeMonths";
  }

  const amount = Number(draft.instAmount);
  if (!draft.instAmount.trim() || !Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT) {
    issues.tdInstAmount = "amount";
  }

  if (takesInstallments(prodTypeCd) && draft.instNo.trim()) {
    const count = Number(draft.instNo);
    const max = prodTypeCd === TD_PROD_RECURRING ? yy * 12 + mm : null;
    if (!Number.isInteger(count) || count < 1 || count > 32767 || (max != null && count > max)) {
      issues.tdInstNo = "instNo";
    }
  }

  if (sbCreditRequired(draft.matuInsCd) && !draft.sbCreditAcId) {
    issues.tdSbCreditAcId = "sbCredit";
  }
  if (
    draft.collectDeposit &&
    Number(draft.paymentModeCd) === PAYMENT_MODE_BANK_TRANSFER &&
    !UTR_PATTERN.test(draft.utrNo.trim())
  ) {
    issues.tdUtrNo = "utr";
  }
  if (
    draft.collectDeposit &&
    Number(draft.paymentModeCd) === PAYMENT_MODE_SB_ACCOUNT &&
    !draft.sbDebitAcId
  ) {
    issues.tdSbDebitAcId = "sbDebit";
  }
  return issues;
}

export function toTermInput(
  draft: TermDraft,
  prodTypeCd: number | null,
): DepositAccountTdInput {
  const sbCredit = needsSbCredit(draft.matuInsCd) && draft.sbCreditAcId
    ? Number(draft.sbCreditAcId)
    : null;
  const paymentModeCd = draft.paymentModeCd ? Number(draft.paymentModeCd) : null;
  const utrNo =
    paymentModeCd === PAYMENT_MODE_BANK_TRANSFER && draft.utrNo.trim()
      ? draft.utrNo.trim().toUpperCase()
      : null;
  const sbDebit =
    paymentModeCd === PAYMENT_MODE_SB_ACCOUNT && draft.sbDebitAcId
      ? Number(draft.sbDebitAcId)
      : null;
  return {
    startDate: draft.startTouched ? draft.startDate : undefined,
    refAcNo: draft.refAcNo.trim().toUpperCase() || null,
    periodYy: wholeNumber(draft.periodYy),
    periodMm: wholeNumber(draft.periodMm),
    periodDd: wholeNumber(draft.periodDd),
    instAmount: Number(draft.instAmount),
    instNo: takesInstallments(prodTypeCd) && draft.instNo.trim() ? Number(draft.instNo) : null,
    matuInsCd: draft.matuInsCd ? Number(draft.matuInsCd) : null,
    sbCreditAcId: sbCredit,
    ...(draft.autoDebit ? { autoDebit: true } : {}),
    tdsDeduct: draft.tdsDeduct,
    collectDeposit: true,
    paymentModeCd,
    utrNo,
    sbDebitAcId: sbDebit,
    remarks: draft.remarks.trim() || null,
  };
}
