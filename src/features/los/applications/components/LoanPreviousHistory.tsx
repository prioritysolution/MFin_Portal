"use client";

import { AlertTriangle, CheckCircle2, History, Layers } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { CollapsibleCard } from "@/components/shared/CollapsibleCard";
import type { MemberLoanHistorySummary } from "../utils/loan-calculations";

export function LoanPreviousHistory({
  summary,
  loading,
  error,
}: {
  summary: MemberLoanHistorySummary | null;
  loading: boolean;
  error: string | null;
}) {
  const t = useTranslations("los.applications.workspace.history");
  const format = useFormatter();

  const money = (v: number | null | undefined) =>
    v == null
      ? "—"
      : format.number(v, {
          style: "currency",
          currency: "INR",
          maximumFractionDigits: 2,
        });

  if (loading) {
    return (
      <div className="rounded-xl border border-border bg-surface p-3.5 text-xs text-muted">
        {t("loading")}
      </div>
    );
  }

  if (error) {
    return <Alert tone="warning">{error}</Alert>;
  }

  if (!summary) return null;

  return (
    <div className="space-y-2.5">
      {/* Pending Application Warning */}
      {summary.pendingApplications.length > 0 ? (
        <Alert tone="warning" title={t("pendingWarningTitle")}>
          <div className="space-y-1 text-xs">
            <p>{t("pendingWarningCount", { count: summary.pendingApplications.length })}</p>
            <ul className="list-disc ps-4">
              {summary.pendingApplications.map((app) => (
                <li key={app.applicationId}>
                  {app.applicationNo} · {app.schemeName} · {money(app.amount)} ({app.statusDesc})
                </li>
              ))}
            </ul>
          </div>
        </Alert>
      ) : null}

      {/* Summary Banner: Loan Cycle & Outstanding/Overdue */}
      <div className="rounded-xl border border-border bg-surface p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300">
              <Layers className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <p className="text-xs font-semibold text-foreground">
                {t("cycleTitle")}
              </p>
              <p className="text-[11px] text-muted">
                {summary.isFirstLoan
                  ? t("firstLoanNote")
                  : t("priorLoansCount", { count: summary.historicalQualifyingLoansCount })}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="info">
              {t("cycleValue", { cycle: summary.loanCycle })}
            </Badge>
            {summary.isFirstLoan ? (
              <Badge tone="success">{t("firstLoanBadge")}</Badge>
            ) : null}
            {summary.totalOverdue > 0 ? (
              <Badge tone="danger">
                {t("overdueBadge", { amount: money(summary.totalOverdue) })}
              </Badge>
            ) : null}
          </div>
        </div>

        {!summary.isFirstLoan ? (
          <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-2.5 text-xs sm:grid-cols-4">
            <div>
              <dt className="text-[11px] text-muted">{t("activeLoans")}</dt>
              <dd className="font-semibold tabular-nums text-foreground">
                {summary.activeLoanCount}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted">{t("totalOutstanding")}</dt>
              <dd className="font-semibold tabular-nums text-foreground">
                {money(summary.totalOutstanding)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted">{t("totalOverdue")}</dt>
              <dd
                className={`font-semibold tabular-nums ${
                  summary.totalOverdue > 0
                    ? "text-red-600 dark:text-red-400"
                    : "text-emerald-700 dark:text-emerald-300"
                }`}
              >
                {money(summary.totalOverdue)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted">{t("maxDpd")}</dt>
              <dd
                className={`font-semibold tabular-nums ${
                  summary.maxDpdDays > 0
                    ? "text-amber-700 dark:text-amber-300"
                    : "text-foreground"
                }`}
              >
                {summary.maxDpdDays} {t("daysUnit")}
              </dd>
            </div>
          </dl>
        ) : null}
      </div>

      {/* Expandable Historical Loans Table */}
      {summary.loans.length > 0 ? (
        <CollapsibleCard title={t("historicalLoansTitle", { count: summary.loans.length })}>
          <div className="space-y-2">
            {summary.loans.map((loan) => {
              const isClosed = loan.isClosed;
              const hasOverdue = (loan.overdueAmount ?? 0) > 0 || (loan.overdueDays ?? 0) > 0;
              const tone = hasOverdue ? "danger" : isClosed ? "success" : "warning";

              return (
                <div
                  key={loan.loanAccountId}
                  className="rounded-lg border border-border bg-surface-muted/40 p-3 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-semibold text-foreground">
                      {hasOverdue ? (
                        <AlertTriangle className="h-3.5 w-3.5 text-red-600" aria-hidden="true" />
                      ) : isClosed ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
                      ) : (
                        <History className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                      )}
                      <span className="font-mono">{loan.loanAccountNo}</span>
                      <span className="text-muted">· {loan.schemeName}</span>
                    </div>
                    <Badge tone={tone}>{loan.statusDesc || "—"}</Badge>
                  </div>
                  <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-4">
                    <div>
                      <dt className="text-[11px] text-muted">{t("sanctionedAmt")}</dt>
                      <dd className="font-medium tabular-nums">{money(loan.loanAmount)}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted">{t("disbursedAmt")}</dt>
                      <dd className="font-medium tabular-nums">
                        {money(loan.disbursedAmount)}
                        {loan.loanDate ? ` (${loan.loanDate.slice(0, 10)})` : ""}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted">{t("outstandingAmt")}</dt>
                      <dd className="font-medium tabular-nums">{money(loan.outstanding)}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-muted">{t("overdueAndNextDue")}</dt>
                      <dd
                        className={`font-medium tabular-nums ${
                          hasOverdue ? "text-red-600 dark:text-red-400" : ""
                        }`}
                      >
                        {money(loan.overdueAmount)}
                        {loan.overdueDays > 0 ? ` · ${loan.overdueDays}d DPD` : ""}
                        {loan.nextDueDate && loan.nextDueAmount != null
                          ? ` · Next ${money(loan.nextDueAmount)} (${loan.nextDueDate.slice(0, 10)})`
                          : ""}
                      </dd>
                    </div>
                  </dl>
                </div>
              );
            })}
          </div>
        </CollapsibleCard>
      ) : null}
    </div>
  );
}
