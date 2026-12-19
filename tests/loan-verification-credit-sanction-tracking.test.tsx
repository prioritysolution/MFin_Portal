import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { ReactNode } from "react";
import { afterEach, describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import {
  areAllChecklistItemsVerified,
  buildInspectionFormData,
  checklistFromInspection,
  emptyInspectionChecklist,
  extractInspectionFieldErrors,
  INSPECTION_PHOTO_MAX_BYTES,
  validateFieldVerificationDraft,
  validateInspectionPhotoFile,
  type FieldVerificationDraft,
} from "../src/features/los/utils/field-verification";
import {
  classifyEligibilityCheckOutcome,
  computeTotalObligations,
  isBureauAvailable,
  isScoreAvailable,
  summarizeEligibilityChecks,
} from "../src/features/los/utils/credit-assessment";
import {
  buildApprovalSubmitPayload,
  buildSanctionTermsKey,
  canSubmitLoanApprovalDecision,
  formatScheduleMethodDistinction,
  groupDeductionsByStage,
  type SanctionTermsDraft,
} from "../src/features/los/utils/sanction-preview";
import {
  classifyTimelineEventStatus,
  LoanLifecycleTimeline,
} from "../src/features/los/components/LoanLifecycleTimeline";
import { LosFieldVerificationView } from "../src/features/los/components/LosFieldVerificationView";
import { LosCreditAssessmentView } from "../src/features/los/components/LosCreditAssessmentView";
import { LosTrackingView } from "../src/features/los/components/LosTrackingView";
import { LosApprovalView } from "../src/features/los/components/LosApprovalView";
import {
  fetchLoanApplicationTimeline,
  fetchLoanEligibility,
  fetchSanctionPreview,
  getLoanInspectionPhotoUrl,
  saveLoanInspection,
  submitLoanApproval,
} from "../src/features/los/services/los-client";
import type {
  LoanApplicationTimelineEvent,
  LoanEligibilityResult,
  LoanSanctionPreviewResult,
} from "../src/features/los/types/los.types";

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function makeBaseDraft(overrides: Partial<FieldVerificationDraft> = {}): FieldVerificationDraft {
  return {
    inspectionId: null,
    loanApplicationId: "101",
    customerId: 10,
    inspectionDate: "2026-10-15",
    scheduleVisitDate: "2026-10-14",
    foId: "2",
    inspectionResultCd: "1",
    recommendedAmount: "35000",
    inspectionNotes: "Borrower and shop verified",
    latitude: "22.572600",
    longitude: "88.363900",
    checklist: {
      applicant_verified: true,
      residence_verified: true,
      income_verified: true,
      business_verified: true,
      doc_photo_verified: true,
    },
    photoFile: new File(["fake-jpg"], "visit.jpg", { type: "image/jpeg" }),
    hasExistingPhoto: false,
    existingPhotoCleared: false,
    ...overrides,
  };
}

describe("field verification validation, multipart mapping, photo and GPS", () => {
  it("never initializes verification checklist flags as true and validates all 5 checks for Positive", () => {
    const empty = emptyInspectionChecklist();
    assert.equal(areAllChecklistItemsVerified(empty), false);
    assert.equal(Object.values(empty).every((v) => v === false), true);

    const incomplete = validateFieldVerificationDraft(
      makeBaseDraft({ checklist: { ...empty, applicant_verified: true } }),
      { appliedAmount: 40000, gpsRequired: true },
    );
    assert.equal(incomplete.checklist, "checklistIncomplete");

    const fromExistingNull = checklistFromInspection({ inspection_id: null });
    assert.equal(areAllChecklistItemsVerified(fromExistingNull), false);
  });

  it("enforces FieldGPS requirement, photo requirement, 5 MB limit and supported MIME types", () => {
    const missingGps = validateFieldVerificationDraft(
      makeBaseDraft({ latitude: "", longitude: "" }),
      { appliedAmount: 40000, gpsRequired: true },
    );
    assert.equal(missingGps.gps, "gpsRequired");

    const badGpsRange = validateFieldVerificationDraft(
      makeBaseDraft({ latitude: "120", longitude: "88.36" }),
      { appliedAmount: 40000, gpsRequired: true },
    );
    assert.equal(badGpsRange.gps, "gpsRange");

    const missingPhoto = validateFieldVerificationDraft(
      makeBaseDraft({ photoFile: null, hasExistingPhoto: false }),
      { appliedAmount: 40000, gpsRequired: false },
    );
    assert.equal(missingPhoto.photo, "photoRequired");

    // Existing photo edit without re-uploading passes until cleared
    const keepExistingPhoto = validateFieldVerificationDraft(
      makeBaseDraft({ inspectionId: 7, photoFile: null, hasExistingPhoto: true, existingPhotoCleared: false }),
      { appliedAmount: 40000, gpsRequired: false },
    );
    assert.deepEqual(keepExistingPhoto, {});

    const clearedExistingPhoto = validateFieldVerificationDraft(
      makeBaseDraft({ inspectionId: 7, photoFile: null, hasExistingPhoto: true, existingPhotoCleared: true }),
      { appliedAmount: 40000, gpsRequired: false },
    );
    assert.equal(clearedExistingPhoto.photo, "photoRequired");

    assert.deepEqual(validateInspectionPhotoFile({ name: "v.pdf", type: "application/pdf", size: 1024 }), {
      valid: false,
      reason: "invalid_type",
    });
    assert.deepEqual(
      validateInspectionPhotoFile({ name: "v.webp", type: "image/webp", size: INSPECTION_PHOTO_MAX_BYTES + 1 }),
      { valid: false, reason: "too_large" },
    );
    assert.deepEqual(validateInspectionPhotoFile({ name: "v.png", type: "image/png", size: 1024 }), {
      valid: true,
    });
  });

  it("allows Negative and Re-Inspection without photo/5 checks when fields are valid and maps batch member ID cleanly", () => {
    const negErrors = validateFieldVerificationDraft(
      makeBaseDraft({
        inspectionResultCd: "2",
        checklist: emptyInspectionChecklist(),
        photoFile: null,
        latitude: "",
        longitude: "",
      }),
      { appliedAmount: 40000, gpsRequired: true },
    );
    assert.deepEqual(negErrors, {});

    const reinspectErrors = validateFieldVerificationDraft(
      makeBaseDraft({
        loanApplicationId: "202", // Individual batch member app ID
        inspectionResultCd: "3",
        checklist: emptyInspectionChecklist(),
        photoFile: null,
      }),
      { appliedAmount: 40000, gpsRequired: true },
    );
    assert.deepEqual(reinspectErrors, {});
  });

  it("submits multipart FormData with DD/MM/YYYY dates and no photo_path/all_verified, and uses protected photo endpoint", async () => {
    const draft = makeBaseDraft({ loanApplicationId: "202", customerId: 11 });
    const fd = buildInspectionFormData(draft);
    assert.equal(fd.get("loan_application_id"), "202");
    assert.equal(fd.get("customer_id"), "11");
    assert.equal(fd.get("inspection_date"), "15/10/2026");
    assert.equal(fd.get("schedule_visit_date"), "14/10/2026");
    assert.equal(fd.get("applicant_verified"), "1");
    assert.equal(fd.has("photo_path"), false);
    assert.equal(fd.has("all_verified"), false);
    assert.ok(fd.get("photo") instanceof File);

    let capturedBody: BodyInit | null | undefined;
    let capturedUrl = "";
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      capturedUrl = String(input);
      capturedBody = init?.body;
      return jsonResponse({
        success: true,
        data: {
          inspection_id: 9,
          loan_application_id: 202,
          customer_id: 11,
          inspection_result_cd: 1,
          all_verified: true,
        },
      }, 201);
    }) as typeof fetch;

    const saved = await saveLoanInspection(fd, "add");
    assert.equal(capturedUrl, "/api/los/inspections");
    assert.ok(capturedBody instanceof FormData);
    assert.equal(capturedBody.get("action"), "add");
    assert.equal(saved.inspection_id, 9);
    assert.equal(getLoanInspectionPhotoUrl(9), "/api/los/inspections/photo?inspection_id=9");

    const serverFieldErrors = extractInspectionFieldErrors({
      fieldErrors: { recommended_amount: ["Recommended exceeds applied amount"] },
    });
    assert.equal(serverFieldErrors.recommended_amount, "Recommended exceeds applied amount");
  });
});

