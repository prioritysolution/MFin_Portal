import type { LoanFeePaymentInput } from "../schemas/loan-fee-payment.schema";
import type { LoanApplicationCharge } from "../types/los.types";

export type PayableLoanFeeStage = "application" | "sanction";
export type LoanFeeChoice = { key: string; mode: 1 | 4; accountId?: number };
export const LOAN_FEE_READ_KEYS = [
  "los:children:charges:*",
  "los:application:*",
  "los:applications:*",
  "los:inspections:*",
  "los:approvals:*",
  "los:sanction-preview:*",
  "los:deposit-candidates:*",
  "lms:disbursement-preview:*",
] as const;

export function quotedFeeKey(quoteKey: string, amount: number): string {
  return quoteKey ? `${quoteKey}:${amount.toFixed(2)}` : "";
}

export function loanFeeStage(code: number | string | null | undefined) {
  switch (Number(code)) {
    case 1: return "application";
    case 2:
    case 3: return "sanction";
    case 4:
    case 5: return "disbursement";
    default: return null;
  }
}

export function feePaymentInput(amount: number | null | undefined, key: string, choice?: LoanFeeChoice | null): LoanFeePaymentInput | undefined {
  if (!amount || amount <= 0 || !key || choice?.key !== key) return undefined;
  if (choice.mode === 4 && !choice.accountId) return undefined;
  return {
    payment_mode_cd: choice.mode,
    expected_amount: amount.toFixed(2),
    ...(choice.mode === 4 ? { sb_account_id: choice.accountId } : {}),
  };
}

export function loanFeeDue(rows: readonly LoanApplicationCharge[], stage: PayableLoanFeeStage) {
  return rows.reduce((paise, row) => {
    if (loanFeeStage(row.deduct_during_cd) !== stage ||
        (row.payment_status !== "unpaid" && row.payment_status !== "payment_rejected")) return paise;
    const amount = Number(row.net_amount);
    return paise + (Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0);
  }, 0) / 100;
}

export function canModifyLoanFee(row: LoanApplicationCharge) {
  return row.payment_status !== "paid" && row.payment_status !== "pending_approval" && row.tr_status_cd === 1;
}
