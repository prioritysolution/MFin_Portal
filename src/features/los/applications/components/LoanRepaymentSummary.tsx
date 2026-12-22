"use client";

import { useState } from "react";
import { Calculator, Calendar, ChevronDown, ChevronUp } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { loanFeeStage } from "../../utils/loan-fees";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { LoanQuotationResult } from "../utils/loan-calculations";
import { apiDateToIso } from "@/lib/date-format";

export function LoanRepaymentSummary({
  quotation,
  loading = false,
  titleOverride,
  error,
  onRetry,
}: {
  quotation: LoanQuotationResult | null;
  loading?: boolean;
  titleOverride?: string;
  error?: string | null;
  onRetry?: () => void;
}) {
  const t = useTranslations("los.applications.workspace.quotation");
  const format = useFormatter();
  const tFees = useTranslations("loanFees");
  const [scheduleExpanded, setScheduleExpanded] = useState(false);

  const money = (v: number | null | undefined) =>
    v == null
      ? "—"
      : format.number(v, {
          style: "currency",
          currency: "INR",
          maximumFractionDigits: 2,
        });

  if (!quotation) {
    const knownErrors = ["termsMismatch", "unknownChargeStage", "feeMismatch", "scheduleMismatch"] as const;
    const translatedError = knownErrors.find((key) => key === error);
    return (
      <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Calculator className="h-4 w-4 text-teal-600" aria-hidden="true" />
          <span>{titleOverride || t("title")}</span>
        </div>
        <p role={error ? "alert" : "status"} aria-live="polite" className="mt-2 text-xs text-muted">{loading ? t("refreshing") : translatedError ? t(translatedError) : error || t("emptyHint")}</p>
        {error && onRetry ? <Button type="button" size="sm" variant="secondary" onClick={onRetry}>{t("retry")}</Button> : null}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calculator className="h-4 w-4 text-teal-600" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-foreground">
            {titleOverride || t("title")}
          </h3>
        </div>
        <Badge tone={quotation.source === "authoritative" ? "success" : "warning"}>
          {loading
            ? t("refreshing")
            : quotation.source === "authoritative"
              ? t("authoritativeBadge")
              : t("indicativeBadge")}
        </Badge>
      </div>

      {/* Highlighted Primary Figures */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-lg bg-blue-50/70 p-2.5 dark:bg-blue-950/35">
          <p className="text-[11px] font-medium text-muted">{t("principal")}</p>
          <p className="mt-0.5 text-sm font-bold tabular-nums text-blue-800 dark:text-blue-200">
            {money(quotation.principal)}
          </p>
        </div>
        <div className="rounded-lg bg-violet-50/70 p-2.5 dark:bg-violet-950/35">
          <p className="text-[11px] font-medium text-muted">{t("roi")}</p>
          <p className="mt-0.5 text-sm font-bold tabular-nums text-violet-800 dark:text-violet-200">
            {format.number(quotation.roiPercent, { maximumFractionDigits: 2 })}% p.a.
          </p>
        </div>
        <div className="rounded-lg bg-emerald-50/70 p-2.5 dark:bg-emerald-950/35">
          <p className="text-[11px] font-medium text-muted">
            {t("installmentLabel", { freq: quotation.frequency.label })}
          </p>
          <p className="mt-0.5 text-sm font-bold tabular-nums text-emerald-800 dark:text-emerald-200">
            {money(quotation.installmentAmount)}
          </p>
        </div>
        <div className="rounded-lg bg-amber-50/70 p-2.5 dark:bg-amber-950/35">
          <p className="text-[11px] font-medium text-muted">{t("totalInterest")}</p>
          <p className="mt-0.5 text-sm font-bold tabular-nums text-amber-800 dark:text-amber-200">
            {money(quotation.totalInterestPayable)}
          </p>
        </div>
      </div>

      {/* Detailed Terms List */}
      <dl className="divide-y divide-border text-xs">
        {quotation.serverDetails ? <>
          {quotation.serverDetails.default_schedule_visit_date ? <div className="flex justify-between gap-3 py-1.5"><dt>{t("defaultVisit")}</dt><dd>{apiDateToIso(quotation.serverDetails.default_schedule_visit_date)?.slice(0, 10).split("-").reverse().join("/") ?? quotation.serverDetails.default_schedule_visit_date}</dd></div> : null}
          <div className="flex justify-between py-1.5"><dt>{t("finalInstallment")}</dt><dd>{money(quotation.serverDetails.final_installment_amount)}</dd></div>
          <div className="flex justify-between py-1.5"><dt>{t("applicationCharges")}</dt><dd>{money(quotation.serverDetails.application_charges_total)}</dd></div>
          <div className="flex justify-between py-1.5"><dt>{t("sanctionCharges")}</dt><dd>{money(quotation.serverDetails.sanction_charges_total)}</dd></div>
          <div className="flex justify-between py-1.5"><dt>{t("disbursementCharges")}</dt><dd>{money(quotation.serverDetails.disbursement_charges_total)}</dd></div>
          {quotation.serverDetails.upfront_payment_total != null ? <div className="flex justify-between gap-3 py-1.5"><dt>{tFees("upfront")}</dt><dd className="font-semibold tabular-nums">{money(quotation.serverDetails.upfront_payment_total)}</dd></div> : null}
          {quotation.serverDetails.apr_net_amount != null ? <div className="flex justify-between gap-3 py-1.5"><dt>{tFees("aprNet")}</dt><dd className="tabular-nums">{money(quotation.serverDetails.apr_net_amount)}</dd></div> : null}
          <div className="flex justify-between py-1.5"><dt>{t("savingsRequirement")}</dt><dd>{money(quotation.serverDetails.savings_balance)} / {money(quotation.serverDetails.required_savings)}</dd></div>
        </> : null}
        <div className="flex items-center justify-between py-1.5">
          <dt className="text-muted">{t("calculationMethod")}</dt>
          <dd className="font-medium text-foreground">{quotation.calculationMethodLabel}</dd>
        </div>
        <div className="flex items-center justify-between py-1.5">
          <dt className="text-muted">{t("tenureAndInstallments")}</dt>
          <dd className="font-medium tabular-nums text-foreground">
            {quotation.installmentCount} {quotation.frequency.label}
          </dd>
        </div>
        <div className="flex items-center justify-between py-1.5">
          <dt className="text-muted">{t("totalRepayment")}</dt>
          <dd className="font-semibold tabular-nums text-foreground">
            {money(quotation.totalRepaymentAmount)}
          </dd>
        </div>
        <div className="flex items-center justify-between py-1.5">
          <dt className="text-muted">{t("applicableCharges")}</dt>
          <dd className="font-medium tabular-nums text-amber-700 dark:text-amber-300">
            {money(quotation.applicableChargesTotal)}
          </dd>
        </div>
        <div className="flex items-center justify-between py-1.5">
          <dt className="text-muted">{t("estimatedNetDisbursement")}</dt>
          <dd className="font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
            {money(quotation.estimatedNetDisbursement)}
          </dd>
        </div>
        {quotation.aprPercent != null ? (
          <div className="flex items-center justify-between py-1.5">
            <dt className="text-muted">{t("apr")}</dt>
            <dd className="font-semibold tabular-nums text-violet-700 dark:text-violet-300">
              {format.number(quotation.aprPercent, { maximumFractionDigits: 2 })}%
            </dd>
          </div>
        ) : null}
      </dl>

      {/* Dates Strip */}
      <div className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-surface-muted/40 p-2.5 text-[11px]">
        <div>
          <span className="inline-flex items-center gap-1 text-muted">
            <Calendar className="h-3 w-3" aria-hidden="true" />
            {t("proposedDisbDate")}
          </span>
          <p className="mt-0.5 font-mono font-semibold text-foreground">
            {quotation.proposedDisbursementDate}
          </p>
        </div>
        <div>
          <span className="text-muted">{t("firstInstDate")}</span>
          <p className="mt-0.5 font-mono font-semibold text-foreground">
            {quotation.firstInstallmentDate}
          </p>
        </div>
        <div>
          <span className="text-muted">{t("maturityDate")}</span>
          <p className="mt-0.5 font-mono font-semibold text-foreground">
            {quotation.estimatedMaturityDate}
          </p>
        </div>
      </div>

      {/* Expandable Repayment Schedule Preview */}
      <p className="text-xs text-muted">{t(quotation.scheduleState === "complete" ? "scheduleComplete" : quotation.scheduleState === "partial" ? "schedulePartial" : "scheduleUnverified")}</p>
      {quotation.serverDetails?.fees.length ? <details className="rounded-lg border border-border p-3 text-xs">
        <summary className="cursor-pointer font-semibold">{t("quotedFees")}</summary>
        <dl className="mt-2 divide-y divide-border">{quotation.serverDetails.fees.map((fee, index) => {
          const stage = loanFeeStage(fee.deduct_during_cd);
          return <div key={`${fee.charge_id}-${index}`} className="flex justify-between gap-2 py-2">
            <dt className="min-w-0 break-words">
              <span className="block font-medium">{fee.charge_name}</span>
              <span className="text-muted">{stage ? tFees(`stage.${stage}`) : fee.deduct_during} · {tFees("tax")} {money(fee.tax_amount)}
                {fee.waived_amount ? ` · ${tFees("waived")} ${money(fee.waived_amount)}` : ""}</span>
            </dt>
            <dd className="shrink-0 font-semibold tabular-nums">{money(fee.total_charge)}</dd>
          </div>;
        })}</dl>
      </details> : null}
      {quotation.serverDetails?.schedule_kind ? <p className="text-xs text-muted">{[quotation.serverDetails.repay_type, quotation.serverDetails.schedule_kind.replace(/_/g, " "), quotation.serverDetails.schedule_frequency_basis?.replace(/_/g, " "), quotation.serverDetails.holiday_shift_policy?.replace(/_/g, " ")].filter(Boolean).join(" · ")}</p> : null}
      {quotation.serverDetails?.fee_reconciliation_basis ? <p className="text-[11px] text-muted">{quotation.serverDetails.fee_reconciliation_basis}</p> : null}
      {quotation.schedulePreview.length > 0 ? (
        <div className="border-t border-border pt-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={scheduleExpanded ? ChevronUp : ChevronDown}
            onClick={() => setScheduleExpanded((s) => !s)}
            aria-expanded={scheduleExpanded}
          >
            {scheduleExpanded
              ? t("hideSchedule")
              : t("showSchedule", { count: quotation.schedulePreview.length })}
          </Button>

          {scheduleExpanded ? (
            <div className="mt-2 max-h-60 overflow-auto rounded-lg border border-border">
              <table className="w-full text-end text-[11px]">
                <thead className="sticky top-0 bg-surface-muted text-muted">
                  <tr>
                    <th className="p-2 text-start">#</th>
                    <th className="p-2 text-start">{t("scheduleCols.dueDate")}</th>
                    <th className="p-2">{t("scheduleCols.principal")}</th>
                    <th className="p-2">{t("scheduleCols.interest")}</th>
                    <th className="p-2">{t("scheduleCols.total")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {quotation.schedulePreview.map((row) => (
                    <tr key={row.installmentNo} className="hover:bg-surface-muted/40">
                      <td className="p-1.5 text-start font-mono">{row.installmentNo}</td>
                      <td className="p-1.5 text-start font-mono">{row.dueDate}</td>
                      <td className="p-1.5">{money(row.principalDue)}</td>
                      <td className="p-1.5 text-amber-700 dark:text-amber-300">
                        {money(row.interestDue)}
                      </td>
                      <td className="p-1.5 font-semibold">{money(row.installmentAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
