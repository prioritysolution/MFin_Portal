"use client";

import { memo, type Dispatch, type SetStateAction } from "react";
import { useTranslations } from "next-intl";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { FormField, SelectField, TextField } from "@/components/ui/Form";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import { TRANS_MODES } from "../savings-transaction.constants";
import type { TransactionHistoryFilters } from "../hooks/useSavingsTransactionList";
import { SavingsCollectionGroupSelect } from "./SavingsCollectionGroupSelect";

type SavingsTransactionFiltersProps = {
  groupView: boolean;
  today: string;
  selectedGroup: Group | null;
  filters: TransactionHistoryFilters;
  depositTypeOptions: { value: string; label: string }[];
  onGroupChange: (group: Group | null) => void;
  onFiltersChange: Dispatch<SetStateAction<TransactionHistoryFilters>>;
  onDateRangeChange: (range: { fromDate: string; toDate: string }) => void;
  onReset: () => void;
};

export const SavingsTransactionFilters = memo(function SavingsTransactionFilters({
  groupView,
  today,
  selectedGroup,
  filters,
  depositTypeOptions,
  onGroupChange,
  onFiltersChange,
  onDateRangeChange,
  onReset,
}: SavingsTransactionFiltersProps) {
  const t = useTranslations("deposits.savingsTransaction");

  const modeOptions = TRANS_MODES.map((code) => ({
    value: code,
    label: t(`modes.${code}`),
  }));
  const statusOptions = (["1", "2", "3"] as const).map((code) => ({
    value: code,
    label: t(`statuses.${code}`),
  }));

  return (
    <FilterPanel onReset={onReset}>
      {groupView ? (
        <SavingsCollectionGroupSelect value={selectedGroup} onChange={onGroupChange} />
      ) : null}
      <TextField
        label={t("filters.search")}
        value={filters.search}
        maxLength={150}
        onChange={(value) => onFiltersChange((current) => ({ ...current, search: value }))}
        placeholder={t(groupView ? "bulk.searchBatchPlaceholder" : "filters.searchPlaceholder")}
      />
      {!groupView ? (
        <>
          <SelectField
            label={t("filters.mode")}
            value={filters.transMode}
            searchable={false}
            onChange={(value) => onFiltersChange((current) => ({ ...current, transMode: value }))}
            options={[{ value: "", label: t("filters.all") }, ...modeOptions]}
            placeholder={t("filters.all")}
          />
          <SelectField
            label={t("filters.status")}
            value={filters.statusCd}
            searchable={false}
            onChange={(value) => onFiltersChange((current) => ({ ...current, statusCd: value }))}
            options={[{ value: "", label: t("filters.all") }, ...statusOptions]}
            placeholder={t("filters.all")}
          />
          <SelectField
            label={t("form.depositType")}
            value={filters.depositTypeCd}
            searchable={false}
            onChange={(value) =>
              onFiltersChange((current) => ({ ...current, depositTypeCd: value }))
            }
            options={[{ value: "", label: t("filters.all") }, ...depositTypeOptions]}
            placeholder={t("filters.all")}
          />
        </>
      ) : null}
      <FormField label={t("filters.dateRange")} className="sm:!min-w-60">
        <DateRangePicker
          label={t("filters.dateRange")}
          fromLabel={t("filters.from")}
          toLabel={t("filters.to")}
          placeholder={t("filters.allDates")}
          value={{ fromDate: filters.fromDate, toDate: filters.toDate }}
          max={today}
          onChange={onDateRangeChange}
        />
      </FormField>
    </FilterPanel>
  );
});
