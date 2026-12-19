import type { LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";

/** Use the configured application duration, with the documented mapping for older scheme responses. */
export function schemeRepaymentDuration(scheme: LoanSchemeSetup | null, slabSchedule?: number | null): number | null {
  if (!scheme) return null;
  const schedule = scheme.repayScheduleCd;
  const expected = schedule === 1 ? 1 : schedule === 2 ? 2 : schedule === 3 || schedule === 4 ? 4 : null;
  if (expected == null || (slabSchedule != null && slabSchedule !== schedule)) return null;

  // Older scheme responses can omit the derived default. Quote and save still need it.
  const duration = scheme.defaultRepayDurationCd ?? expected;
  return Number.isInteger(duration) && duration >= 1 && duration <= 127 ? duration : null;
}
