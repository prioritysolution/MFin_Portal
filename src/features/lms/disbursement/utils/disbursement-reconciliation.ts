import type { DepositAccount } from "@/features/deposits/savings/types/deposit-account.types";
import { apiDateToIso } from "@/lib/date-format";
import { loanFeeStage } from "@/features/los/utils/loan-fees";
import type {
  DisbursementChargeItem,
  LoanDisbursementPreviewResult,
} from "../types/disbursement.types";

export const DISBURSEMENT_SUPPORTED_MODES = [1, 3, 4] as const;
export type SupportedDisbursementMode = (typeof DISBURSEMENT_SUPPORTED_MODES)[number];

export type DisbursementPreviewReconciliation = {
  ok: boolean;
  errors: string[];
};

export function previewSavingsDestinations(preview: LoanDisbursementPreviewResult | null | undefined) {
  if (!Array.isArray(preview?.savings_accounts)) return [];
  return preview.savings_accounts.filter((row) => row && Number.isSafeInteger(row.sb_account_id) && row.sb_account_id > 0 && (row.savings_route_cd === 1 || row.savings_route_cd === 2) && typeof row.account_no === "string" && typeof row.holder_name === "string");
}

/** Compare the financial terms and each member/slab charge that the operator reviewed. */
export function disbursementReviewSnapshot(preview: LoanDisbursementPreviewResult): string {
  return JSON.stringify({
    terms: [preview.loan_account_id, preview.undisbursed_amount, preview.pending_disbursements, preview.gross_amount, preview.charge_deduction, preview.other_deduction, preview.net_amount, preview.will_be_final, preview.previously_collected_charges_total],
    charges: preview.charges.map((item) => JSON.stringify([item.loan_charge_id, item.charge_id, item.source, item.member_id, item.slab_id, item.deduct_during_cd, item.charge_amount, item.tax_amount, item.waived_amount, item.net_amount])).sort(),
  });
}

/** Exact integer paise conversion without floating-point accumulation drift. */
export function toPaise(amount: number): number {
  return Math.round(amount * 100);
}

/** Build a stable React key for disbursement charge rows where charge_id can repeat across members/slabs. */
export function getDisbursementChargeRowKey(
  charge: DisbursementChargeItem,
  index: number,
): string {
  return [
    charge.source,
    charge.loan_charge_id ?? "none",
    charge.member_id ?? "none",
    charge.slab_id ?? "none",
    charge.charge_id,
    charge.deduct_during_cd,
    index,
  ].join(":");
}

/** Filter group-41 options down to documented supported disbursement modes (1=Cash, 3=Bank Transfer, 4=S/B). */
export function filterSupportedDisbursementModes<T extends { value: string | number }>(
  options: readonly T[],
): T[] {
  const allowed = new Set<string>(DISBURSEMENT_SUPPORTED_MODES.map(String));
  return options.filter((opt) => allowed.has(String(opt.value)));
}

/**
 * Check documented S/B account eligibility:
 * - deposit_type_cd = 1 (Savings)
 * - appl_status_cd = 2 (Approved) when supplied by DepositAccountList
 * - operational_status_cd = 1 (Active) or status_cd = 1 + isActive = true
 * - closing_date IS NULL and !isClosed
 * - owned primarily by expectedBorrowerId (individual cust_type_cd = 2 when enforced)
 */
export function isEligibleBorrowerSavingsAccount(
  account: DepositAccount,
  expectedBorrowerId?: number | null,
  expectedCustTypeCd: number | null = 2,
): boolean {
  const isSavings = account.depositTypeCd === 1;
  const isApproved = account.applStatusCd === 2;
  const operationalCode = account.operationalStatusCd;
  const isOperational = operationalCode === 1 && account.statusCd === 1 && account.isActive === true;
  const isOpen = account.closingDateVerified === true && !account.isClosed && !account.closingDate;
  const belongsToBorrower =
    expectedBorrowerId != null && expectedBorrowerId > 0 && account.custIdPrimary === expectedBorrowerId;
  const matchesCustType =
    expectedCustTypeCd == null || account.custTypeCd === expectedCustTypeCd;

  return (
    isSavings &&
    account.hasSavingsDetail === true &&
    isApproved &&
    isOperational &&
    isOpen &&
    belongsToBorrower &&
    matchesCustType
  );
}

