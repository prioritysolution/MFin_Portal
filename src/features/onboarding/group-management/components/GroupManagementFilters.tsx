"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { Input } from "@/components/ui/Input";
import { SelectField } from "@/components/ui/Form";
import type { SelectOption } from "@/components/ui/Select";
import type { GroupFilterValues } from "../types/group.types";
import type { Branch } from "@/features/master/branch/types/branch.types";
import type { Center } from "@/features/master/center/types/center.types";
import type { ApplOption } from "@/features/master/appl-options/types/appl-options.types";
import type { Staff } from "@/features/master/staff/types/staff.types";

export type GroupManagementFiltersProps = {
  values: GroupFilterValues;
  branches: Branch[];
  centers: Center[];
  staff: Staff[];
  groupTypeOptions: ApplOption[];
  isBranchBound?: boolean;
  onChange: (values: GroupFilterValues) => void;
  onReset: () => void;
};

export function GroupManagementFilters({
  values,
  branches,
  centers,
  staff,
  groupTypeOptions,
  isBranchBound = false,
  onChange,
  onReset,
}: GroupManagementFiltersProps) {
  const t = useTranslations("onboarding.groupManagement");
  const branchSelectOptions: SelectOption[] = useMemo(
    () => [
      { value: "", label: t("all") },
      ...branches.map((b) => ({
        value: String(b.branchId),
        label: `${b.branchName} (${b.branchCode})`,
      })),
    ],
    [branches, t],
  );

  const centerSelectOptions: SelectOption[] = useMemo(
    () => [
      { value: "", label: t("all") },
      ...centers.map((c) => ({
        value: String(c.centerId),
        label: c.centerName,
      })),
    ],
    [centers, t],
  );

  const typeSelectOptions: SelectOption[] = useMemo(
    () => [
      { value: "", label: t("all") },
      ...groupTypeOptions.map((opt) => ({
        value: String(opt.optCode),
        label: opt.optDescription,
      })),
    ],
    [groupTypeOptions, t],
  );

  const foSelectOptions: SelectOption[] = useMemo(
    () => [
      { value: "", label: t("all") },
      ...staff.map((s) => ({
        value: String(s.staffId),
        label: `${s.fullName} (${s.employeeCode})`,
      })),
    ],
    [staff, t],
  );

  const statusOptions: SelectOption[] = useMemo(
    () => [
      { value: "", label: t("all") },
      { value: "1", label: t("active") },
      { value: "2", label: t("inactive") },
      { value: "3", label: t("suspended") },
      { value: "4", label: t("closed") },
    ],
    [t],
  );

  return (
    <FilterPanel onReset={onReset}>
      {/* Search Input */}
      <label className="relative block min-w-[14rem] flex-1 sm:max-w-md">
        <span className="mb-1.5 block text-xs font-semibold text-slate-600">
          {t("search")}
        </span>
        <span className="relative block">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-soft" />
          <Input
            value={values.keyword}
            onChange={(e) => onChange({ ...values, keyword: e.target.value })}
            placeholder={t("searchPlaceholder")}
            className="pl-9"
          />
        </span>
      </label>

      {/* Status */}
      <div className="min-w-[8.5rem] sm:max-w-[11rem]">
        <SelectField
          label={t("status")}
          value={values.statusCd}
          searchable={false}
          placeholder={t("all")}
          onChange={(statusCd) => onChange({ ...values, statusCd })}
          options={statusOptions}
        />
      </div>

      {/* Branch */}
      <div className="min-w-[11rem] sm:max-w-[14rem]">
        <SelectField
          label={t("branch")}
          value={values.branchId}
          placeholder={t("all")}
          disabled={isBranchBound}
          onChange={(branchId) =>
            onChange({
              ...values,
              branchId,
              centerId: "",
              foId: "",
            })
          }
          options={branchSelectOptions}
        />
      </div>

      {/* Center */}
      <div className="min-w-[10rem] sm:max-w-[13rem]">
        <SelectField
          label={t("center")}
          value={values.centerId}
          placeholder={t("all")}
          disabled={!values.branchId}
          onChange={(centerId) => onChange({ ...values, centerId })}
          options={centerSelectOptions}
        />
      </div>

      {/* Group Type */}
      <div className="min-w-[8.5rem] sm:max-w-[11rem]">
        <SelectField
          label={t("groupType")}
          value={values.groupTypeCd}
          searchable={false}
          placeholder={t("all")}
          onChange={(groupTypeCd) => onChange({ ...values, groupTypeCd })}
          options={typeSelectOptions}
        />
      </div>

      {/* Field Officer */}
      <div className="min-w-[10rem] sm:max-w-[13rem]">
        <SelectField
          label={t("fieldOfficer")}
          value={values.foId}
          placeholder={t("all")}
          disabled={!values.branchId}
          onChange={(foId) => onChange({ ...values, foId })}
          options={foSelectOptions}
        />
      </div>
    </FilterPanel>
  );
}
