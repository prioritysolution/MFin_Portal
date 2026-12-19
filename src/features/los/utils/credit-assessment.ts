import type {
  LoanEligibilityCheckItem,
  LoanEligibilityResult,
} from "../types/los.types";

export type CheckOutcome = "passed" | "failed" | "not_evaluated";

export function classifyEligibilityCheckOutcome(
  item: Pick<LoanEligibilityCheckItem, "passed">,
): CheckOutcome {
  if (item.passed === true) return "passed";
  if (item.passed === false) return "failed";
  return "not_evaluated";
}

export function summarizeEligibilityChecks(checks: LoanEligibilityCheckItem[]) {
  let passed = 0;
  let failed = 0;
  let notEvaluated = 0;
  let mandatoryFailedOrMissing = 0;

  for (const chk of checks) {
    if (chk.passed === true) {
      passed += 1;
    } else if (chk.passed === false) {
      failed += 1;
      if (chk.is_mandatory) mandatoryFailedOrMissing += 1;
    } else {
      notEvaluated += 1;
      if (chk.is_mandatory) mandatoryFailedOrMissing += 1;
    }
  }

  return {
    total: checks.length,
    passed,
    failed,
    notEvaluated,
    mandatoryFailedOrMissing,
  };
}

export function computeTotalObligations(eligibility: LoanEligibilityResult): number | null {
  if (
    eligibility.existing_obligation == null &&
    eligibility.proposed_monthly_installment == null
  ) {
    return null;
  }
  return (
    (eligibility.existing_obligation ?? 0) +
    (eligibility.proposed_monthly_installment ?? 0)
  );
}

export function isScoreAvailable(eligibility: LoanEligibilityResult): boolean {
  return (
    typeof eligibility.internal_score === "number" &&
    Number.isFinite(eligibility.internal_score) &&
    eligibility.score_status !== "unavailable"
  );
}

export function isBureauAvailable(eligibility: LoanEligibilityResult): boolean {
  const status = (eligibility.bureau_verification_status ?? "").trim().toLowerCase();
  return Boolean(status) && status !== "unavailable";
}