describe("credit assessment eligibility rules, FOIR, missing score/bureau and BFF service", () => {
  it("distinguishes passed, failed, not_evaluated (null) and surfaces unavailable score/bureau without fabrication", async () => {
    const elig: LoanEligibilityResult = {
      application_id: 202,
      cust_type_cd: 2,
      all_mandatory_passed: false,
      not_evaluated_count: 1,
      income_basis: "Member registration",
      monthly_income: null,
      internal_monthly_debt: 500,
      external_monthly_debt: 0,
      existing_obligation: 500,
      proposed_monthly_installment: 1200,
      interest_rate: 12,
      foir_percent: null,
      max_eligible_amount: null,
      savings_linked_required: true,
      savings_balance: 500,
      required_savings: 1000,
      savings_link_passed: false,
      chk_cibil_enabled: true,
      bureau_verification_status: "unavailable",
      internal_score: null,
      score_status: "unavailable",
      failure_reasons: ["Mandatory rule Income missing", "Minimum savings required"],
      checks: [
        { member_id: 11, member_name: "Mina", param_id: 1, parameter_name: "Age", rule: "Age >= 18", actual_value: "32", passed: true, is_mandatory: true },
        { member_id: 11, member_name: "Mina", param_id: 2, parameter_name: "Income", rule: "Income > 0", actual_value: "", passed: null, is_mandatory: true },
        { member_id: 11, member_name: "Mina", param_id: 3, parameter_name: "Savings", rule: "SB >= 1000", actual_value: "500", passed: false, is_mandatory: true },
      ],
    };

    assert.equal(classifyEligibilityCheckOutcome(elig.checks[0]!), "passed");
    assert.equal(classifyEligibilityCheckOutcome(elig.checks[1]!), "not_evaluated");
    assert.equal(classifyEligibilityCheckOutcome(elig.checks[2]!), "failed");

    const summary = summarizeEligibilityChecks(elig.checks);
    assert.deepEqual(summary, {
      total: 3,
      passed: 1,
      failed: 1,
      notEvaluated: 1,
      mandatoryFailedOrMissing: 2,
    });
    assert.equal(computeTotalObligations(elig), 1700);
    assert.equal(isScoreAvailable(elig), false);
    assert.equal(isBureauAvailable(elig), false);

    let requestedUrl = "";
    globalThis.fetch = (async (input: string | URL | Request) => {
      requestedUrl = String(input);
      return jsonResponse({ success: true, data: elig });
    }) as typeof fetch;

    const fetched = await fetchLoanEligibility(202);
    assert.equal(requestedUrl, "/api/los/applications/202/eligibility");
    assert.equal(fetched.max_eligible_amount, null);
    assert.equal(fetched.bureau_verification_status, "unavailable");
  });
});

