"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { DateRangeField, SelectField, TextField } from "@/components/ui/Form";
import {
  BranchSelector,
  LoanSchemeSelector,
  useBranchOptions,
  useLoanSchemeOptions,
} from "@/features/lookups";
import { fetchApplOptions } from "@/features/master/appl-options";

const OPT_CUST_TYPE = 34;

export type LosApplicationFilterValues = {
  search: string;
  stage: string;
  custTypeCd: string;
  schemeId: string;
  branchId: string;
  fromDate: string;
  toDate: string;
};

export const emptyLosApplicationFilters: LosApplicationFilterValues = {
  search: "",
  stage: "",
  custTypeCd: "",
  schemeId: "",
  branchId: "",
  fromDate: "",
  toDate: "",
};

type LosApplicationsFiltersProps = {
  values: LosApplicationFilterValues;
  isHead: boolean;
  branchName: string;
  onChange: (values: LosApplicationFilterValues) => void;
  onReset: () => void;
};

export function LosApplicationsFilters({
  values,
  isHead,
  branchName,
  onChange,
  onReset,
}: LosApplicationsFiltersProps) {
  const t = useTranslations("los.applications");
  const { schemes } = useLoanSchemeOptions();
  const { branches } = useBranchOptions(isHead);
  const [customers, setCustomers] = useState<{ value: string; label: string }[]>(
    [],
  );

  useEffect(() => {
    let cancelled = false;
    fetchApplOptions(OPT_CUST_TYPE)
      .then((customerOptions) => {
        if (cancelled) return;
        setCustomers(
          customerOptions.map((option) => ({
            value: String(option.optCode),
            label: option.optDescription,
          })),
        );
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  const stageOptions = [
    { value: "", label: t("filters.stageAll") },
    { value: "field_verification", label: t("statuses.field_verification") },
    { value: "approval", label: t("statuses.approval") },
    { value: "assessment", label: t("statuses.assessment") },
    { value: "sanctioned", label: t("statuses.sanctioned") },
    { value: "disbursed", label: t("statuses.disbursed") },
    { value: "rejected", label: t("statuses.rejected") },
  ];

  return (
    <FilterPanel onReset={onReset}>
      <div className="min-w-[12rem] sm:max-w-[16rem]">
        <TextField
          label={t("filters.search")}
          value={values.search}
          placeholder={t("filters.searchPlaceholder")}
          onChange={(search) => onChange({ ...values, search })}
        />
      </div>
      <div className="min-w-[10rem] sm:max-w-[14rem]">
        <SelectField
          label={t("filters.stage")}
          value={values.stage}
          options={stageOptions}
          onChange={(stage) => onChange({ ...values, stage })}
        />
      </div>
      <div className="min-w-[10rem] sm:max-w-[14rem]">
        <SelectField
          label={t("filters.borrowerType")}
          value={values.custTypeCd}
          options={[
            { value: "", label: t("filters.borrowerTypeAll") },
            ...customers,
          ]}
          onChange={(custTypeCd) => onChange({ ...values, custTypeCd })}
        />
      </div>
      <div className="min-w-[10rem] sm:max-w-[16rem]">
        <LoanSchemeSelector
          label={t("filters.scheme")}
          value={values.schemeId}
          schemes={schemes}
          allLabel={t("filters.schemeAll")}
          onChange={(schemeId) => onChange({ ...values, schemeId })}
        />
      </div>
      {isHead ? (
        <div className="min-w-[10rem] sm:max-w-[16rem]">
          <BranchSelector
            label={t("filters.branch")}
            value={values.branchId}
            branches={branches}
            allLabel={t("filters.branchAll")}
            onChange={(branchId) => onChange({ ...values, branchId })}
          />
        </div>
      ) : (
        <div className="min-w-[10rem] sm:max-w-[14rem]">
          <p className="text-xs font-medium text-slate-600">
            {t("filters.branch")}
          </p>
          <p className="mt-1 truncate text-sm text-slate-800">
            {branchName || t("filters.branchFixed")}
          </p>
        </div>
      )}
      <div className="min-w-[14rem] sm:max-w-[18rem]">
        <DateRangeField
          fromLabel={t("filters.fromDate")}
          toLabel={t("filters.toDate")}
          value={{ fromDate: values.fromDate, toDate: values.toDate }}
          onChange={(range) => onChange({ ...values, ...range })}
        />
      </div>
    </FilterPanel>
  );
}
