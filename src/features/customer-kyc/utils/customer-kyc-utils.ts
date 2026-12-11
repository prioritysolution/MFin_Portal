import type { MemberKycDocument } from "@/features/onboarding/member-kyc/types/member-kyc.types";

export type TabId = "pending" | "verified" | "rejected" | "all";

export type KycCounts = {
  pending: number;
  verified: number;
  rejected: number;
};

export type DocTypeOption = {
  value: string;
  label: string;
  id: string;
};

export const QUICK_REJECT_KEYS = [
  "imageUnclear",
  "nameMismatch",
  "dobMismatch",
  "numberMismatch",
  "documentExpired",
  "tampered",
] as const;

export function parseDateValue(value: string | null): Date | null {
  if (!value) return null;
  const dmy = /^(\d{2})\/(\d{2})\/(\d{4})(?:$|[T ](.*))$/.exec(value.trim());
  const normalized = dmy
    ? `${dmy[3]}-${dmy[2]}-${dmy[1]}${dmy[4] ? ` ${dmy[4]}` : ""}`
    : value.trim();
  const parsed = new Date(
    normalized.includes("T") || normalized.includes(" ")
      ? normalized.replace(" ", "T")
      : `${normalized.slice(0, 10)}T00:00:00`,
  );
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function tabStatus(tab: TabId): 0 | 1 | 2 | undefined {
  if (tab === "verified") return 1;
  if (tab === "rejected") return 2;
  if (tab === "all") return undefined;
  return 0;
}

export function daysUntil(value: string | null, referenceDate = new Date()): number | null {
  const date = parseDateValue(value);
  if (!date) return null;
  const midnight = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const todayMidnight = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  ).getTime();
  return Math.round((midnight - todayMidnight) / 86400000);
}

export function isRowMemberLocked(row: MemberKycDocument): boolean {
  return row.memberStatusCd === 4 || row.memberStatusCd === 5;
}

export function canVerifyKycDocument(row: MemberKycDocument, ownUserId: string): boolean {
  return (
    row.isActive &&
    row.verifyStatus === 0 &&
    !row.isExpired &&
    !isRowMemberLocked(row) &&
    String(row.createdBy ?? "") !== ownUserId
  );
}

/**
 * Merges a partial list of KYC status totals (returned by summary requests or active tab list)
 * into existing counts while preserving unaffected buckets.
 */
export function mergeKycCounts(
  current: KycCounts,
  updates: readonly (readonly [0 | 1 | 2, number])[],
): KycCounts {
  const next = { ...current };
  for (const [status, total] of updates) {
    if (status === 0) next.pending = total;
    else if (status === 1) next.verified = total;
    else if (status === 2) next.rejected = total;
  }
  return next;
}