describe("sanction preview gating, repricing, balloon vs monthly, null APR, and approval actions", () => {
  const baseDraft: SanctionTermsDraft = {
    applicationId: 13,
    sanctionedAmount: "38000",
    interestRate: "18",
    loanDuration: "12",
    repayScheduleCd: "4",
    moratoriumDays: "0",
    firstDueDate: "2026-11-28",
  };

  const basePreview: LoanSanctionPreviewResult = {
    application_id: 13,
    sanctioned_amount: 38000,
    interest_rate: 16,
    app_interest_rate: 18,
    repricing_changed: true,
    intt_type_cd: 1,
    intt_type: "Reducing",
    interest_type: "Reducing",
    repay_type_cd: 1,
    repay_type: "Balloon",
    loan_duration: 12,
    repay_schedule_cd: 4,
    repay_schedule: "Balloon",
    moratorium_days: 0,
    installment_amount: 38000,
    total_interest: 3000,
    total_repayable: 41000,
    first_due_date: "28/11/2026",
    last_due_date: "28/11/2026",
    total_deductions: 500,
    application_charges_total: 100,
    sanction_charges_total: 200,
    disbursement_charges_total: 200,
    schedule_installment_count: 1,
    schedule_expected_count: 1,
    schedule_complete: true,
    net_disbursal_amount: 37500,
    apr_percent: null,
    sanction_ready: true,
    sanction_blockers: [],
    upfront_deductions: [
      { charge_id: 1, charge_name: "Processing", deduct_during_cd: 1, deduct_during: "App", source: "application", charge_amount: 100, amount: 100, tax_amount: 0, waived_amount: 0, net_amount: 100 },
      { charge_id: 2, charge_name: "Stamp", deduct_during_cd: 2, deduct_during: "Sanction", source: "slab", charge_amount: 200, amount: 200, tax_amount: 0, waived_amount: 0, net_amount: 200 },
      { charge_id: 3, charge_name: "Disb", deduct_during_cd: 4, deduct_during: "Disbursement", source: "slab", charge_amount: 200, amount: 200, tax_amount: 0, waived_amount: 0, net_amount: 200 },
    ],
    schedule_preview: [{ installment_no: 1, due_date: "28/11/2026", principal_due: 38000, interest_due: 3000, total_due: 41000, outs_principal: 0 }],
  };

  it("blocks approval when sanction_ready is missing/false, preview is stale, or submitting", () => {
    const key = buildSanctionTermsKey(baseDraft);
    const changedKey = buildSanctionTermsKey({ ...baseDraft, sanctionedAmount: "35000" });
    assert.equal(canSubmitLoanApprovalDecision({ decisionCd: 1, remarks: "", preview: basePreview, previewedTermsKey: key, currentTermsKey: key, loadingPreview: false, submitting: false, cibilBlocked: true }).allowed, false);
    assert.equal(canSubmitLoanApprovalDecision({ decisionCd: 1, remarks: "", preview: { ...basePreview, sanction_blockers: ["CIBIL"] }, previewedTermsKey: key, currentTermsKey: key, loadingPreview: false, submitting: false }).allowed, false);
    for (const invalid of [{ ...basePreview, sanction_charges_total: 201 }, { ...basePreview, schedule_preview: [] }, { ...basePreview, total_interest: 3001 }]) {
      assert.equal(canSubmitLoanApprovalDecision({ decisionCd: 1, remarks: "", preview: invalid, previewedTermsKey: key, currentTermsKey: key, loadingPreview: false, submitting: false }).allowed, false);
    }
    assert.notEqual(key, changedKey);

    assert.equal(
      canSubmitLoanApprovalDecision({
        decisionCd: 1,
        remarks: "",
        preview: { ...basePreview, sanction_ready: undefined },
        previewedTermsKey: key,
        currentTermsKey: key,
        loadingPreview: false,
        submitting: false,
      }).reason,
      "not_ready",
    );

    assert.equal(
      canSubmitLoanApprovalDecision({
        decisionCd: 1,
        remarks: "",
        preview: { ...basePreview, sanction_ready: false },
        previewedTermsKey: key,
        currentTermsKey: key,
        loadingPreview: false,
        submitting: false,
      }).reason,
      "not_ready",
    );

    assert.equal(
      canSubmitLoanApprovalDecision({
        decisionCd: 1,
        remarks: "",
        preview: basePreview,
        previewedTermsKey: key,
        currentTermsKey: changedKey,
        loadingPreview: false,
        submitting: false,
      }).reason,
      "preview_stale",
    );

    assert.equal(
      canSubmitLoanApprovalDecision({
        decisionCd: 1,
        remarks: "",
        preview: basePreview,
        previewedTermsKey: key,
        currentTermsKey: key,
        loadingPreview: false,
        submitting: true,
      }).reason,
      "submitting",
    );

    assert.deepEqual(
      canSubmitLoanApprovalDecision({
        decisionCd: 1,
        remarks: "",
        preview: basePreview,
        previewedTermsKey: key,
        currentTermsKey: key,
        loadingPreview: false,
        submitting: false,
      }),
      { allowed: true, reason: null },
    );
  });

  it("preserves Monthly vs Balloon distinction, stage deductions, rejection/revision remarks, and BFF date conversion", async () => {
    assert.equal(formatScheduleMethodDistinction(3, "Monthly").code, 3);
    assert.equal(formatScheduleMethodDistinction(4, "Balloon").code, 4);
    assert.equal(formatScheduleMethodDistinction(4, "Balloon").durationGroupNote, true);

    const grouped = groupDeductionsByStage(basePreview.upfront_deductions);
    assert.equal(grouped.applicationTotal, 100);
    assert.equal(grouped.sanctionTotal, 200);
    assert.equal(grouped.disbursementTotal, 200);

    // Rejection without passing preview fails only on empty remarks
    assert.equal(
      canSubmitLoanApprovalDecision({
        decisionCd: 2,
        remarks: "   ",
        preview: null,
        previewedTermsKey: "",
        currentTermsKey: "anything",
        loadingPreview: false,
        submitting: false,
      }).reason,
      "remarks_required",
    );
    assert.equal(
      canSubmitLoanApprovalDecision({
        decisionCd: 3,
        remarks: "Need revised income proof",
        preview: null,
        previewedTermsKey: "",
        currentTermsKey: "anything",
        loadingPreview: false,
        submitting: false,
      }).allowed,
      true,
    );

    const rejectPayload = buildApprovalSubmitPayload({
      applicationId: 13,
      decisionCd: 2,
      draft: baseDraft,
      preview: null,
      remarks: "Rejected by committee",
    });
    assert.deepEqual(rejectPayload, {
      loan_application_id: 13,
      approval_status_cd: 2,
      remarks: "Rejected by committee",
    });

    const urls: string[] = [];
    let postedApproval: Record<string, unknown> | undefined;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = String(input);
      urls.push(url);
      if (url.startsWith("/api/los/sanction-preview")) {
        return jsonResponse({ success: true, data: basePreview });
      }
      if (url === "/api/los/approvals") {
        postedApproval = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return jsonResponse({
          success: true,
          data: {
            loan_approval_id: 5,
            loan_application_id: 13,
            approval_status_cd: 1,
            approval_status: "Approved",
            sanctioned_amount: 38000,
            interest_rate: 16,
            loan_duration: 12,
          },
        }, 201);
      }
      throw new Error(`Unexpected fetch: ${url}`);
    }) as typeof fetch;

    const fetchedPreview = await fetchSanctionPreview({
      application_id: 13,
      first_due_date: "2026-11-28",
    });
    assert.ok(urls[0]?.includes("first_due_date=28%2F11%2F2026"));
    assert.equal(fetchedPreview.apr_percent, null);
    assert.equal(fetchedPreview.repricing_changed, true);

    const approved = await submitLoanApproval(
      buildApprovalSubmitPayload({
        applicationId: 13,
        decisionCd: 1,
        draft: baseDraft,
        preview: fetchedPreview,
        remarks: "Approved",
      }),
    );
    assert.equal(approved.loan_approval_id, 5);
    assert.equal(postedApproval?.first_due_date, "28/11/2026");
  });
});

