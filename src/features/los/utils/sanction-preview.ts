import { isoDateToApi } from "@/lib/date-format";
import type {
  LoanApprovalAddInput,
  LoanSanctionPreviewResult,
  LoanSanctionPreviewUpfrontDeduction,
} from "../types/los.types";

export type SanctionTermsDraft = {
  applicationId: number;
  sanctionedAmount: string;
  interestRate: string;
  loanDuration: string;
  repayScheduleCd: string;
  moratoriumDays: string;
  firstDueDate: string;
};

export function buildSanctionTermsKey(draft: SanctionTermsDraft): string {
  return JSON.stringify([
    draft.applicationId,
    draft.sanctionedAmount.trim(),
    draft.interestRate.trim(),
    draft.loanDuration.trim(),
    draft.repayScheduleCd.trim(),
    draft.moratoriumDays.trim(),
    draft.firstDueDate.trim(),
  ]);
}

export function canSubmitLoanApprovalDecision(params: {
  decisionCd: 1 | 2 | 3;
  remarks: string;
  preview: LoanSanctionPreviewResult | null;
  previewedTermsKey: string;
  currentTermsKey: string;
  loadingPreview: boolean;
  submitting: boolean;
  cibilBlocked?: boolean;
}): { allowed: boolean; reason: "submitting" | "remarks_required" | "preview_loading" | "preview_stale" | "not_ready" | null } {
  if (params.submitting) {
    return { allowed: false, reason: "submitting" };
  }
  if ((params.decisionCd === 2 || params.decisionCd === 3) && !params.remarks.trim()) {
    return { allowed: false, reason: "remarks_required" };
  }
  if (params.decisionCd !== 1) {
    return { allowed: true, reason: null };
  }
  if (params.loadingPreview) {
    return { allowed: false, reason: "preview_loading" };
  }
  if (!params.preview || params.previewedTermsKey !== params.currentTermsKey) {
    return { allowed: false, reason: "preview_stale" };
  }
  if (params.preview.sanction_ready !== true || params.cibilBlocked === true || (params.preview.sanction_blockers?.length ?? 0) > 0) {
    return { allowed: false, reason: "not_ready" };
  }
  if (!isSanctionPreviewConsistent(params.preview)) return { allowed: false, reason: "not_ready" };
  return { allowed: true, reason: null };
}

/** A ready preview must contain a complete, reconciled schedule and current deductions. */
export function isSanctionPreviewConsistent(p: LoanSanctionPreviewResult): boolean {
  const money = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
  const cents = (v: number) => Math.round(v * 100);
  const stages = [p.application_charges_total, p.sanction_charges_total, p.disbursement_charges_total];
  if (![p.sanctioned_amount, p.total_interest, p.total_repayable, p.total_deductions, p.net_disbursal_amount, ...stages].every(money) || !Array.isArray(p.upfront_deductions) || !Array.isArray(p.schedule_preview)) return false;
  const sums = [0, 0, 0];
  for (const row of p.upfront_deductions) {
    const stage = row.deduct_during_cd === 1 ? 0 : row.deduct_during_cd === 2 || row.deduct_during_cd === 3 ? 1 : row.deduct_during_cd === 4 || row.deduct_during_cd === 5 ? 2 : -1;
    if (stage < 0 || ![row.charge_amount, row.tax_amount, row.waived_amount, row.net_amount].every(money) || cents(row.charge_amount) + cents(row.tax_amount) - cents(row.waived_amount) !== cents(row.net_amount)) return false;
    sums[stage] += cents(row.net_amount);
  }
  if (stages.some((v, i) => !money(v) || cents(v) !== sums[i]) || sums.reduce((a, b) => a + b, 0) !== cents(p.total_deductions) || Math.max(0, cents(p.sanctioned_amount) - cents(p.total_deductions)) !== cents(p.net_disbursal_amount)) return false;
  const rows = p.schedule_preview;
  const expected =
    p.schedule_kind === "interest_only_balloon"
      ? p.loan_duration
      : p.repay_schedule_cd === 4
        ? 1
        : p.loan_duration;
  if (!Number.isInteger(expected) || expected < 1 || p.schedule_complete !== true || p.schedule_expected_count !== expected || p.schedule_installment_count !== expected || rows.length !== expected) return false;
  let principal = 0, interest = 0, total = 0;
  for (const [i, row] of rows.entries()) {
    if (row.installment_no !== i + 1 || ![row.principal_due, row.interest_due, row.total_due].every(money) || cents(row.principal_due) + cents(row.interest_due) !== cents(row.total_due)) return false;
    principal += cents(row.principal_due); interest += cents(row.interest_due); total += cents(row.total_due);
  }
  return principal === cents(p.sanctioned_amount) && interest === cents(p.total_interest) && total === cents(p.total_repayable) && (!p.first_due_date || rows[0].due_date === p.first_due_date) && (!p.last_due_date || rows[rows.length - 1].due_date === p.last_due_date);
}

