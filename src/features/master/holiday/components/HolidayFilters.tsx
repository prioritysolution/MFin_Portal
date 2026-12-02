"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { Input } from "@/components/ui/Input";
import { SelectField, DateField } from "@/components/ui/Form";
import {
  HOLIDAY_YEAR_MAX,
  HOLIDAY_YEAR_MIN,
} from "@/features/master/holiday/types/holiday.types";

export type HolidayFilterValues = {
  search: string;
  year: string;
  holiType: string;
  fromDate: string;
  toDate: string;
};

type SelectOption = { value: string; label: string };

type HolidayFiltersProps = {
  values: HolidayFilterValues;
  yearOptions: SelectOption[];
  typeOptions: SelectOption[];
  onChange: (values: HolidayFilterValues) => void;
  onReset: () => void;
};

function parseValidYear(raw: string): number | null {
  if (!/^\d{4}$/.test(raw)) return null;
  const parsed = Number(raw);
  return parsed >= HOLIDAY_YEAR_MIN && parsed <= HOLIDAY_YEAR_MAX ? parsed : null;
}

export function HolidayFilters({
  values,
  yearOptions,
  typeOptions,
  onChange,
  onReset,
}: HolidayFiltersProps) {
  const t = useTranslations("master.holiday");
  const tUi = useTranslations("ui");

  const activeYear = parseValidYear(values.year);
  const yearStart = activeYear != null ? `${activeYear}-01-01` : undefined;
  const yearEnd = activeYear != null ? `${activeYear}-12-31` : undefined;

  const fromMax =
    values.toDate && (!yearEnd || values.toDate <= yearEnd)
      ? values.toDate
      : yearEnd;
  const toMin =
    values.fromDate && (!yearStart || values.fromDate >= yearStart)
      ? values.fromDate
      : yearStart;

  function handleYearChange(nextYear: string) {
    const valid = parseValidYear(nextYear);
    if (valid == null) {
      onChange({ ...values, year: nextYear });
      return;
    }
    const prefix = `${valid}-`;
    onChange({
      ...values,
      year: String(valid),
      fromDate: values.fromDate.startsWith(prefix) ? values.fromDate : "",
      toDate: values.toDate.startsWith(prefix) ? values.toDate : "",
    });
  }

  return (
    <FilterPanel onReset={onReset}>
      <label className="relative block min-w-[14rem] flex-1 sm:max-w-md">
        <span className="mb-1.5 block text-xs font-semibold text-slate-600">
          {t("filters.search")}
        </span>
        <span className="relative block">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-soft" />
          <Input
            value={values.search}
            onChange={(event) =>
              onChange({ ...values, search: event.target.value })
            }
            placeholder={t("filters.searchPlaceholder")}
            className="pl-9"
          />
        </span>
      </label>

      <div className="min-w-[10rem] sm:max-w-[14rem]">
        <SelectField
          label={t("filters.year")}
          value={values.year}
          searchable
          placeholder={t("filters.yearAll")}
          searchPlaceholder={tUi("selectSearch")}
          emptyMessage={tUi("selectEmpty")}
          onChange={handleYearChange}
          options={[
            { value: "", label: t("filters.yearAll") },
            ...yearOptions,
          ]}
        />
      </div>

      <div className="min-w-[9rem] sm:max-w-[12rem]">
        <SelectField
          label={t("filters.type")}
          value={values.holiType}
          searchable={typeOptions.length > 5}
          placeholder={t("filters.typeAll")}
          searchPlaceholder={tUi("selectSearch")}
          emptyMessage={tUi("selectEmpty")}
          onChange={(holiType) => onChange({ ...values, holiType })}
          options={[
            { value: "", label: t("filters.typeAll") },
            ...typeOptions,
          ]}
        />
      </div>

      <div className="min-w-[9rem] sm:max-w-[11rem]">
        <DateField
          label={t("filters.fromDate")}
          value={values.fromDate}
          min={yearStart}
          max={fromMax}
          onChange={(fromDate) => onChange({ ...values, fromDate })}
        />
      </div>

      <div className="min-w-[9rem] sm:max-w-[11rem]">
        <DateField
          label={t("filters.toDate")}
          value={values.toDate}
          min={toMin}
          max={yearEnd}
          onChange={(toDate) => onChange({ ...values, toDate })}
        />
      </div>
    </FilterPanel>
  );
}
