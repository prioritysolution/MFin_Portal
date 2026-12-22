"use client";

import { useEffect, useMemo, useState } from "react";
import type { LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";
import type { LoanSchemeSlab } from "@/features/master/loan-roi-slabs/types/loan-roi-slabs.types";
import { fetchLoanApplicationQuote } from "../../services/los-client";
import type { LoanApplicationQuote, LoanApplicationQuoteInput } from "../../types/los.types";
import { getRepaymentFrequencyMeta, type LoanQuotationResult } from "../utils/loan-calculations";
import { validateLoanQuote } from "../utils/quote-validation";
import { startQuoteRequest } from "../utils/quote-request";
import { currentQuoteState, mapQuoteErrors, type QuoteErrors } from "../utils/quote-errors";
import { schemeRepaymentDuration } from "../utils/scheme-duration";

export function useLoanQuotation(params: {
  applicationId: number | null; principal: number; tenure: number;
  scheme: LoanSchemeSetup | null; slab: LoanSchemeSlab | null; applicationDate: string;
  memberId?: number | null; purposeId?: number | null; scope?: string;
  applicableChargesTotal?: number; upfrontDeductionsTotal?: number;
}) {
  const { principal, tenure, scheme, slab, applicationDate, memberId, purposeId, scope } = params;
  const schedule = slab?.repayScheduleCd ?? scheme?.repayScheduleCd;
  const duration = schemeRepaymentDuration(scheme, slab?.repayScheduleCd);
  const input: LoanApplicationQuoteInput | null = scheme && slab && memberId && duration && applicationDate && principal > 0 && Number.isInteger(tenure) && tenure > 0 && tenure <= 600 && (!slab.maxDuration || tenure <= slab.maxDuration)
    ? { scheme_id: scheme.id, application_date: applicationDate, appl_amount: principal, appl_tenure: tenure, repay_duration_cd: duration, ...(purposeId ? { purpose_id: purposeId } : {}), member_id: memberId } : null;
  const key = input ? JSON.stringify([input, slab?.id, schedule, scope]) : "";
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string; attempt: number; data: LoanApplicationQuote | null; error: string | null; scheduleComplete?: boolean; errors?: QuoteErrors } | null>(null);

  useEffect(() => {
    if (!key) return;
    const [request, slabId, scheduleCode] = JSON.parse(key) as [LoanApplicationQuoteInput, number, number];
    return startQuoteRequest(
      (signal) => fetchLoanApplicationQuote(request, signal),
      (data) => {
        const validation = validateLoanQuote(data, request, slabId, scheduleCode);
        setState({ key, attempt, data: validation.error ? null : data, error: validation.error, scheduleComplete: validation.scheduleComplete });
      },
      (error) => {
        const message = typeof error === "object" && error !== null && "message" in error && typeof error.message === "string" ? error.message : "Quotation unavailable";
        setState({ key, attempt, data: null, error: message, errors: mapQuoteErrors(error) });
      },
    );
  }, [key, attempt]);

  const current = currentQuoteState(state, key, attempt);
  const quote = current?.data ?? null;
  const quotation = useMemo<LoanQuotationResult | null>(() => {
    if (!quote) return null;
    const rows = quote.schedule_preview;
    const expectedCount =
      quote.schedule_expected_count ??
      (quote.schedule_kind === "interest_only_balloon"
        ? quote.tenure
        : quote.repay_schedule_cd === 4
          ? 1
          : quote.tenure);
    return {
      source: "authoritative", principal: quote.principal_amount, roiPercent: quote.interest_rate,
      scheduleState: current?.scheduleComplete ? "complete" : quote.schedule_complete === false || rows.length < expectedCount ? "partial" : "unavailable",
      calculationMethod: "unavailable", calculationMethodLabel: [quote.intt_type, quote.intt_on].filter(Boolean).join(" · "),
      tenure: quote.tenure, installmentCount: expectedCount,
      frequency: { ...getRepaymentFrequencyMeta(quote.repay_schedule_cd, quote.repay_schedule), label: quote.repay_schedule },
      installmentAmount: quote.installment_amount, monthlyEquivalentInstallment: null,
      totalInterestPayable: quote.total_interest, totalRepaymentAmount: quote.total_repayable,
      applicableChargesTotal: quote.total_charges, upfrontDeductionsTotal: quote.disbursement_charges_total,
      estimatedNetDisbursement: quote.net_disbursal_amount, proposedDisbursementDate: "—",
      firstInstallmentDate: current?.scheduleComplete ? quote.first_due_date ?? "—" : "—", estimatedMaturityDate: current?.scheduleComplete ? quote.final_due_date ?? "—" : "—",
      aprPercent: quote.apr_percent,
      serverDetails: quote,
      schedulePreview: rows.map((row) => ({ installmentNo: row.installment_no, dueDate: row.due_date, openingPrincipal: row.opening_principal, principalDue: row.principal_due, interestDue: row.interest_due, installmentAmount: row.total_due, closingPrincipal: row.closing_principal })),
    };
  }, [quote, current?.scheduleComplete]);
  return { quotation, quote, quoteKey: key, previewLoading: Boolean(key && !current), previewError: current?.error ?? null, fieldErrors: current?.errors?.fields ?? {}, generalErrors: current?.errors?.general ?? [], retry: () => setAttempt((v) => v + 1) };
}
