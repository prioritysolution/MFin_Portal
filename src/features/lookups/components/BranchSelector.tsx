"use client";

import { useMemo } from "react";
import { SelectField } from "@/components/ui/Form";
import type { SelectOption } from "@/components/ui/Select";
import type { Branch } from "@/features/master/branch/services/branch-client";
import { useBranchOptions } from "../hooks/useLookupOptions";

type BranchSelectorProps = {
  label: string;
  value: string;
  onChange: (branchId: string) => void;
  /** Pass preloaded branches to avoid duplicate requests when parent already fetched them. */
  branches?: Branch[];
  allLabel?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
  hint?: string;
  hideLabel?: boolean;
  labelFormat?: "codePrefix" | "codeSuffix";
};

export function BranchSelector({
  label,
  value,
  onChange,
  branches: providedBranches,
  allLabel,
  placeholder,
  required,
  disabled,
  error,
  hint,
  hideLabel,
  labelFormat = "codePrefix",
}: BranchSelectorProps) {
  const { branches: fetchedBranches, loading } = useBranchOptions(!providedBranches);
  const source = providedBranches ?? fetchedBranches;

  const options = useMemo<SelectOption[]>(() => {
    const mapped = source.map((branch) => ({
      value: String(branch.branchId),
      label: branch.branchCode
        ? labelFormat === "codeSuffix"
          ? `${branch.branchName} (${branch.branchCode})`
          : `${branch.branchCode} · ${branch.branchName}`
        : branch.branchName,
    }));
    return allLabel ? [{ value: "", label: allLabel }, ...mapped] : mapped;
  }, [allLabel, labelFormat, source]);

  return (
    <SelectField
      label={label}
      hideLabel={hideLabel}
      value={value}
      onChange={onChange}
      options={options}
      placeholder={placeholder ?? allLabel}
      required={required}
      disabled={disabled || (!providedBranches && loading && options.length === 0)}
      error={error}
      hint={hint}
    />
  );
}