/** Strictly reconcile disbursement preview amounts and charge deductions in integer paise. */
export function reconcileDisbursementPreview(
  preview: LoanDisbursementPreviewResult | null | undefined,
  expected?: {
    loanAccountId?: number;
    grossAmount?: number;
    otherDeduction?: number;
  },
): DisbursementPreviewReconciliation {
  const errors: string[] = [];
  if (!preview || typeof preview !== "object") {
    return { ok: false, errors: ["Disbursement preview is unavailable."] };
  }

  if (expected?.loanAccountId != null && preview.loan_account_id !== expected.loanAccountId) {
    errors.push("Preview loan account does not match the selected loan account.");
  }

  const numericFields: Array<[string, unknown]> = [
    ["loan_amount", preview.loan_amount],
    ["disbursed_amount", preview.disbursed_amount],
    ["undisbursed_amount", preview.undisbursed_amount],
    ["gross_amount", preview.gross_amount],
    ["charge_deduction", preview.charge_deduction],
    ["other_deduction", preview.other_deduction],
    ["net_amount", preview.net_amount],
  ];
  for (const [field, val] of numericFields) {
    if (typeof val !== "number" || !Number.isFinite(val)) {
      errors.push(`Invalid preview ${field} value.`);
    }
  }
  if (errors.length > 0) return { ok: false, errors };

  if (expected?.grossAmount != null && toPaise(preview.gross_amount) !== toPaise(expected.grossAmount)) {
    errors.push("Preview gross amount does not match entered tranche amount.");
  }
  if (
    expected?.otherDeduction != null &&
    toPaise(preview.other_deduction) !== toPaise(expected.otherDeduction)
  ) {
    errors.push("Preview other deduction does not match entered deduction.");
  }

  if (toPaise(preview.gross_amount) <= 0) {
    errors.push("Gross disbursement amount must be greater than zero.");
  }
  if (toPaise(preview.gross_amount) > toPaise(preview.undisbursed_amount)) {
    errors.push("Gross disbursement amount exceeds undisbursed balance.");
  }
  if (toPaise(preview.other_deduction) < 0 || toPaise(preview.charge_deduction) < 0) {
    errors.push("Deduction amounts cannot be negative.");
  }

  const expectedNetPaise =
    toPaise(preview.gross_amount) -
    toPaise(preview.charge_deduction) -
    toPaise(preview.other_deduction);
  if (expectedNetPaise !== toPaise(preview.net_amount)) {
    errors.push("Preview net disbursement does not equal gross minus deductions.");
  }

  if (!Array.isArray(preview.charges)) {
    errors.push("Preview charge breakdown is missing.");
    return { ok: false, errors };
  }

  const stageTotals = { application: 0, sanction: 0, disbursement: 0 };
  for (const row of preview.charges) {
    if (
      typeof row.charge_amount !== "number" ||
      !Number.isFinite(row.charge_amount) ||
      typeof row.tax_amount !== "number" ||
      !Number.isFinite(row.tax_amount) ||
      typeof row.waived_amount !== "number" ||
      !Number.isFinite(row.waived_amount) ||
      typeof row.net_amount !== "number" ||
      !Number.isFinite(row.net_amount)
    ) {
      errors.push(`Invalid charge row amount for charge ${row.charge_name || row.charge_id}.`);
      continue;
    }
    const rowNetPaise =
      toPaise(row.charge_amount) +
      toPaise(row.tax_amount) -
      toPaise(row.waived_amount);
    if (rowNetPaise !== toPaise(row.net_amount)) {
      errors.push(
        `Charge "${row.charge_name}" net amount (${row.net_amount}) does not match fee + tax - waived.`,
      );
    }
    const stage = loanFeeStage(row.deduct_during_cd);
    if (!stage) errors.push("Unknown charge deduction stage.");
    else stageTotals[stage] += toPaise(row.net_amount);
  }

  if (stageTotals.disbursement !== toPaise(preview.charge_deduction)) {
    errors.push("Sum of charge rows does not match total charge deduction.");
  }
  const declared = preview.disbursement_charges_total;
  if (declared != null && (!Number.isFinite(declared) || toPaise(declared) !== stageTotals.disbursement)) {
    errors.push("Disbursement fee total does not match its rows.");
  }

  return { ok: errors.length === 0, errors };
}

/** Normalize API or ISO calendar date string to ISO YYYY-MM-DD for safe lexicographical comparison. */
export function normalizeToIsoDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const converted = apiDateToIso(trimmed) ?? trimmed;
  const match = /^(\d{4}-\d{2}-\d{2})/.exec(converted);
  return match ? match[1] : null;
}

export function validateDisbursementDateBounds(params: {
  disbursementDateIso: string;
  businessDateIso?: string | null;
  loanDate?: string | null;
  previousTrancheDate?: string | null;
}): "future" | "beforeLoanDate" | "beforePreviousTranche" | null {
  const disbIso = normalizeToIsoDate(params.disbursementDateIso);
  if (!disbIso) return null;

  const businessIso = normalizeToIsoDate(params.businessDateIso);
  if (businessIso && disbIso > businessIso) {
    return "future";
  }

  const loanIso = normalizeToIsoDate(params.loanDate);
  if (loanIso && disbIso < loanIso) {
    return "beforeLoanDate";
  }

  const prevIso = normalizeToIsoDate(params.previousTrancheDate);
  if (prevIso && disbIso < prevIso) {
    return "beforePreviousTranche";
  }

  return null;
}
