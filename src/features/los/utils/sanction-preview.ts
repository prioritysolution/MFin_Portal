import { apiDateToIso, isoDateToApi } from "@/lib/date-format";
import type { LoanFeePaymentInput } from "../schemas/loan-fee-payment.schema";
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
  if (params.preview.sanction_ready !== true || params.cibilBlocked === true || params.preview.can_approve === false ||
      params.preview.can_approve === 0 || (params.preview.sanction_blockers?.length ?? 0) > 0 ||
      (params.preview.sanction_blocker_details?.length ?? 0) > 0 ||
      (params.preview.upfront_payment_total != null &&
        Math.round(params.preview.upfront_payment_total * 100) > Math.round((params.preview.sanction_charges_total ?? 0) * 100)) ||
      params.preview.eligibility_checks?.some((check) => check.is_mandatory && check.passed !== true)) {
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
  const anchor = apiDateToIso(p.schedule_anchor_date);
  if (!anchor || !isoDateToApi(anchor) ||
      p.sanctioned_amount <= 0 || !money(p.installment_amount) || !money(p.interest_rate) || p.interest_rate > 100 ||
      !Number.isInteger(p.loan_duration) || p.loan_duration < 1 || p.loan_duration > 3650 ||
      ![1, 2, 3, 4].includes(p.repay_schedule_cd) ||
      !Number.isInteger(p.moratorium_days) || p.moratorium_days < 0 || p.moratorium_days > 3650 ||
      ![p.sanctioned_amount, p.total_interest, p.total_repayable, p.total_deductions, p.net_disbursal_amount, p.already_settled_charges_total ?? 0].every(money) ||
      !Array.isArray(p.upfront_deductions) || !Array.isArray(p.schedule_preview)) return false;
  const sums = [0, 0, 0];
  for (const row of p.upfront_deductions) {
    const stage = row.deduct_during_cd === 1 ? 0 : row.deduct_during_cd === 2 || row.deduct_during_cd === 3 ? 1 : row.deduct_during_cd === 4 || row.deduct_during_cd === 5 ? 2 : -1;
    if (stage < 0 || ![row.charge_amount, row.tax_amount, row.waived_amount, row.net_amount].every(money) || cents(row.charge_amount) + cents(row.tax_amount) - cents(row.waived_amount) !== cents(row.net_amount)) return false;
    sums[stage] += cents(row.net_amount);
  }
  const listed = sums.reduce((sum, value) => sum + value, 0);
  const settled = cents(p.already_settled_charges_total ?? 0);
  const outstanding = cents(p.total_deductions);
  const stageFees = p.upfront_payment_total != null || p.apr_net_amount != null || p.total_charges != null;
  const upfront = cents(p.application_charges_total ?? 0) + cents(p.sanction_charges_total ?? 0);
  const upfrontReported = p.upfront_payment_total == null ? upfront : cents(p.upfront_payment_total);
  const totalCharges = p.total_charges == null ? listed : cents(p.total_charges);
  if (stages.some((value, index) => value != null && (!money(value) || cents(value) > sums[index] || sums[index] - cents(value) > settled)) ||
      (stageFees
        ? outstanding !== cents(p.disbursement_charges_total ?? sums[2] / 100) ||
          (p.upfront_payment_total != null && (!money(p.upfront_payment_total) ||
            upfrontReported < cents(p.sanction_charges_total ?? 0) || upfrontReported > upfront || upfront - upfrontReported > settled)) ||
          (p.total_charges != null && (!money(p.total_charges) || (totalCharges !== listed && totalCharges !== listed + settled))) ||
          (p.apr_net_amount != null && (!money(p.apr_net_amount) || ![totalCharges, totalCharges + settled].some((feeTotal) => cents(p.apr_net_amount!) === Math.max(0, cents(p.sanctioned_amount) - feeTotal))))
        : listed !== outstanding && listed !== outstanding + settled) ||
      Math.max(0, cents(p.sanctioned_amount) - outstanding) !== cents(p.net_disbursal_amount)) return false;
  const rows = p.schedule_preview;
  const expected = p.schedule_expected_count;
  if (expected == null || !Number.isInteger(expected) || expected < 1 || p.schedule_complete !== true || p.schedule_installment_count !== expected || rows.length !== expected) return false;
  let principal = 0;
  let interest = 0;
  let total = 0;
  let previousDate = anchor;
  for (const [i, row] of rows.entries()) {
    const due = apiDateToIso(row.due_date);
    if (!due || !isoDateToApi(due) || due < previousDate ||
        row.installment_no !== i + 1 || ![row.principal_due, row.interest_due, row.total_due, row.outs_principal].every(money) ||
        cents(row.principal_due) + cents(row.interest_due) !== cents(row.total_due)) return false;
    previousDate = due;
    principal += cents(row.principal_due);
    interest += cents(row.interest_due);
    total += cents(row.total_due);
  }
  return principal === cents(p.sanctioned_amount) && interest === cents(p.total_interest) &&
    total === cents(p.total_repayable) && cents(rows[rows.length - 1].outs_principal) === 0 &&
    apiDateToIso(rows[0].due_date) === apiDateToIso(p.first_due_date) && previousDate === apiDateToIso(p.last_due_date);
}

