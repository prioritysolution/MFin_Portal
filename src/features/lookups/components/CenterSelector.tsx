"use client";

import { useMemo } from "react";
import { SelectField } from "@/components/ui/Form";
import type { SelectOption } from "@/components/ui/Select";
import type { Center } from "@/features/master/center/types/center.types";
import { useCenterOptions } from "../hooks/useLookupOptions";

type CenterSelectorProps = {
  label: string;
  value: string;
  onChange: (centerId: string) => void;
  branchId?: number | string | null;
  centers?: Center[];
  allLabel?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  hint?: string;
  hideLabel?: boolean;
};

export function CenterSelector({
  label,
  value,
  onChange,
  branchId,
  centers: providedCenters,
  allLabel,
  placeholder,
  required,
  disabled,
  error,
  hint,
  hideLabel,
}: CenterSelectorProps) {
  const { centers: fetchedCenters, loading } = useCenterOptions(branchId, !providedCenters);
  const source = providedCenters ?? fetchedCenters;

  const options = useMemo<SelectOption[]>(() => {
    const mapped = source.map((center) => ({
      value: String(center.centerId),
      label: center.centerName,
    }));
    return allLabel ? [{ value: "", label: allLabel }, ...mapped] : mapped;
  }, [allLabel, source]);

  return (
    <SelectField
      label={label}
      hideLabel={hideLabel}
      value={value}
      onChange={onChange}
      options={options}
      placeholder={placeholder ?? allLabel}
      required={required}
      disabled={disabled || (!providedCenters && !branchId) || (!providedCenters && loading && options.length === 0)}
      error={error}
      hint={hint}
    />
  );
}
