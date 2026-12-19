"use client";

import { useMemo } from "react";
import { SelectField } from "@/components/ui/Form";
import type { SelectOption } from "@/components/ui/Select";
import type { Staff } from "@/features/master/staff/types/staff.types";
import { useStaffOptions } from "../hooks/useLookupOptions";

type StaffSelectorProps = {
  label: string;
  value: string;
  onChange: (staffId: string) => void;
  branchId?: number | string | null;
  isFieldStaff?: 0 | 1;
  includeInactive?: boolean;
  staff?: Staff[];
  allLabel?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  hint?: string;
  hideLabel?: boolean;
};

export function StaffSelector({
  label,
  value,
  onChange,
  branchId,
  isFieldStaff,
  includeInactive,
  staff: providedStaff,
  allLabel,
  placeholder,
  required,
  disabled,
  error,
  hint,
  hideLabel,
}: StaffSelectorProps) {
  const { staff: fetchedStaff, loading } = useStaffOptions({
    branchId,
    isFieldStaff,
    includeInactive,
    enabled: !providedStaff,
  });
  const source = providedStaff ?? fetchedStaff;

  const options = useMemo<SelectOption[]>(() => {
    const mapped = source.map((item) => ({
      value: String(item.staffId),
      label: item.employeeCode ? `${item.fullName} (${item.employeeCode})` : item.fullName,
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
      disabled={disabled || (!providedStaff && loading && options.length === 0)}
      error={error}
      hint={hint}
    />
  );
}
