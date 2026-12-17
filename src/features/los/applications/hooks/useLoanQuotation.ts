"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useDebouncedValue } from "@/hooks";
import type { LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";
import type { LoanSchemeSlab } from "@/features/master/loan-roi-slabs/types/loan-roi-slabs.types";
import { fetchSanctionPreview } from "../../services/los-client";
import type { LoanSanctionPreviewResult } from "../../types/los.types";
import {
  calculateLoanQuotation,
  computeMonthlyEquivalent,
  getRepaymentFrequencyMeta,
  paiseToRupees,
  parseRupeesToPaise,
  type LoanQuotationResult,
} from "../utils/loan-calculations";

/**
 * Computes an indicative quotation on client inputs using verified scheme & slab rules,
 * and for saved applications (`applicationId > 0`) queries authoritative `/api/los/sanction-preview`
 * with abort/staleness protection without ever calling it with a fabricated ID.
 */
export function useLoanQuotation(params: {
  applicationId: number | null;
  principal: number;
  tenure: number;
  scheme: LoanSchemeSetup | null;
  slab: LoanSchemeSlab | null;
  applicationDate: string;
  applicableChargesTotal?: number;
  upfrontDeductionsTotal?: number;
}) {
  const {
    applicationId,
    principal,
    tenure,
    scheme,
    slab,
    applicationDate,
    applicableChargesTotal = 0,
    upfrontDeductionsTotal = 0,
  } = params;

  const debouncedPrincipal = useDebouncedValue(principal, 300);
  const debouncedTenure = useDebouncedValue(tenure, 250);

  const [previewState, setPreviewState] = useState<{
    key: string;
    data: LoanSanctionPreviewResult | null;
    error: string | null;
  } | null>(null);
  const seqRef = useRef(0);

  const effectiveRoi = slab?.roi ?? null;
  const previewKey =
    applicationId &&
    applicationId > 0 &&
    scheme &&
    slab &&
    effectiveRoi != null &&
    debouncedPrincipal > 0 &&
    debouncedTenure > 0
      ? `${applicationId}:${debouncedPrincipal}:${effectiveRoi}:${debouncedTenure}:${slab.repayScheduleCd ?? scheme.repayScheduleCd ?? ""}`
      : "";

  const indicative = useMemo<LoanQuotationResult | null>(() => {
    if (!scheme || !slab || effectiveRoi == null) return null;
    if (principal <= 0 || tenure <= 0) return null;
    return calculateLoanQuotation({
      principal,
      roiPercent: effectiveRoi,
      tenure,
      scheme,
      slab,
      applicationDate,
      applicableChargesTotal,
      upfrontDeductionsTotal,
    });
  }, [
    scheme,
    slab,
    effectiveRoi,
    principal,
    tenure,
    applicationDate,
    applicableChargesTotal,
    upfrontDeductionsTotal,
  ]);

  // Only invoke backend sanction preview when a persisted application ID exists
  useEffect(() => {
    if (!previewKey || !applicationId || !scheme || !slab || effectiveRoi == null) {
      return;
    }

    const controller = new AbortController();
    const requestId = ++seqRef.current;

    fetchSanctionPreview(
      {
        application_id: applicationId,
        sanctioned_amount: debouncedPrincipal,
        interest_rate: effectiveRoi,
        loan_duration: debouncedTenure,
        repay_schedule_cd: slab.repayScheduleCd ?? scheme.repayScheduleCd,
      },
      false,
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted || seqRef.current !== requestId) return;
        setPreviewState({ key: previewKey, data: res, error: null });
      })
      .catch((err: unknown) => {
        if (
          controller.signal.aborted ||
          seqRef.current !== requestId ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setPreviewState({
          key: previewKey,
          data: null,
          error:
            err instanceof Error
              ? err.message
              : "Authoritative sanction preview unavailable",
        });
      });

    return () => controller.abort();
  }, [
    previewKey,
    applicationId,
    debouncedPrincipal,
    debouncedTenure,
    scheme,
    slab,
    effectiveRoi,
  ]);

  const previewLoading = Boolean(previewKey && previewState?.key !== previewKey);
  const authoritativePreview =
    previewKey && previewState?.key === previewKey ? previewState.data : null;
  const previewError =
    previewKey && previewState?.key === previewKey ? previewState.error : null;

  const quotation = useMemo<LoanQuotationResult | null>(() => {
    if (!indicative) return null;
    if (!authoritativePreview || !applicationId) return indicative;

    // Guard against stale backend quote if debounced inputs differ from live inputs
    if (
      Math.abs(authoritativePreview.sanctioned_amount - principal) > 0.01 ||
      authoritativePreview.loan_duration !== tenure ||
      (effectiveRoi != null &&
        Math.abs(authoritativePreview.interest_rate - effectiveRoi) > 0.001)
    ) {
      return indicative;
    }

    const freq = getRepaymentFrequencyMeta(
      authoritativePreview.repay_schedule_cd,
      authoritativePreview.repay_schedule,
    );

    const scheduleRows = (authoritativePreview.schedule_preview ?? []).map(
      (row) => ({
        installmentNo: row.installment_no,
        dueDate: row.due_date,
        openingPrincipal: 0,
        principalDue: row.principal_due,
        interestDue: row.interest_due,
        installmentAmount: row.total_due,
        closingPrincipal: 0,
      }),
    );

    const principalPaise = parseRupeesToPaise(
      authoritativePreview.sanctioned_amount,
    );
    const upfrontPaise = parseRupeesToPaise(
      authoritativePreview.total_deductions ?? upfrontDeductionsTotal,
    );

    return {
      source: "authoritative",
      principal: authoritativePreview.sanctioned_amount,
      roiPercent: authoritativePreview.interest_rate,
      calculationMethod: indicative.calculationMethod,
      calculationMethodLabel:
        authoritativePreview.intt_type || indicative.calculationMethodLabel,
      tenure: authoritativePreview.loan_duration,
      installmentCount: authoritativePreview.loan_duration,
      frequency: freq,
      installmentAmount: authoritativePreview.installment_amount,
      monthlyEquivalentInstallment: computeMonthlyEquivalent(
        authoritativePreview.installment_amount,
        freq,
      ),
      totalInterestPayable: authoritativePreview.total_interest,
      totalRepaymentAmount: authoritativePreview.total_repayable,
      applicableChargesTotal: Math.max(
        applicableChargesTotal,
        authoritativePreview.total_deductions ?? 0,
      ),
      upfrontDeductionsTotal:
        authoritativePreview.total_deductions ?? upfrontDeductionsTotal,
      estimatedNetDisbursement:
        authoritativePreview.net_disbursal_amount ??
        paiseToRupees(
          principalPaise > upfrontPaise ? principalPaise - upfrontPaise : BigInt(0),
        ),
      proposedDisbursementDate: indicative.proposedDisbursementDate,
      firstInstallmentDate:
        authoritativePreview.first_due_date || indicative.firstInstallmentDate,
      estimatedMaturityDate:
        authoritativePreview.last_due_date || indicative.estimatedMaturityDate,
      aprPercent: authoritativePreview.apr_percent ?? null,
      schedulePreview:
        scheduleRows.length > 0 ? scheduleRows : indicative.schedulePreview,
    };
  }, [
    indicative,
    authoritativePreview,
    applicationId,
    principal,
    tenure,
    effectiveRoi,
    applicableChargesTotal,
    upfrontDeductionsTotal,
  ]);

  return {
    quotation,
    previewLoading,
    previewError,
  };
}
