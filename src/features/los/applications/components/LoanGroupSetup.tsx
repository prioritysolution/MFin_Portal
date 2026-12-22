"use client";

import { CheckCircle2, Info, Lock } from "lucide-react";
import { useId } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { DatePicker } from "@/components/ui/DatePicker";
import { FormField, SelectField, TextField } from "@/components/ui/Form";
import { Textarea } from "@/components/ui/Textarea";
import { BranchSelector, GroupSearch, StaffSelector } from "@/features/lookups";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import type { LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";
import type { LoanSchemeSlab } from "@/features/master/loan-roi-slabs/types/loan-roi-slabs.types";
import type { LoanPurpose } from "@/features/master/loan-purposes/types/loan-purposes.types";
import { LoanTenureField } from "./LoanTenureField";
import { apiDateToIso, formatDateDMY } from "@/lib/date-format";

function indiaToday(): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  return ["year", "month", "day"].map((part) => parts.find((item) => item.type === part)?.value).join("-");
}

export function LoanGroupSetup({
  mode,
  memberTermsMode,
  isHead,
  branchName,
  branchId,
  centerName,
  applicationDate,
  defaultVisitDates = [],
  hasVisitQuote = false,
  onChangeApplicationDate,
  onChangeBranchId,
  selectedGroup,
  onSelectGroup,
  onClearGroup,
  schemes,
  schemesLoading,
  selectedScheme,
  schemeId,
  onChangeSchemeId,
  purposeId,
  purposes,
  purposesLoading,
  onChangePurposeId,
  foId,
  onChangeFoId,
  tenure,
  onChangeTenure,
  defaultSlab,
  remarks,
  onChangeRemarks,
  headerComplete,
  errors,
  formatMoney,
}: {
  mode: "create" | "edit";
  memberTermsMode: boolean;
  isHead: boolean;
  branchName: string;
  branchId: string;
  centerName: string;
  applicationDate: string;
  defaultVisitDates?: string[];
  hasVisitQuote?: boolean;
  onChangeApplicationDate: (v: string) => void;
  onChangeBranchId: (v: string) => void;
  selectedGroup: Group | null;
  onSelectGroup: (group: Group) => void;
  onClearGroup: () => void;
  schemes: LoanSchemeSetup[];
  schemesLoading: boolean;
  selectedScheme: LoanSchemeSetup | null;
  schemeId: string;
  onChangeSchemeId: (v: string) => void;
  purposeId: string;
  purposes: LoanPurpose[];
  purposesLoading: boolean;
  onChangePurposeId: (v: string) => void;
  foId: string;
  onChangeFoId: (v: string) => void;
  tenure: string;
  onChangeTenure: (v: string) => void;
  defaultSlab: LoanSchemeSlab | null;
  remarks: string;
  onChangeRemarks: (v: string) => void;
  headerComplete: boolean;
  errors: Record<string, string>;
  formatMoney: (n: number) => string;
}) {
  const t = useTranslations("los.applications.workspace.groupSetup");
  const dateId = useId();
  const tReq = useTranslations("los.applications.workspace.requirement");
  const tDrawer = useTranslations("los.applications.drawer");

  const activeSchemes = schemes.filter(
    (s) => s.isActive || String(s.id) === schemeId,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{t("title")}</h3>
          <p className="text-xs text-muted">{t("subtitle")}</p>
        </div>
        <Badge tone={headerComplete ? "success" : "warning"}>
          {headerComplete ? (
            <span className="inline-flex items-center gap-1">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t("readyBadge")}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              {t("lockedBadge")}
            </span>
          )}
        </Badge>
      </div>

      {/* Step 1-2: Application Date, Branch & Centre */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div id="loan-group-date" tabIndex={-1}><FormField
          label={tReq("applicationDate")}
          required
          error={errors.applicationDate}
          inputId={dateId}
        >
          <DatePicker
            id={dateId}
            max={indiaToday()}
            aria-invalid={Boolean(errors.applicationDate)}
            aria-describedby={errors.applicationDate ? `${dateId}-error` : undefined}
            value={applicationDate}
            disabled={mode === "edit"}
            onChange={onChangeApplicationDate}
          />
        </FormField></div>

        {isHead && mode === "create" ? (
          <BranchSelector
            label={tReq("branch")}
            value={branchId}
            required
            error={errors.branchId}
            onChange={onChangeBranchId}
          />
        ) : (
          <TextField
            label={tReq("branch")}
            value={branchName || (branchId ? `#${branchId}` : "—")}
            disabled
            onChange={() => undefined}
          />
        )}

        <TextField
          label={t("centerLabel")}
          value={selectedGroup?.centerName || centerName || t("centerAuto")}
          disabled
          onChange={() => undefined}
        />
      </div>

      <div className="rounded-lg border border-border bg-surface-muted/40 px-3 py-2.5" aria-live="polite">
        <p className="text-xs font-medium text-muted">{t("defaultVisitLabel")}</p>
        <p className="mt-1 text-sm font-semibold text-foreground">
          {defaultVisitDates.length === 1 ? formatDateDMY(apiDateToIso(defaultVisitDates[0])) : defaultVisitDates.length > 1 ? t("defaultVisitDifferent") : hasVisitQuote ? t("defaultVisitUnavailable") : t("defaultVisitPending")}
        </p>
      </div>

      {/* Step 3: Group Selection */}
      <GroupSearch
        label={t("groupLabel")}
        required
        disabled={mode === "edit"}
        value={selectedGroup}
        filters={branchId ? { branchId: Number(branchId) } : undefined}
        error={errors.groupId}
        hint={t("groupHint")}
        onSelect={onSelectGroup}
        onClear={onClearGroup}
      />

      {selectedGroup ? (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface-muted/40 px-3 py-2 text-xs">
          <span className="font-semibold text-foreground">{selectedGroup.groupName}</span>
          <Badge tone="neutral">{selectedGroup.groupCode}</Badge>
          {selectedGroup.groupTypeDesc ? (
            <Badge tone="info">{selectedGroup.groupTypeDesc}</Badge>
          ) : null}
          <span className="text-muted">
            {t("groupMeta", {
              branch: selectedGroup.branchName || branchName || "—",
              center: selectedGroup.centerName || "—",
            })}
          </span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <StaffSelector
          label={tReq("fieldOfficer")}
          value={foId}
          branchId={selectedGroup?.branchId ?? (branchId ? Number(branchId) : undefined)}
          isFieldStaff={1}
          allLabel={tReq("fieldOfficerPlaceholder")}
          placeholder={tReq("fieldOfficerPlaceholder")}
          error={errors.foId}
          onChange={onChangeFoId}
        />
        <FormField label={tReq("remarks")}>
          <Textarea
            rows={2}
            maxLength={500}
            value={remarks}
            placeholder={tReq("remarksPlaceholder")}
            onChange={(e) => onChangeRemarks(e.target.value)}
          />
        </FormField>
      </div>

      <details open={!memberTermsMode || Boolean(errors.schemeId || errors.purposeId || errors.tenure)} className="border-t border-border pt-3">
      {memberTermsMode ? <summary className="cursor-pointer text-sm font-semibold">{tDrawer("defaults")}</summary> : <summary className="cursor-pointer text-sm font-semibold">{tReq("scheme")}</summary>}
      <div className="mt-3 grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div id="loan-group-scheme" tabIndex={-1}>
          <SelectField
            label={tReq("scheme")}
            required={!memberTermsMode}
            clearable={memberTermsMode}
            disabled={mode === "edit" || schemesLoading}
            value={schemeId}
            placeholder={schemesLoading ? tReq("loadingSchemes") : tReq("schemePlaceholder")}
            error={errors.schemeId}
            options={activeSchemes.map((s) => ({
              value: String(s.id),
              label: `${s.schemeCode} · ${s.schemeName} (${s.roiPercent}%)`,
            }))}
            onChange={onChangeSchemeId}
          />
        </div>
        <div id="loan-group-purpose" tabIndex={-1}>
          <SelectField
            label={tReq("purpose")}
            value={purposeId}
            clearable={memberTermsMode}
            disabled={purposesLoading}
            placeholder={purposesLoading ? tReq("loadingPurposes") : tReq("purposeSelectPlaceholder")}
            hint={tReq("purposeCatalogueHint")}
            error={errors.purposeId}
            options={purposes.map((purpose) => ({ value: String(purpose.id), label: purpose.purposeName }))}
            onChange={onChangePurposeId}
          />
        </div>
        <div id="loan-group-tenure" tabIndex={-1}>
          <LoanTenureField
            value={tenure}
            onChange={onChangeTenure}
            scheme={selectedScheme}
            slab={memberTermsMode ? null : defaultSlab}
            required={!memberTermsMode}
            error={errors.tenure}
            formatMoney={formatMoney}
          />
        </div>
      </div>
      </details>

      {!memberTermsMode ? <Alert tone="info">
        <div className="flex items-start gap-2 text-xs">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t(memberTermsMode ? "memberContractNote" : "headerContractNote")} {memberTermsMode ? t("addressLocationHint") : null}</span>
        </div>
      </Alert> : null}
    </div>
  );
}