describe("tracking timeline classification and connected multi-locale component renders", () => {
  it("classifies recorded timeline events accurately and renders unrecorded assessment/recommendation notes", async () => {
    const events: LoanApplicationTimelineEvent[] = [
      { seq: 1, stage: "submitted", date: "28/10/2026 10:00:00", by: "admin (FO: Anita)", result: null, amount: 40000, ref_no: "LA-1", remarks: null },
      { seq: 2, stage: "field_verification", date: "28/10/2026 11:00:00", by: "Anita", result: "Re-Inspection", amount: 38000, ref_no: null, remarks: "Revisit shop" },
      { seq: 3, stage: "revision", date: "29/10/2026 12:00:00", by: "Manager", result: "Revision", amount: null, ref_no: null, remarks: "Update documents" },
      { seq: 4, stage: "disbursement_pending", date: "30/10/2026 12:00:00", by: "Cashier", result: "Pending", amount: 38000, ref_no: "DB-1", remarks: null },
    ];

    assert.equal(classifyTimelineEventStatus(events[0]!), "completed");
    assert.equal(classifyTimelineEventStatus(events[1]!), "returned");
    assert.equal(classifyTimelineEventStatus(events[2]!), "returned");
    assert.equal(classifyTimelineEventStatus(events[3]!), "in_progress");

    let timelineUrl = "";
    globalThis.fetch = (async (input: string | URL | Request) => {
      timelineUrl = String(input);
      return jsonResponse({ success: true, data: events });
    }) as typeof fetch;

    const loaded = await fetchLoanApplicationTimeline(202);
    assert.equal(timelineUrl, "/api/los/applications/202/timeline");
    assert.equal(loaded.length, 4);

    for (const locale of ["en", "bn", "hi", "or"] as const) {
      const messages = JSON.parse(readFileSync(`messages/${locale}.json`, "utf8")) as Record<string, unknown>;
      const wrap = (node: ReactNode) =>
        renderToStaticMarkup(
          <NextIntlClientProvider locale={locale} timeZone="UTC" messages={messages}>
            {node}
          </NextIntlClientProvider>,
        );

      const timelineHtml = wrap(
        <LoanLifecycleTimeline events={events} loading={false} kycDocs={[]} />,
      );
      assert.match(timelineHtml, /Re-Inspection/);
      assert.match(timelineHtml, /Update documents/);

      const fvHtml = wrap(<LosFieldVerificationView isHead={true} />);
      assert.match(fvHtml, /<table|DataTable|<div/);

      const creditHtml = wrap(<LosCreditAssessmentView />);
      assert.ok(creditHtml.length > 0);

      const trackingHtml = wrap(<LosTrackingView isHead={true} />);
      assert.ok(trackingHtml.length > 0);

      const approvalHtml = wrap(<LosApprovalView isHead={true} />);
      assert.ok(approvalHtml.length > 0);
    }
  });
});
