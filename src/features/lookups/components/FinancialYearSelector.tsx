"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { SelectField } from "@/components/ui/Form";
import { formatDateDMY } from "@/lib/date-format";
import type { FinYear } from "@/features/master/fin-year";
import {
  openingDateBeforeFinancialYear,
  openingDateToInput,
} from "@/features/legacy-opening/services/opening-date";
import { useFinYearOptions } from "../hooks/useLookupOptions";

export function findFinYearForDate(years: FinYear[], date: string): FinYear | undefined {
  if (!date) return undefined;
  return years.find((y) => date >= y.startDate && date <= y.endDate);
}

export type FinancialYearSelectorProps = {
  value: string;
  onChange: (yearId: string, year?: FinYear) => void;
  onYearsLoaded?: (years: FinYear[]) => void;
  label?: string;
  hideLabel?: boolean;
  placeholder?: string;
  hint?: string;
  required?: boolean;
  disabled?: boolean;
  autoSelectActive?: boolean;
  /** Enforce legacy-opening active FY validation rules. */
  validateSingleActive?: boolean;
};

export function FinancialYearSelector({
  value,
  onChange,
  onYearsLoaded,
  label,
  hideLabel = false,
  placeholder,
  hint,
  required = true,
  disabled = false,
  autoSelectActive = true,
  validateSingleActive = true,
}: FinancialYearSelectorProps) {
  const t = useTranslations("legacyOpening.finYear");
  const tAct = useTranslations("legacyOpening.actions");
  const [reload, setReload] = useState(0);
  const { years: rawYears, meta, loading, error } = useFinYearOptions(true, reload);

  const onChangeRef = useRef(onChange);
  const onYearsLoadedRef = useRef(onYearsLoaded);
  useEffect(() => {
    onChangeRef.current = onChange;
    onYearsLoadedRef.current = onYearsLoaded;
  }, [onChange, onYearsLoaded]);

  const { years, invalid } = useMemo(() => {
    if (loading || error) return { years: [] as FinYear[], invalid: false };
    if (validateSingleActive) {
      const activeYears = rawYears.filter((year) => year.isActive);
      const startDate = openingDateToInput(activeYears[0]?.startDate);
      const endDate = openingDateToInput(activeYears[0]?.endDate);
      if (
        activeYears.length !== 1 ||
        (meta && meta.lastPage > 1) ||
        (!meta && rawYears.length === 200) ||
        !openingDateBeforeFinancialYear(startDate) ||
        !openingDateBeforeFinancialYear(endDate) ||
        endDate <= startDate
      ) {
        return { years: [] as FinYear[], invalid: true };
      }
    }
    const sorted = [...rawYears].sort(
      (a, b) =>
        (b.isActive ? 1 : 0) - (a.isActive ? 1 : 0) ||
        b.startDate.localeCompare(a.startDate),
    );
    return { years: sorted, invalid: false };
  }, [error, loading, meta, rawYears, validateSingleActive]);

  useEffect(() => {
    if (loading || error) return;
    onYearsLoadedRef.current?.(years);
    if (!invalid && autoSelectActive && !value && years.length > 0) {
      const activeYear = years.find((y) => y.isActive) ?? years[0];
      if (activeYear) {
        onChangeRef.current(String(activeYear.yearId), activeYear);
      }
    }
  }, [autoSelectActive, error, invalid, loading, value, years]);

  const selectedYear = years.find((y) => String(y.yearId) === value);
  const defaultHint = selectedYear
    ? `${formatDateDMY(selectedYear.startDate)} – ${formatDateDMY(selectedYear.endDate)}`
    : undefined;
  const ready = !loading && !error && !invalid;

  return (
    <div>
      <SelectField
        label={label ?? t("label")}
        hideLabel={hideLabel}
        value={value}
        onChange={(next) =>
          onChange(next, years.find((y) => String(y.yearId) === next))
        }
        options={years.map((y) => ({
          value: String(y.yearId),
          label: y.isActive ? t("activeOption", { year: y.yearName }) : y.yearName,
        }))}
        placeholder={
          loading ? t("loading") : (placeholder ?? t("placeholder"))
        }
        emptyMessage={t("empty")}
        disabled={disabled || !ready}
        hint={hint ?? defaultHint}
        searchable
        required={required}
      />
      {error && (
        <p role="alert" className="mt-1 text-xs text-rose-600">
          {t("loadError")}{" "}
          <button
            type="button"
            className="underline"
            onClick={() => setReload((r) => r + 1)}
          >
            {tAct("tryAgain")}
          </button>
        </p>
      )}
      {invalid && (
        <p role="alert" className="mt-1 text-xs text-rose-600">
          {t("invalid")}
        </p>
      )}
    </div>
  );
}
