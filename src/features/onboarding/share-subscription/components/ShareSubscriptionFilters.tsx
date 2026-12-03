"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { DateField, SelectField } from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import type { SelectOption } from "@/components/ui/Select";
import type { Branch } from "@/features/master/branch/types/branch.types";
import { STATUS_CODES } from "../share-subscription.constants";

export type ShareSubscriptionFilterValues = {
  keyword: string;
  custTypeCd: string;
  branchId: string;
  statusCd: string;
  fromDate: string;
  toDate: string;
};

type ShareSubscriptionFiltersProps = {
  values: ShareSubscriptionFilterValues;
  branches: Branch[];
  custTypeOptions: SelectOption[];
  today: string;
  isBranchBound?: boolean;
  onChange: (values: ShareSubscriptionFilterValues) => void;
  onReset: () => void;
};

export function ShareSubscriptionFilters({
  values,
  branches,
  custTypeOptions,
  today,
  isBranchBound = false,
  onChange,
  onReset,
}: ShareSubscriptionFiltersProps) {
  const t = useTranslations("onboarding.shareSubscription");

  const statusOptions = useMemo<SelectOption[]>(
    () => [
      { value: "", label: t("filters.all") },
      ...STATUS_CODES.map((code) => ({
        value: String(code),
        label: t(`statuses.${code}`),
      })),
    ],
    [t],
  );

  const typeOptions = useMemo<SelectOption[]>(
    () => [{ value: "", label: t("filters.all") }, ...custTypeOptions],
    [custTypeOptions, t],
  );

  const branchOptions = useMemo<SelectOption[]>(
    () => [
      { value: "", label: t("filters.all") },
      ...branches.map((branch) => ({
        value: String(branch.branchId),
        label: `${branch.branchName} (${branch.branchCode})`,
      })),
    ],
    [branches, t],
  );

  return (
    <FilterPanel onReset={onReset}>
      <label className="relative block min-w-[14rem] flex-1 sm:max-w-md">
        <span className="mb-1.5 block text-xs font-semibold text-slate-600">
          {t("filters.search")}
        </span>
        <span className="relative block">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-soft" />
          <Input
            value={values.keyword}
            onChange={(event) => onChange({ ...values, keyword: event.target.value })}
            placeholder={t("filters.searchPlaceholder")}
            className="pl-9"
          />
        </span>
      </label>

      <div className="min-w-[8.5rem] sm:max-w-[11rem]">
        <SelectField
          label={t("filters.status")}
          value={values.statusCd}
          searchable={false}
          placeholder={t("filters.all")}
          onChange={(statusCd) => onChange({ ...values, statusCd })}
          options={statusOptions}
        />
      </div>

      <div className="min-w-[9.5rem] sm:max-w-[12rem]">
        <SelectField
          label={t("filters.type")}
          value={values.custTypeCd}
          searchable={false}
          placeholder={t("filters.all")}
          onChange={(custTypeCd) => onChange({ ...values, custTypeCd })}
          options={typeOptions}
        />
      </div>

      <div className="min-w-[10.5rem] sm:max-w-[14rem]">
        <SelectField
          label={t("form.branch")}
          value={values.branchId}
          placeholder={t("filters.all")}
          disabled={isBranchBound}
          onChange={(branchId) => onChange({ ...values, branchId })}
          options={branchOptions}
        />
      </div>

      <div className="min-w-[9.5rem] sm:max-w-[11.5rem]">
        <DateField
          label={t("filters.from")}
          value={values.fromDate}
          max={values.toDate || today}
          onChange={(fromDate) => onChange({ ...values, fromDate })}
        />
      </div>

      <div className="min-w-[9.5rem] sm:max-w-[11.5rem]">
        <DateField
          label={t("filters.to")}
          value={values.toDate}
          min={values.fromDate || undefined}
          max={today}
          onChange={(toDate) => onChange({ ...values, toDate })}
        />
      </div>
    </FilterPanel>
  );
}
