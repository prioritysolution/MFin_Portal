"use client";

import { AlertTriangle, CheckCircle2, Info, Percent } from "lucide-react";
import { useId } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { FormField, SelectField, TextField } from "@/components/ui/Form";
import { Textarea } from "@/components/ui/Textarea";
import { BranchSelector, StaffSelector } from "@/features/lookups";
import type { LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";
import type { LoanPurpose } from "@/features/master/loan-purposes/types/loan-purposes.types";
import type { SlabResolutionResult } from "../utils/loan-calculations";
import { LoanTenureField } from "./LoanTenureField";

export function LoanRequirementSection({
  mode,
  appMode,
  isHead,
  branchName,
  branchId,
  onChangeBranchId,
  foId,
  onChangeFoId,
  applicationDate,
  onOpenProject,
  onChangeApplicationDate,
  schemes,
  schemesLoading,
  selectedScheme,
  schemeId,
  onChangeSchemeId,
  purposeId,
  purposeDisplayLabel,
  purposes = [],
  purposesLoading = false,
  projectRequired,
  onChangePurposeId,
  requestedAmount,
  onChangeRequestedAmount,
  tenure,
  onChangeTenure,
  slabResolution,
  remarks,
  onChangeRemarks,
  errors,
}: {
  mode: "create" | "edit";
  appMode: "individual" | "group";
  isHead: boolean;
  branchName: string;
  branchId: string;
  onChangeBranchId: (v: string) => void;
  foId: string;
  onChangeFoId: (v: string) => void;
  applicationDate: string;
  onOpenProject: () => void;
  onChangeApplicationDate: (v: string) => void;
  schemes: LoanSchemeSetup[];
  schemesLoading: boolean;
  selectedScheme: LoanSchemeSetup | null;
  schemeId: string;
  onChangeSchemeId: (v: string) => void;
  purposeId: string;
  purposeDisplayLabel?: string | null;
  purposes?: LoanPurpose[];
  purposesLoading?: boolean;
  projectRequired?: boolean | null;
  onChangePurposeId: (v: string) => void;
  requestedAmount?: string;
  onChangeRequestedAmount?: (v: string) => void;
  tenure: string;
  onChangeTenure: (v: string) => void;
  slabResolution?: SlabResolutionResult;
  remarks: string;
  onChangeRemarks: (v: string) => void;
  errors: Record<string, string>;
}) {
  const t = useTranslations("los.applications.workspace.requirement");
  const dateId = useId();
  const tRoot = useTranslations("los.applications");
  const tProject = useTranslations("los.applications.workspace.projects");
  const format = useFormatter();

  const money = (v: number) =>
    format.number(v, {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    });

  const activeSchemes = schemes.filter(
    (s) => s.isActive || String(s.id) === schemeId,
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {/* Application Date */}
        <FormField
          label={t("applicationDate")}
          required
          error={errors.applicationDate}
          inputId={dateId}
        >
          <DatePicker
            id={dateId}
            aria-invalid={Boolean(errors.applicationDate)}
            aria-describedby={errors.applicationDate ? `${dateId}-error` : undefined}
            value={applicationDate}
            disabled={mode === "edit"}
            onChange={onChangeApplicationDate}
          />
        </FormField>

        {/* Branch */}
        {isHead && appMode === "individual" && mode === "create" ? (
          <BranchSelector
            label={t("branch")}
            value={branchId}
            onChange={onChangeBranchId}
            required
            error={errors.branchId}
          />
        ) : (
          <TextField
            label={t("branch")}
            value={branchName || (branchId ? `#${branchId}` : tRoot("dash"))}
            disabled
            onChange={() => undefined}
          />
        )}

        {/* Field Officer (Branch-scoped) */}
        <StaffSelector
          label={t("fieldOfficer")}
          value={foId}
          branchId={branchId ? Number(branchId) : undefined}
          isFieldStaff={1}
          placeholder={t("fieldOfficerPlaceholder")}
          error={errors.foId}
          onChange={onChangeFoId}
        />
      </div>

      <Button type="button" size="sm" variant="secondary" onClick={onOpenProject}>{tProject("openAddress")}</Button>

      {/* Scheme Selection */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <SelectField
          label={t("scheme")}
          required
          disabled={mode === "edit" || schemesLoading}
          value={schemeId}
          placeholder={schemesLoading ? t("loadingSchemes") : t("schemePlaceholder")}
          error={errors.schemeId}
          options={activeSchemes.map((s) => ({
            value: String(s.id),
            label: `${s.schemeCode} · ${s.schemeName} (${s.roiPercent}%)`,
          }))}
          onChange={onChangeSchemeId}
        />

        {/* Loan Purpose Master Catalogue */}
        <SelectField
          label={t("purpose")}
          value={purposeId}
          disabled={purposesLoading}
          placeholder={
            purposesLoading ? t("loadingPurposes") : t("purposeSelectPlaceholder")
          }
          hint={projectRequired === true ? tRoot("workspace.releaseUpdate.purposePolicy") : undefined}
          error={errors.purposeId}
          options={[
            ...(purposeId && !purposes.some((p) => String(p.id) === purposeId)
              ? [
                  {
                    value: purposeId,
                    label: purposeDisplayLabel
                      ? `${purposeDisplayLabel} (#${purposeId})`
                      : `#${purposeId}`,
                  },
                ]
              : []),
            ...purposes.map((p) => ({
              value: String(p.id),
              label: p.purposeName,
            })),
          ]}
          onChange={onChangePurposeId}
        />
      </div>

      {/* Scheme Metadata Card */}
      {selectedScheme ? (
        <div className="rounded-xl border border-violet-200/70 bg-violet-50/40 p-3 dark:border-violet-900/60 dark:bg-violet-950/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200">
                <Percent className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-semibold text-foreground">
                  {selectedScheme.schemeName} ({selectedScheme.schemeCode})
                </p>
                <p className="text-[11px] text-muted">
                  {[
                    selectedScheme.productTypeDesc,
                    selectedScheme.repayTypeDesc,
                    selectedScheme.inttTypeDesc,
                    selectedScheme.repayScheduleDesc,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={selectedScheme.isActive ? "success" : "danger"}>
                {selectedScheme.isActive ? t("schemeActive") : t("schemeInactive")}
              </Badge>
              {selectedScheme.isGuarantorReqd ? (
                <Badge tone="warning">{t("guarantorReqd")}</Badge>
              ) : null}
              {selectedScheme.isMortgageReqd ? (
                <Badge tone="warning">{t("mortgageReqd")}</Badge>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Requested Amount (Individual) & Combined Tenure */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        {appMode === "individual" && onChangeRequestedAmount ? (
          <TextField
            label={t("requestedAmount")}
            required
            value={requestedAmount ?? ""}
            restrict="decimal"
            placeholder={t("amountPlaceholder")}
            error={errors.requestedAmount}
            onChange={onChangeRequestedAmount}
          />
        ) : null}

        <LoanTenureField
          value={tenure}
          onChange={onChangeTenure}
          scheme={selectedScheme}
          slab={slabResolution?.slab ?? null}
          error={errors.tenure}
          formatMoney={money}
        />
      </div>

      {/* Live Slab Resolution Banner (Individual mode) */}
      {appMode === "individual" && slabResolution && slabResolution.status !== "idle" ? (
        slabResolution.status === "loading" ? (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-surface-muted/40 px-3 py-2 text-xs text-muted">
            <Info className="h-4 w-4" aria-hidden="true" />
            {t("slabLoading")}
          </div>
        ) : slabResolution.status === "resolved" && slabResolution.slab ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>
                {t("slabMatched", {
                  roi: slabResolution.slab.roi,
                  min: money(slabResolution.slab.minAmount),
                  max: money(slabResolution.slab.maxAmount),
                })}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span>
                {t("slabEffective", {
                  date: slabResolution.slab.effectFrom?.slice(0, 10) || "—",
                })}
              </span>
              {slabResolution.slab.amtPer1000 ? (
                <Badge tone="info">
                  {t("amtPer1000", { val: slabResolution.slab.amtPer1000 })}
                </Badge>
              ) : null}
            </div>
          </div>
        ) : slabResolution.status === "ambiguous" ? (
          <Alert tone="error" title={t("slabAmbiguousTitle")}>
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {t("slabAmbiguousDesc", {
                  count: slabResolution.matchingSlabs.length,
                })}
              </span>
            </div>
          </Alert>
        ) : slabResolution.status === "missing" ? (
          <Alert tone="error" title={t("slabMissingTitle")}>
            {t("slabMissingDesc")}
          </Alert>
        ) : slabResolution.status === "error" ? (
          <Alert tone="error">{slabResolution.reason}</Alert>
        ) : null
      ) : null}

      {/* Application Remarks */}
      <FormField label={t("remarks")}>
        <Textarea
          rows={2}
          value={remarks}
          placeholder={t("remarksPlaceholder")}
          onChange={(e) => onChangeRemarks(e.target.value)}
        />
      </FormField>
    </div>
  );
}
