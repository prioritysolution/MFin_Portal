import type { LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";

/** Require the server's default and reject inconsistent scheme/slab schedules. */
export function schemeRepaymentDuration(scheme: LoanSchemeSetup | null, slabSchedule?: number | null): number | null {
  if (!scheme) return null;
  const duration = scheme.defaultRepayDurationCd;
  const schedule = scheme.repayScheduleCd;
  const expected = schedule === 1 ? 1 : schedule === 2 ? 2 : schedule === 3 || schedule === 4 ? 4 : null;
  if (expected == null || duration !== expected || (slabSchedule != null && slabSchedule !== schedule)) return null;
  return duration;
}
