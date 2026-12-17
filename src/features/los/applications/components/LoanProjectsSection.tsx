"use client";

import { useEffect, useState } from "react";
import { Briefcase, Save } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { FormField, TextField } from "@/components/ui/Form";
import { Textarea } from "@/components/ui/Textarea";
import type { LoanApplicationProject } from "../../types/los.types";

export type ProjectFormDraft = {
  projectId: number | null;
  projectName: string;
  projectCategory: string;
  businessActivity: string;
  projectAddress: string;
  totalProjectCost: string;
  applicantContribution: string;
  otherFunding: string;
  proposedLoanAmount: string;
  expectedMonthlyNetIncome: string;
  existingMonthlyIncome: string;
};

export const emptyProjectDraft = (proposedLoan = ""): ProjectFormDraft => ({
  projectId: null,
  projectName: "",
  projectCategory: "",
  businessActivity: "",
  projectAddress: "",
  totalProjectCost: "",
  applicantContribution: "",
  otherFunding: "",
  proposedLoanAmount: proposedLoan,
  expectedMonthlyNetIncome: "",
  existingMonthlyIncome: "",
});

export function LoanProjectsSection({
  applicationId,
  persistedProject,
  draft,
  onChangeDraft,
  onSavePersistedProject,
  savingChild,
}: {
  applicationId: number | null;
  persistedProject: LoanApplicationProject | null;
  draft: ProjectFormDraft;
  onChangeDraft: (updater: (prev: ProjectFormDraft) => ProjectFormDraft) => void;
  onSavePersistedProject: (draft: ProjectFormDraft) => Promise<void>;
  savingChild: boolean;
}) {
  const t = useTranslations("los.applications.workspace.projects");
  const format = useFormatter();
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  // Sync persisted project into draft when loaded
  useEffect(() => {
    if (!persistedProject) return;
    onChangeDraft((prev) => {
      if (prev.projectId === persistedProject.project_id) return prev;
      return {
        projectId: persistedProject.project_id,
        projectName: persistedProject.project_name || "",
        projectCategory: persistedProject.project_category || "",
        businessActivity: persistedProject.business_activity || "",
        projectAddress: persistedProject.project_address || "",
        totalProjectCost:
          persistedProject.total_project_cost != null
            ? String(persistedProject.total_project_cost)
            : "",
        applicantContribution:
          persistedProject.applicant_contribution != null
            ? String(persistedProject.applicant_contribution)
            : "",
        otherFunding:
          persistedProject.other_funding != null
            ? String(persistedProject.other_funding)
            : "",
        proposedLoanAmount:
          persistedProject.proposed_loan_amount != null
            ? String(persistedProject.proposed_loan_amount)
            : prev.proposedLoanAmount,
        expectedMonthlyNetIncome:
          persistedProject.expected_monthly_net_income != null
            ? String(persistedProject.expected_monthly_net_income)
            : "",
        existingMonthlyIncome:
          persistedProject.existing_monthly_income != null
            ? String(persistedProject.existing_monthly_income)
            : "",
      };
    });
  }, [persistedProject, onChangeDraft]);

  const money = (v: number) =>
    format.number(v, {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    });

  const costNum = Number(draft.totalProjectCost) || 0;
  const contribNum = Number(draft.applicantContribution) || 0;
  const requiredFinancing = Math.max(0, costNum - contribNum);

  const handleSaveNow = async () => {
    setError(null);
    setSavedNotice(false);
    if (!draft.projectName.trim()) {
      setError(t("errors.projectNameRequired"));
      return;
    }
    try {
      await onSavePersistedProject(draft);
      setSavedNotice(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.saveFailed"));
    }
  };

  return (
    <div className="space-y-4 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Briefcase className="h-4 w-4 text-teal-600" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-foreground">{t("title")}</h3>
            <p className="text-xs text-muted">{t("subtitle")}</p>
          </div>
        </div>
        {persistedProject ? (
          <Badge tone="success">{t("savedBadge")}</Badge>
        ) : draft.projectName.trim() ? (
          <Badge tone="neutral">{t("queuedBadge")}</Badge>
        ) : (
          <Badge tone="neutral">{t("optionalBadge")}</Badge>
        )}
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {savedNotice ? <Alert tone="success">{t("savedNotice")}</Alert> : null}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <TextField
          label={t("projectName")}
          required
          value={draft.projectName}
          placeholder={t("projectNamePlaceholder")}
          onChange={(v) =>
            onChangeDraft((prev) => ({ ...prev, projectName: v }))
          }
        />
        <TextField
          label={t("category")}
          value={draft.projectCategory}
          placeholder={t("categoryPlaceholder")}
          onChange={(v) =>
            onChangeDraft((prev) => ({ ...prev, projectCategory: v }))
          }
        />
        <TextField
          label={t("activity")}
          value={draft.businessActivity}
          placeholder={t("activityPlaceholder")}
          onChange={(v) =>
            onChangeDraft((prev) => ({ ...prev, businessActivity: v }))
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <TextField
          label={t("totalCost")}
          value={draft.totalProjectCost}
          restrict="decimal"
          onChange={(v) =>
            onChangeDraft((prev) => ({ ...prev, totalProjectCost: v }))
          }
        />
        <TextField
          label={t("applicantContribution")}
          value={draft.applicantContribution}
          restrict="decimal"
          onChange={(v) =>
            onChangeDraft((prev) => ({ ...prev, applicantContribution: v }))
          }
        />
        <TextField
          label={t("proposedLoan")}
          value={draft.proposedLoanAmount}
          restrict="decimal"
          onChange={(v) =>
            onChangeDraft((prev) => ({ ...prev, proposedLoanAmount: v }))
          }
        />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <TextField
          label={t("expectedMonthlyNetIncome")}
          value={draft.expectedMonthlyNetIncome}
          restrict="decimal"
          onChange={(v) =>
            onChangeDraft((prev) => ({ ...prev, expectedMonthlyNetIncome: v }))
          }
        />
        <TextField
          label={t("existingMonthlyIncome")}
          value={draft.existingMonthlyIncome}
          restrict="decimal"
          onChange={(v) =>
            onChangeDraft((prev) => ({ ...prev, existingMonthlyIncome: v }))
          }
        />
        <div className="rounded-lg border border-border bg-surface-muted/40 p-2.5 text-xs">
          <span className="text-[11px] text-muted">{t("requiredFinancing")}</span>
          <p className="mt-1 font-bold tabular-nums text-foreground">
            {money(requiredFinancing)}
          </p>
        </div>
      </div>

      <FormField label={t("address")}>
        <Textarea
          rows={2}
          value={draft.projectAddress}
          placeholder={t("addressPlaceholder")}
          onChange={(e) =>
            onChangeDraft((prev) => ({
              ...prev,
              projectAddress: e.target.value,
            }))
          }
        />
      </FormField>

      <Alert tone="info">{t("backendFeasibilityNote")}</Alert>

      {applicationId ? (
        <div>
          <Button
            type="button"
            size="sm"
            icon={Save}
            disabled={!draft.projectName.trim() || savingChild}
            loading={savingChild}
            onClick={handleSaveNow}
          >
            {persistedProject ? t("updateProject") : t("saveProject")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