export function sanctionReviewSnapshot(preview: LoanSanctionPreviewResult): string {
  // Compare the effective terms, fees, eligibility and payment rows.
  return JSON.stringify({
    terms: [
      preview.sanctioned_amount, preview.interest_rate, preview.loan_duration, preview.repay_schedule_cd,
      preview.intt_type_cd, preview.repay_type_cd, preview.moratorium_days, preview.schedule_anchor_date,
      preview.first_due_date, preview.last_due_date, preview.installment_amount, preview.total_interest,
      preview.total_repayable, preview.apr_percent, preview.schedule_kind, preview.holiday_shift_policy,
      preview.schedule_frequency_basis,
    ],
    deductions: [
      preview.application_charges_total, preview.sanction_charges_total, preview.disbursement_charges_total,
      preview.waived_charges_total, preview.already_settled_charges_total, preview.total_deductions,
      preview.net_disbursal_amount, preview.upfront_payment_total, preview.total_charges, preview.apr_net_amount,
    ],
    fees: preview.upfront_deductions?.map((fee) => JSON.stringify([
      fee.charge_id, fee.slab_id, fee.source, fee.member_id, fee.deduct_during_cd, fee.charge_amount,
      fee.tax_amount, fee.waived_amount, fee.net_amount,
    ])).sort(),
    checks: preview.eligibility_checks?.map((check) => JSON.stringify([
      check.member_id, check.param_id, check.parameter_name, check.rule_text, check.actual_value,
      check.passed, check.is_mandatory,
    ])).sort(),
    schedule: preview.schedule_preview?.map((row) => [
      row.installment_no, row.due_date, row.principal_due, row.interest_due, row.total_due, row.outs_principal,
    ]),
  });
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
  preview: LoanSanctionPreviewResult | null;
  remarks: string;
  sanctionPayment?: LoanFeePaymentInput;
}): LoanApprovalAddInput {
  const trimmedRemarks = params.remarks.trim();
  if (params.decisionCd !== 1) {
    return {
      loan_application_id: params.applicationId,
      approval_status_cd: params.decisionCd,
      remarks: trimmedRemarks || undefined,
    };
  }

  const preview = params.preview;
  if (!preview?.schedule_anchor_date || Number(preview.application_id) !== params.applicationId) {
    throw new Error("A reviewed sanction preview with a schedule anchor is required");
  }
  const requiresSanctionPayment = (preview.sanction_charges_total ?? 0) > 0;
  if (requiresSanctionPayment &&
      (!params.sanctionPayment || Number(params.sanctionPayment.expected_amount) !== preview.sanction_charges_total)) {
    throw new Error("Confirm the quoted sanction fee payment");
  }
  const rawDate = preview.schedule_anchor_date;
  return {
    loan_application_id: params.applicationId,
    approval_status_cd: 1,
    sanctioned_amount: preview.sanctioned_amount,
    interest_rate: preview.interest_rate,
    loan_duration: preview.loan_duration,
    repay_schedule_cd: preview.repay_schedule_cd,
    moratorium_days: preview.moratorium_days,
    first_due_date: isoDateToApi(rawDate) ?? rawDate,
    ...((preview.sanction_charges_total ?? 0) > 0 && params.sanctionPayment ? { sanction_charge_payment: params.sanctionPayment } : {}),
    remarks: trimmedRemarks || undefined,
  };
}
