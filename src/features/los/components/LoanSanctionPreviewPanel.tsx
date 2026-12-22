"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { formatDateDMY } from "@/lib/date-format";
import type { LoanSanctionPreviewResult, LoanSanctionPreviewScheduleItem } from "../types/los.types";

type Money = (value: number | string | null | undefined) => string;
const PAGE_SIZE = 20;

export function ApprovalFacts({ facts }: { facts: { label: string; value: React.ReactNode }[] }) {
  return <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
    {facts.map(({ label, value }) => <div key={label} className="rounded-lg border border-border bg-surface-muted/50 px-3 py-2.5">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 break-words text-sm font-semibold tabular-nums">{value ?? "—"}</dd>
    </div>)}
  </dl>;
}

function Schedule({ rows, money }: { rows: LoanSanctionPreviewScheduleItem[]; money: Money }) {
  const t = useTranslations("loanModule.screens.approval");
  const [page, setPage] = useState(0);
  const lastPage = Math.ceil(rows.length / PAGE_SIZE);
  const start = page * PAGE_SIZE;
  return <div className="mt-3 overflow-hidden rounded-lg border border-border">
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] text-sm">
        <thead className="bg-surface-muted text-xs text-muted"><tr>
          {["review.installment", "review.dueDate", "kfs.sanctionedPrincipal", "review.interest", "review.totalDue", "review.balance"].map((key, index) =>
            <th key={key} scope="col" className={index < 2 ? "px-3 py-2 text-start" : "px-3 py-2 text-end"}>
              {t(key)}
            </th>)}
        </tr></thead>
        <tbody className="divide-y divide-border">
          {rows.slice(start, start + PAGE_SIZE).map((item) => <tr key={item.installment_no}>
            <td className="px-3 py-2">{item.installment_no}</td>
            <td className="whitespace-nowrap px-3 py-2">{formatDateDMY(item.due_date)}</td>
            <td className="px-3 py-2 text-end tabular-nums">{money(item.principal_due)}</td>
            <td className="px-3 py-2 text-end tabular-nums">{money(item.interest_due)}</td>
            <td className="px-3 py-2 text-end font-semibold tabular-nums">{money(item.total_due)}</td>
            <td className="px-3 py-2 text-end tabular-nums">{money(item.outs_principal)}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-3 py-2 text-xs">
      <span aria-live="polite">{t("review.schedulePage", { start: start + 1, end: Math.min(start + PAGE_SIZE, rows.length), total: rows.length })}</span>
      {lastPage > 1 ? <div className="flex gap-2">
        <Button size="sm" variant="secondary" disabled={page === 0} onClick={() => setPage(page - 1)}>{t("review.previous")}</Button>
        <Button size="sm" variant="secondary" disabled={page + 1 >= lastPage} onClick={() => setPage(page + 1)}>{t("review.next")}</Button>
      </div> : null}
    </div>
  </div>;
}

export function LoanSanctionPreviewPanel({ preview, ready, money, scheduleLabel }: {
  preview: LoanSanctionPreviewResult;
  ready: boolean;
  money: Money;
  scheduleLabel: string;
}) {
  const t = useTranslations("loanModule.screens.approval");
  const tFees = useTranslations("loanFees");
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const rows = preview.schedule_preview ?? [];
  const fees = preview.upfront_deductions ?? [];
  return <section className="space-y-4 rounded-xl border border-border bg-surface p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="font-semibold">{t("sections.kfsSummary")}</h3>
      <Badge tone={ready ? "success" : "warning"}>
        {t(ready ? "review.ready" : "review.blocked")}
      </Badge>
    </div>
    {preview.repricing_changed && preview.app_interest_rate != null ? <Alert tone="info">
      {t("modal.repricingAlert", { appRate: preview.app_interest_rate, sanctionRate: preview.interest_rate })}
    </Alert> : null}
    <ApprovalFacts facts={[
      { label: t("kfs.sanctionedPrincipal"), value: money(preview.sanctioned_amount) },
      { label: t("fields.interestRate"), value: preview.interest_rate == null ? "—" : `${preview.interest_rate}%` },
      { label: t("kfs.tenureSchedule"), value: [preview.loan_duration, scheduleLabel].filter(Boolean).join(" · ") },
      { label: t("fields.moratoriumDays"), value: preview.moratorium_days },
      { label: t("review.anchor"), value: formatDateDMY(preview.schedule_anchor_date) },
      { label: t("kfs.firstDue"), value: formatDateDMY(preview.first_due_date) },
      { label: t("kfs.lastDue"), value: formatDateDMY(preview.last_due_date) },
      { label: t("kfs.installmentAmount"), value: money(preview.installment_amount) },
      { label: t("kfs.totalInterest"), value: money(preview.total_interest) },
      { label: t("kfs.totalRepayment"), value: money(preview.total_repayable) },
      { label: t("review.estimatedNet"), value: money(preview.net_disbursal_amount) },
      { label: t("kfs.apr"), value: preview.apr_percent == null ? t("kfs.aprUnavailable") : `${Number(preview.apr_percent).toFixed(2)}%` },
    ]} />
    {preview.interest_type || preview.intt_type ? <p className="text-xs text-muted">{t("kfs.interestMethod")} · {preview.interest_type || preview.intt_type}</p> : null}
    {preview.eligibility_checks?.length ? <div className="rounded-lg border border-border p-3">
      <h4 className="mb-2 text-sm font-semibold">{t("sections.creditEligibility")}</h4>
      <ul className="divide-y divide-border">
        {preview.eligibility_checks.map((check, index) => <li key={`${check.member_id}-${check.param_id}-${index}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
          <div className="min-w-0">
            <p className="font-medium">{check.parameter_name} {check.member_name ? <span className="text-muted">· {check.member_name}</span> : null}</p>
            <p className="break-words text-xs text-muted">{[check.rule_text, check.actual_value == null ? null : String(check.actual_value), check.is_mandatory ? t("review.mandatory") : null].filter(Boolean).join(" · ")}</p>
          </div>
          <Badge tone={check.passed === true ? "success" : check.passed === false ? "danger" : "warning"}>
            {t(check.passed === true ? "review.passed" : check.passed === false ? "review.failed" : "review.notEvaluated")}
          </Badge>
        </li>)}
      </ul>
    </div> : null}
    <details className="rounded-lg border border-border p-3">
      <summary className="cursor-pointer font-semibold">{t("sections.deductionsByStage")} <span className="ms-2 text-sm text-muted">{money(preview.total_charges)}</span></summary>
      <div className="mt-3 space-y-3">
        <ApprovalFacts facts={[
          { label: t("kfs.applicationCharges"), value: money(preview.application_charges_total) },
          { label: t("kfs.sanctionCharges"), value: money(preview.sanction_charges_total) },
          { label: t("kfs.disbursementCharges"), value: money(preview.disbursement_charges_total) },
          { label: t("review.waived"), value: money(preview.waived_charges_total) },
          { label: t("review.paid"), value: money(preview.already_settled_charges_total) },
          { label: tFees("upfront"), value: money(preview.upfront_payment_total) },
          { label: tFees("deductedAtDisbursement"), value: money(preview.total_deductions) },
          { label: tFees("aprNet"), value: money(preview.apr_net_amount) },
        ]} />
        {fees.length ? <ul className="divide-y divide-border">
          {fees.map((fee, index) => <li key={`${fee.charge_id}-${fee.member_id}-${index}`} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
            <div>
              <p className="font-medium">{fee.charge_name} <span className="text-xs text-muted">{fee.deduct_during || (fee.deduct_during_cd === 1 ? t("kfs.applicationCharges") : fee.deduct_during_cd <= 3 ? t("kfs.sanctionCharges") : t("kfs.disbursementCharges"))}</span></p>
              <p className="text-xs text-muted">{money(fee.charge_amount)} · {t("review.tax")} {money(fee.tax_amount)} · {t("review.waived")} {money(fee.waived_amount)}{fee.member_id ? ` · #${fee.member_id}` : ""}</p>
            </div>
            <strong className="tabular-nums">{money(fee.net_amount)}</strong>
          </li>)}
        </ul> : <p className="text-sm text-muted">{t("kfs.noDeductions")}</p>}
      </div>
    </details>
    {rows.length ? <details className="rounded-lg border border-border p-3" onToggle={(event) => setScheduleOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-semibold">{t("sections.schedulePreview")} <span className="ms-2 text-sm text-muted">({rows.length})</span></summary>
      {scheduleOpen ? <Schedule rows={rows} money={money} /> : null}
    </details> : null}
  </section>;
}
