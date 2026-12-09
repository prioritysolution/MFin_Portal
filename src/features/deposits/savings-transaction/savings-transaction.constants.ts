import type { ApplOption } from "@/features/master/appl-options";
import { UTR_PATTERN } from "@/features/deposits/savings/deposit-account.constants";

export { UTR_PATTERN };

export const TRANS_DEPOSIT = 1;
export const TRANS_WITHDRAWAL = 2;
export const STATUS_POSTED = 1;
export const STATUS_PENDING = 2;
export const STATUS_REJECTED = 3;
export const OPT_TRANS_TYPE = 36;
export const OPT_PAYMENT_MODE = 41;

export const TRANS_MODES = ["CA", "CQ", "TR", "OL"] as const;
export type TransMode = (typeof TRANS_MODES)[number];
export type DepositTransMode = "CA" | "OL";

const DEPOSIT_MODE_BY_OPT: Record<number, DepositTransMode> = {
  1: "CA",
  3: "OL",
};

/**
 * Map active `ApplOptionsList?opt_grp_id=41` options (`1` Cash, `3` Bank Transfer)
 * to savings deposit `trans_mode` codes (`CA`, `OL`).
 */
export function buildDepositModeOptions(
  options: ApplOption[],
  fallbackLabel: (code: DepositTransMode) => string,
): { value: DepositTransMode; label: string }[] {
  return options
    .filter((option) => option.isActive && Object.hasOwn(DEPOSIT_MODE_BY_OPT, option.optCode))
    .slice()
    .sort((left, right) => left.srlNo - right.srlNo || left.optCode - right.optCode)
    .map((option) => {
      const code = DEPOSIT_MODE_BY_OPT[option.optCode]!;
      return {
        value: code,
        label: option.optDescription?.trim() || fallbackLabel(code),
      };
    });
}

/** Statuses that block a withdrawal. Freezed (4) also blocks deposits. */
export const WITHDRAWAL_BLOCKED = new Set([2, 3, 4, 5, 7]);
export const DEPOSIT_BLOCKED = new Set([4]);
