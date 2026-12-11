import { SAVINGS_DEPOSIT_TYPE } from "@/features/deposits/savings/deposit-account.constants";
import {
  TRANS_DEPOSIT,
  TRANS_WITHDRAWAL,
  UTR_PATTERN,
  type TransMode,
} from "../savings-transaction.constants";
import type {
  SavingsAccountBalance,
  SavingsCustomerAccount,
} from "../types/savings-transaction.types";

export function moneyAmount(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value > 0 ? value : null;
}

export function cents(value: number): number {
  return Math.round(value * 100);
}

export function formatAccountLabel(account: SavingsCustomerAccount): string {
  return [account.fullAccountNo || account.applNo, account.holderName]
    .filter(Boolean)
    .join(" · ");
}

export type ValidationFailure =
  | { code: "accountRequired" }
  | { code: "savingsOnly" }
  | { code: "balanceRequired" }
  | { code: "withdrawalBlocked" }
  | { code: "depositBlocked" }
  | { code: "amountInvalid" }
  | { code: "futureDate" }
  | { code: "utrRequired" }
  | { code: "effectRange" }
  | { code: "exceedsBalance"; limit: number }
  | { code: "minimumBalanceRule"; maxPartialWithdrawal: number };

export function validateSavingsTransactionFields(input: {
  selected: SavingsCustomerAccount | null;
  balance: SavingsAccountBalance | null;
  transTypeCd: string;
  amount: string;
  mode: TransMode;
  utrNo: string;
  transDate: string;
  effectDate: string;
  today: string;
}): ValidationFailure | null {
  const {
    selected,
    balance,
    transTypeCd,
    amount,
    mode,
    utrNo,
    transDate,
    effectDate,
    today,
  } = input;

  if (!selected) return { code: "accountRequired" };
  if (selected.depositTypeCd !== SAVINGS_DEPOSIT_TYPE) return { code: "savingsOnly" };
  if (!balance || balance.accountId !== selected.accountId) return { code: "balanceRequired" };
  if (transTypeCd === String(TRANS_WITHDRAWAL) && !balance.canWithdraw) {
    return { code: "withdrawalBlocked" };
  }
  if (transTypeCd === String(TRANS_DEPOSIT) && !balance.canDeposit) {
    return { code: "depositBlocked" };
  }
  const parsed = moneyAmount(amount);
  if (parsed == null) return { code: "amountInvalid" };
  if (transDate && transDate > today) return { code: "futureDate" };
  if (effectDate && effectDate > today) return { code: "futureDate" };
  if (transTypeCd === String(TRANS_DEPOSIT) && mode === "OL") {
    if (!UTR_PATTERN.test(utrNo.trim().toUpperCase())) {
      return { code: "utrRequired" };
    }
  }
  const startDate = balance.startDate ?? null;
  const effectiveTrans = transDate || today;
  if (startDate && effectiveTrans < startDate) return { code: "effectRange" };
  if (effectDate && effectDate > effectiveTrans) return { code: "effectRange" };
  if (startDate && effectDate && effectDate < startDate) {
    return { code: "effectRange" };
  }

  const currentBalance = balance.currentBalance ?? selected.currentBalance ?? null;
  const limit =
    transTypeCd === String(TRANS_WITHDRAWAL)
      ? (balance.withdrawableAmount ?? currentBalance)
      : balance.depositRemaining;
  if (
    limit != null &&
    cents(parsed) > cents(limit) &&
    (transTypeCd === String(TRANS_WITHDRAWAL) || balance.depositRemaining != null)
  ) {
    return { code: "exceedsBalance", limit };
  }
  if (
    transTypeCd === String(TRANS_WITHDRAWAL) &&
    balance.maxPartialWithdrawal != null &&
    balance.availableBalance != null
  ) {
    const entered = cents(parsed);
    if (entered > cents(balance.maxPartialWithdrawal) && entered !== cents(balance.availableBalance)) {
      return { code: "minimumBalanceRule", maxPartialWithdrawal: balance.maxPartialWithdrawal };
    }
  }
  return null;
}