export function formatScheduleMethodDistinction(
  repayScheduleCd: number | null | undefined,
  repayScheduleLabel?: string | null,
): { code: number | null; label: string; durationGroupNote: boolean } {
  const code = repayScheduleCd ?? null;
  if (code === 4) {
    return {
      code,
      label: repayScheduleLabel || "Balloon (Terminal Principal)",
      durationGroupNote: true,
    };
  }
  if (code === 3) {
    return {
      code,
      label: repayScheduleLabel || "Monthly (Amortized Installments)",
      durationGroupNote: true,
    };
  }
  if (code === 2) {
    return { code, label: repayScheduleLabel || "Weekly", durationGroupNote: false };
  }
  if (code === 1) {
    return { code, label: repayScheduleLabel || "Daily", durationGroupNote: false };
  }
  return { code, label: repayScheduleLabel || "—", durationGroupNote: false };
}

export function groupDeductionsByStage(deductions: LoanSanctionPreviewUpfrontDeduction[]) {
  const applicationStage = deductions.filter((d) => d.deduct_during_cd === 1);
  const sanctionStage = deductions.filter(
    (d) => d.deduct_during_cd === 2 || d.deduct_during_cd === 3,
  );
  const disbursementStage = deductions.filter(
    (d) => d.deduct_during_cd === 4 || d.deduct_during_cd === 5,
  );
  const sumNet = (items: LoanSanctionPreviewUpfrontDeduction[]) =>
    items.reduce((acc, item) => acc + item.net_amount, 0);

  return {
    applicationStage,
    sanctionStage,
    disbursementStage,
    applicationTotal: sumNet(applicationStage),
    sanctionTotal: sumNet(sanctionStage),
    disbursementTotal: sumNet(disbursementStage),
  };
}

export function buildApprovalSubmitPayload(params: {
  applicationId: number;
  decisionCd: 1 | 2 | 3;
  draft: SanctionTermsDraft;
  preview: LoanSanctionPreviewResult | null;
  remarks: string;
}): LoanApprovalAddInput {
  const trimmedRemarks = params.remarks.trim();
  if (params.decisionCd !== 1) {
    return {
      loan_application_id: params.applicationId,
      approval_status_cd: params.decisionCd,
      remarks: trimmedRemarks || undefined,
    };
  }

  const rawDate =
    params.preview?.first_due_date || params.draft.firstDueDate.trim() || undefined;
  return {
    loan_application_id: params.applicationId,
    approval_status_cd: 1,
    sanctioned_amount: Number(
      params.preview?.sanctioned_amount ?? params.draft.sanctionedAmount,
    ),
    interest_rate: Number(
      params.preview?.interest_rate ?? params.draft.interestRate,
    ),
    loan_duration: Number(
      params.preview?.loan_duration ?? params.draft.loanDuration,
    ),
    repay_schedule_cd: Number(
      params.preview?.repay_schedule_cd ?? params.draft.repayScheduleCd,
    ),
    moratorium_days:
      params.preview?.moratorium_days != null
        ? Number(params.preview.moratorium_days)
        : params.draft.moratoriumDays.trim()
          ? Number(params.draft.moratoriumDays)
          : undefined,
    first_due_date: rawDate ? (isoDateToApi(rawDate) ?? rawDate) : undefined,
    remarks: trimmedRemarks || undefined,
  };
}
