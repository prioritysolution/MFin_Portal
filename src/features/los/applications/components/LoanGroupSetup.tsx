"use client";

import { CheckCircle2, Info, Lock } from "lucide-react";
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
import { LoanTenureField } from "./LoanTenureField";

export function LoanGroupSetup({
  mode,
  isHead,
  branchName,
  branchId,
  centerName,
  applicationDate,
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
  isHead: boolean;
  branchName: string;
  branchId: string;
  centerName: string;
  applicationDate: string;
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
  const tReq = useTranslations("los.applications.workspace.requirement");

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
        <FormField
          label={tReq("applicationDate")}
          required
          error={errors.applicationDate}
        >
          <DatePicker
            value={applicationDate}
            disabled={mode === "edit"}
            onChange={onChangeApplicationDate}
          />
        </FormField>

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

      {/* Step 4 & 5: Loan Scheme & Assigned Field Officer */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <SelectField
          label={tReq("scheme")}
          required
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

        <StaffSelector
          label={tReq("fieldOfficer")}
          required
          value={foId}
          branchId={
            selectedGroup?.branchId ??
            (branchId ? Number(branchId) : undefined)
          }
          isFieldStaff={1}
          placeholder={tReq("fieldOfficerPlaceholder")}
          error={errors.foId}
          onChange={onChangeFoId}
        />
      </div>

      {/* Group Header Tenure & Remarks */}
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <LoanTenureField
          value={tenure}
          onChange={onChangeTenure}
          scheme={selectedScheme}
          slab={defaultSlab}
          error={errors.tenure}
          formatMoney={formatMoney}
        />

        <FormField label={tReq("remarks")}>
          <Textarea
            rows={2}
            value={remarks}
            placeholder={tReq("remarksPlaceholder")}
            onChange={(e) => onChangeRemarks(e.target.value)}
          />
        </FormField>
      </div>

      <Alert tone="info">
        <div className="flex items-start gap-2 text-xs">
          <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{t("headerContractNote")}</span>
        </div>
      </Alert>
    </div>
  );
}
