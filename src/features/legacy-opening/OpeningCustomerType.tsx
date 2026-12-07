"use client";

import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/Skeleton";
import type { ApplOption } from "@/features/master/appl-options";

export function OpeningCustomerType({
  value,
  options,
  status,
  name,
  onChange,
}: {
  value: string;
  options: ApplOption[];
  status: "loading" | "ready" | "error";
  name: string;
  onChange: (value: number) => void;
}) {
  const t = useTranslations("legacyOpening.customerType");
  return (
    <fieldset disabled={status !== "ready"}>
      <legend className="mb-2 text-xs font-semibold text-slate-600">
        {t("label")} <span className="text-rose-500">*</span>
      </legend>
      <div className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-border bg-surface p-1">
        {status === "loading" && (
          <div role="status" aria-label={t("loading")} className="flex gap-1">
            <Skeleton className="h-9 w-20" />
            <Skeleton className="h-9 w-24" />
          </div>
        )}
        {status === "ready" &&
          options.map((option) => (
            <label
              key={option.optCode}
              className={`cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold transition focus-within:ring-2 focus-within:ring-brand ${
                value === String(option.optCode)
                  ? "bg-cyan-700 text-white shadow-xs"
                  : "text-slate-800 hover:bg-surface-muted"
              }`}
            >
              <input
                className="sr-only"
                type="radio"
                name={name}
                checked={value === String(option.optCode)}
                onChange={() => onChange(option.optCode)}
              />
              {option.optDescription}
            </label>
          ))}
        {status === "ready" && options.length === 0 && (
          <span className="px-3 py-2 text-sm text-muted">{t("empty")}</span>
        )}
      </div>
    </fieldset>
  );
}
