import type { LoanDisbursementRow } from "../types/disbursement.types";

/** The server remains authoritative for checker roles and branch access. */
export function requiresAnotherDisbursementChecker(
  row: LoanDisbursementRow,
  currentUserId: number | null | undefined,
): boolean {
  const requiresChecker = row.requires_separate_checker === true || row.requires_separate_checker === 1;
  const makerId = Number(row.created_by);
  return requiresChecker && currentUserId != null && Number.isInteger(makerId) && makerId > 0 && makerId === currentUserId;
}
