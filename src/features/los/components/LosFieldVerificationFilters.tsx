"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { DateRangeField, SelectField, TextField } from "@/components/ui/Form";
import {
  BranchSelector,
  StaffSelector,
  useBranchOptions,
  useStaffOptions,
} from "@/features/lookups";
import { fetchApplOptions } from "@/features/master/appl-options";
import { OPT_INSPECTION_RESULT } from "../los-application.constants";

export type LosFieldVerificationFilterValues = {
  search: string;
  status: "pending" | "history";
  resultCd: string;
  branchId: string;
  foId: string;
  fromDate: string;
  toDate: string;
};

export const emptyLosFieldVerificationFilters: LosFieldVerificationFilterValues =
  {
    search: "",
    status: "pending",
    resultCd: "",
    branchId: "",
    foId: "",
    fromDate: "",
    toDate: "",
  };

type LosFieldVerificationFiltersProps = {
  values: LosFieldVerificationFilterValues;
  isHead: boolean;
  branchName: string;
  onChange: (values: LosFieldVerificationFilterValues) => void;
  onReset: () => void;
};

export function LosFieldVerificationFilters({
  values,
  isHead,
  branchName,
  onChange,
  onReset,
}: LosFieldVerificationFiltersProps) {
  const t = useTranslations("loanModule.screens.fieldVerification");
  const { branches } = useBranchOptions(isHead);
  const { staff: officers } = useStaffOptions();
  const [results, setResults] = useState<{ value: string; label: string }[]>(
    [],
  );

  useEffect(() => {
    let cancelled = false;
    fetchApplOptions(OPT_INSPECTION_RESULT)
      .then((resultOptions) => {
        if (cancelled) return;
        setResults(
          resultOptions.map((option) => ({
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

  const showResultFilter = values.status === "history";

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
          label={t("filters.status")}
          value={values.status}
          options={[
            { value: "pending", label: t("filters.statusPending") },
            { value: "history", label: t("filters.statusHistory") },
          ]}
          onChange={(status) =>
            onChange({
              ...values,
              status: status as LosFieldVerificationFilterValues["status"],
              resultCd: status === "pending" ? "" : values.resultCd,
            })
          }
        />
      </div>
      {showResultFilter ? (
        <div className="min-w-[10rem] sm:max-w-[14rem]">
          <SelectField
            label={t("filters.result")}
            value={values.resultCd}
            options={[
              { value: "", label: t("filters.resultAll") },
              ...results,
            ]}
            onChange={(resultCd) => onChange({ ...values, resultCd })}
          />
        </div>
      ) : null}
      <div className="min-w-[10rem] sm:max-w-[16rem]">
        <StaffSelector
          label={t("filters.officer")}
          value={values.foId}
          staff={officers}
          allLabel={t("filters.officerAll")}
          onChange={(foId) => onChange({ ...values, foId })}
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
