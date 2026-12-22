"use client";

import { useTranslations } from "next-intl";
import { DateField, SelectField } from "@/components/ui/Form";
import { apiDateToIso, formatDateDMY } from "@/lib/date-format";

export function visitDateInvalid(value: string, applicationDate: string, limit?: string | null, original?: string | null): boolean {
  if (!value) return false;
  const saved = apiDateToIso(original)?.slice(0, 10);
  if (saved && value === saved) return false;
  const max = apiDateToIso(limit)?.slice(0, 10);
  return !/^\d{4}-\d{2}-\d{2}$/.test(value) || Boolean(applicationDate && value < applicationDate) || Boolean(max && value > max);
}

export function LoanVisitPreferences({ ecsMode, onEcsMode, date, onDate, applicationDate, defaultDate, originalDate, dateLocked = false, disabled = false, error }: {
  ecsMode: boolean; onEcsMode: (value: boolean) => void;
  date: string; onDate: (value: string) => void; applicationDate: string;
  defaultDate?: string | null; originalDate?: string | null; dateLocked?: boolean; disabled?: boolean; error?: string;
}) {
  const t = useTranslations("loanVisitPreferences");
  const limit = apiDateToIso(defaultDate)?.slice(0, 10) ?? undefined;
  const saved = apiDateToIso(originalDate)?.slice(0, 10);
  const max = saved && limit && saved > limit ? saved : limit;
  return <div className="space-y-2">
    <div className="grid gap-3 sm:grid-cols-2">
      <SelectField label={t("ecs")} value={ecsMode ? "1" : "0"} disabled={disabled} searchable={false} clearable={false} options={[{ value: "0", label: t("off") }, { value: "1", label: t("on") }]} onChange={(value) => onEcsMode(value === "1")} />
      <DateField label={t("date")} value={date} placeholder={limit ? formatDateDMY(limit) : undefined} onChange={onDate} min={applicationDate || undefined} max={max} disabled={disabled || dateLocked} error={error} />
    </div>
    {dateLocked ? <p className="text-xs text-muted">{t("locked")}</p> : null}
  </div>;
}
