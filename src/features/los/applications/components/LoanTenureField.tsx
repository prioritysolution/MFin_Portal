"use client";

import { useTranslations } from "next-intl";
import { useId } from "react";
import { FormField } from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import type { LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";
import type { LoanSchemeSlab } from "@/features/master/loan-roi-slabs/types/loan-roi-slabs.types";
import { getRepaymentFrequencyMeta } from "../utils/loan-calculations";

/**
 * Combined Tenure + Verified Repayment Unit control (`[ 12 ] [ Months ]`).
 * Uses scheme/slab verified repayment schedule unit as read-only unless multiple
 * distinct duration units are confirmed by backend contract (not assumed).
 */
export function LoanTenureField({
  value,
  onChange,
  scheme,
  slab,
  error,
  disabled = false,
  required = true,
  placeholder,
  formatMoney,
}: {
  value: string;
  onChange: (nextTenure: string) => void;
  scheme: LoanSchemeSetup | null;
  slab: LoanSchemeSlab | null;
  error?: string;
  disabled?: boolean;
  required?: boolean;
  placeholder?: string;
  formatMoney: (n: number) => string;
}) {
  const t = useTranslations("los.applications.workspace.tenure");
  const inputId = useId();

  const scheduleCd = slab?.repayScheduleCd ?? scheme?.repayScheduleCd ?? null;
  const scheduleDesc = slab?.repayScheduleDesc ?? scheme?.repayScheduleDesc ?? null;
  const freq = getRepaymentFrequencyMeta(scheduleCd, scheduleDesc);
  const maxDuration = slab?.maxDuration ?? null;

  const numericTenure = value.trim() ? Number(value) : NaN;
  const exceedsMax =
    maxDuration != null &&
    Number.isFinite(numericTenure) &&
    numericTenure > maxDuration;

  const unitLabel = freq.label || t(`units.${freq.unitKey}`);

  return (
    <FormField
      label={t("label")}
      inputId={inputId}
      required={required}
      error={
        error ||
        (exceedsMax && maxDuration != null
          ? t("exceedsMaxError", { max: maxDuration, unit: unitLabel })
          : undefined)
      }
      hint={
        slab
          ? t("slabMetadataHint", {
              max: maxDuration != null ? `${maxDuration} ${unitLabel}` : "—",
              schedule: unitLabel,
              minAmt: formatMoney(slab.minAmount),
              maxAmt: formatMoney(slab.maxAmount),
              effectFrom: slab.effectFrom ? slab.effectFrom.slice(0, 10) : "—",
            })
          : scheme
            ? t("schemeScheduleHint", { schedule: unitLabel })
            : undefined
      }
    >
      <div className="flex items-stretch gap-2">
        <div className="min-w-0 flex-1">
          <Input
            id={inputId}
            aria-describedby={[Boolean(error || exceedsMax) && `${inputId}-error`, (slab || scheme) && `${inputId}-hint`].filter(Boolean).join(" ") || undefined}
            type="text"
            inputMode="numeric"
            value={value}
            disabled={disabled || !scheme}
            placeholder={placeholder ?? (maxDuration != null ? String(maxDuration) : t("placeholder"))}
            aria-invalid={Boolean(error || exceedsMax)}
            onChange={(e) => {
              const cleaned = e.target.value.replace(/[^\d]/g, "");
              onChange(cleaned);
            }}
          />
        </div>
        <div
          className="flex shrink-0 items-center rounded-lg border border-border bg-surface-muted px-3 text-xs font-semibold text-foreground"
          title={t("verifiedUnitTooltip")}
        >
          {unitLabel}
        </div>
      </div>
    </FormField>
  );
}
