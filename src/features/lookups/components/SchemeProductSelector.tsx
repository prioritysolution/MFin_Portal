"use client";

import { useMemo } from "react";
import { SelectField } from "@/components/ui/Form";
import type { SelectOption } from "@/components/ui/Select";
import type { DepositProductType } from "@/features/deposits/savings/types/deposit-account.types";
import type { LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";
import {
  useDepositProductOptions,
  useLoanSchemeOptions,
} from "../hooks/useLookupOptions";

type DepositProductSelectorProps = {
  label: string;
  value: string;
  onChange: (prodTypeCd: string) => void;
  depositTypeCd: number;
  products?: DepositProductType[];
  allLabel?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
};

export function DepositProductSelector({
  label,
  value,
  onChange,
  depositTypeCd,
  products: providedProducts,
  allLabel,
  placeholder,
  required,
  disabled,
  error,
}: DepositProductSelectorProps) {
  const { products: fetchedProducts, loading } = useDepositProductOptions(
    depositTypeCd,
    -1,
    !providedProducts,
  );
  const source = providedProducts ?? fetchedProducts;

  const options = useMemo<SelectOption[]>(() => {
    const mapped = source.map((product) => ({
      value: String(product.prodTypeCd),
      label: product.prodTypeDesc,
    }));
    return allLabel ? [{ value: "", label: allLabel }, ...mapped] : mapped;
  }, [allLabel, source]);

  return (
    <SelectField
      label={label}
      value={value}
      onChange={onChange}
      options={options}
      placeholder={placeholder ?? allLabel}
      required={required}
      disabled={disabled || (!providedProducts && loading && options.length === 0)}
      error={error}
    />
  );
}

type LoanSchemeSelectorProps = {
  label: string;
  value: string;
  onChange: (schemeId: string) => void;
  schemes?: LoanSchemeSetup[];
  allLabel?: string;
  placeholder?: string;
  required?: boolean;
  disabled?: boolean;
  error?: string;
};

export function LoanSchemeSelector({
  label,
  value,
  onChange,
  schemes: providedSchemes,
  allLabel,
  placeholder,
  required,
  disabled,
  error,
}: LoanSchemeSelectorProps) {
  const { schemes: fetchedSchemes, loading } = useLoanSchemeOptions(!providedSchemes);
  const source = providedSchemes ?? fetchedSchemes;

  const options = useMemo<SelectOption[]>(() => {
    const mapped = source.map((scheme) => ({
      value: String(scheme.id),
      label: scheme.schemeCode
        ? `${scheme.schemeCode} · ${scheme.schemeName}`
        : scheme.schemeName,
    }));
    return allLabel ? [{ value: "", label: allLabel }, ...mapped] : mapped;
  }, [allLabel, source]);

  return (
    <SelectField
      label={label}
      value={value}
      onChange={onChange}
      options={options}
      placeholder={placeholder ?? allLabel}
      required={required}
      disabled={disabled || (!providedSchemes && loading && options.length === 0)}
      error={error}
    />
  );
}
