"use client";

import { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, Home, Wallet } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Form";
import type { HouseholdDraft } from "../schemas/loan-application.schema";
import { validateHouseholdComposition } from "../schemas/loan-application.schema";
import { computeHouseholdSummary } from "../utils/loan-calculations";

export function LoanHouseholdAssessment({
  draft,
  onChange,
  proposedMonthlyInstallment,
  internalMonthlyObligation = 0,
  persistMode,
  foirWarningThreshold = 50,
}: {
  draft: HouseholdDraft;
  onChange: (updater: (prev: HouseholdDraft) => HouseholdDraft) => void;
  proposedMonthlyInstallment: number | null;
  internalMonthlyObligation?: number;
  /** Individual backend DTO lacks household inputs; Group bulk persists totals. */
  persistMode: "individual" | "group_member";
  foirWarningThreshold?: number;
}) {
  const t = useTranslations("los.applications.workspace.household");
  const format = useFormatter();
  const [expanded, setExpanded] = useState(false);

  const money = (v: number | null | undefined) =>
    v == null
      ? "—"
      : format.number(v, {
          style: "currency",
          currency: "INR",
          maximumFractionDigits: 2,
        });

  const summary = computeHouseholdSummary(
    draft,
    proposedMonthlyInstallment,
    internalMonthlyObligation,
  );
  const compErrors = validateHouseholdComposition(draft);
  const negativeRemaining =
    summary.remainingDisposableIncome != null &&
    summary.remainingDisposableIncome < 0;
  const highFoir =
    summary.foirPercent != null && summary.foirPercent > foirWarningThreshold;

  const updateField = (key: keyof HouseholdDraft, val: string) =>
    onChange((prev) => ({ ...prev, [key]: val }));

  return (
    <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Home className="h-4 w-4 text-teal-600" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-foreground">{t("title")}</h3>
            <p className="text-[11px] text-muted">{t("subtitle")}</p>
          </div>
        </div>
        {summary.foirPercent != null ? (
          <Badge tone={highFoir ? "danger" : "success"}>
            {t("foirBadge", { pct: summary.foirPercent.toFixed(1) })}
          </Badge>
        ) : (
          <Badge tone="neutral">{t("incompleteBadge")}</Badge>
        )}
      </div>

      {/* Compact Default Summary */}
      <dl className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-lg bg-surface-muted/60 p-2.5">
          <dt className="text-[11px] text-muted">{t("monthlyIncome")}</dt>
          <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
            {money(summary.monthlyIncome)}
          </dd>
        </div>
        <div className="rounded-lg bg-surface-muted/60 p-2.5">
          <dt className="text-[11px] text-muted">{t("monthlyExpense")}</dt>
          <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
            {money(summary.monthlyExpenditure)}
          </dd>
        </div>
        <div className="rounded-lg bg-surface-muted/60 p-2.5">
          <dt className="text-[11px] text-muted">{t("existingObligations")}</dt>
          <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
            {money(summary.totalExistingObligation)}
          </dd>
        </div>
        <div
          className={`rounded-lg p-2.5 ${
            negativeRemaining
              ? "bg-red-50 dark:bg-red-950/35"
              : "bg-emerald-50/70 dark:bg-emerald-950/35"
          }`}
        >
          <dt className="text-[11px] text-muted">{t("remainingDisposable")}</dt>
          <dd
            className={`mt-0.5 font-bold tabular-nums ${
              negativeRemaining
                ? "text-red-700 dark:text-red-300"
                : "text-emerald-800 dark:text-emerald-200"
            }`}
          >
            {money(summary.remainingDisposableIncome)}
          </dd>
        </div>
      </dl>

      {negativeRemaining ? (
        <Alert tone="error" title={t("negativeWarningTitle")}>
          <div className="flex items-start gap-2 text-xs">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{t("negativeWarningBody")}</span>
          </div>
        </Alert>
      ) : null}

      {/* Expand / Collapse Detailed Assessment */}
      <div className="border-t border-border pt-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          icon={expanded ? ChevronUp : ChevronDown}
          onClick={() => setExpanded((e) => !e)}
          aria-expanded={expanded}
        >
          {expanded ? t("collapseDetailed") : t("expandDetailed")}
        </Button>
      </div>

      {expanded ? (
        <div className="space-y-4 border-t border-border pt-3 text-xs">
          {persistMode === "individual" ? (
            <Alert tone="info">{t("individualBackendNotice")}</Alert>
          ) : (
            <Alert tone="info">{t("groupTotalsPersistNotice")}</Alert>
          )}

          {/* Household Composition */}
          <div className="space-y-2">
            <p className="font-semibold text-foreground">{t("compositionHeading")}</p>
            <div className="grid grid-cols-3 gap-2">
              <TextField
                label={t("totalFamily")}
                value={draft.totalFamilyMembers}
                restrict="digits"
                error={
                  compErrors.totalFamilyMembers
                    ? t(`errors.${compErrors.totalFamilyMembers}`)
                    : undefined
                }
                onChange={(v) => updateField("totalFamilyMembers", v)}
              />
              <TextField
                label={t("earningMembers")}
                value={draft.earningMembers}
                restrict="digits"
                error={
                  compErrors.earningMembers
                    ? t(`errors.${compErrors.earningMembers}`)
                    : undefined
                }
                onChange={(v) => updateField("earningMembers", v)}
              />
              <TextField
                label={t("dependentMembers")}
                value={draft.dependentMembers}
                restrict="digits"
                error={
                  compErrors.dependentMembers
                    ? t(`errors.${compErrors.dependentMembers}`)
                    : undefined
                }
                onChange={(v) => updateField("dependentMembers", v)}
              />
            </div>
          </div>

          {/* Monthly Household Income (6 non-overlapping categories) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="font-semibold text-foreground">{t("incomeHeading")}</p>
              <span className="font-mono text-[11px] text-muted">
                {t("annualLabel")}: {money(summary.annualIncome)}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <TextField
                label={t("income.applicant")}
                value={draft.applicantIncome}
                restrict="decimal"
                onChange={(v) => updateField("applicantIncome", v)}
              />
              <TextField
                label={t("income.spouse")}
                value={draft.spouseIncome}
                restrict="decimal"
                onChange={(v) => updateField("spouseIncome", v)}
              />
              <TextField
                label={t("income.otherFamily")}
                value={draft.otherFamilyIncome}
                restrict="decimal"
                onChange={(v) => updateField("otherFamilyIncome", v)}
              />
              <TextField
                label={t("income.agricultural")}
                value={draft.agriculturalIncome}
                restrict="decimal"
                onChange={(v) => updateField("agriculturalIncome", v)}
              />
              <TextField
                label={t("income.business")}
                value={draft.businessIncome}
                restrict="decimal"
                onChange={(v) => updateField("businessIncome", v)}
              />
              <TextField
                label={t("income.other")}
                value={draft.otherIncome}
                restrict="decimal"
                onChange={(v) => updateField("otherIncome", v)}
              />
            </div>
          </div>

          {/* Monthly Household Expenditure (7 non-loan categories) */}
          <div className="space-y-2">
            <p className="font-semibold text-foreground">{t("expenseHeading")}</p>
            <p className="text-[11px] text-muted">{t("excludeLoansHint")}</p>
            <div className="grid grid-cols-2 gap-2">
              <TextField
                label={t("expense.food")}
                value={draft.foodExpense}
                restrict="decimal"
                onChange={(v) => updateField("foodExpense", v)}
              />
              <TextField
                label={t("expense.rent")}
                value={draft.rentExpense}
                restrict="decimal"
                onChange={(v) => updateField("rentExpense", v)}
              />
              <TextField
                label={t("expense.education")}
                value={draft.educationExpense}
                restrict="decimal"
                onChange={(v) => updateField("educationExpense", v)}
              />
              <TextField
                label={t("expense.medical")}
                value={draft.medicalExpense}
                restrict="decimal"
                onChange={(v) => updateField("medicalExpense", v)}
              />
              <TextField
                label={t("expense.utility")}
                value={draft.utilityExpense}
                restrict="decimal"
                onChange={(v) => updateField("utilityExpense", v)}
              />
              <TextField
                label={t("expense.transport")}
                value={draft.transportExpense}
                restrict="decimal"
                onChange={(v) => updateField("transportExpense", v)}
              />
              <TextField
                label={t("expense.other")}
                value={draft.otherExpense}
                restrict="decimal"
                onChange={(v) => updateField("otherExpense", v)}
              />
            </div>
          </div>

          {/* Existing Credit Obligations */}
          <div className="space-y-2 rounded-lg border border-border bg-surface-muted/40 p-3">
            <div className="flex items-center gap-1.5 font-semibold text-foreground">
              <Wallet className="h-3.5 w-3.5 text-teal-600" aria-hidden="true" />
              <span>{t("obligationsHeading")}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <span className="text-[11px] text-muted">{t("internalObligation")}</span>
                <p className="font-mono font-semibold text-foreground">
                  {money(internalMonthlyObligation)}
                </p>
              </div>
              <div>
                <span className="text-[11px] text-muted">{t("proposedMonthlyInst")}</span>
                <p className="font-mono font-semibold text-teal-700 dark:text-teal-300">
                  {money(summary.proposedMonthlyInstallment)}
                </p>
              </div>
            </div>
            <TextField
              label={t("externalObligation")}
              value={draft.externalMonthlyObligation}
              restrict="decimal"
              onChange={(v) => updateField("externalMonthlyObligation", v)}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
