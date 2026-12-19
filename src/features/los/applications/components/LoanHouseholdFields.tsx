"use client";

import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { TextField } from "@/components/ui/Form";
import { householdKeys, type HouseholdFields } from "../utils/loan-household";

export function LoanHouseholdFields({ fields, enabled, onEnabledChange, onChange, disabled = false, error, hasSaved = false }: {
  fields: HouseholdFields; enabled: boolean; onEnabledChange: (enabled: boolean) => void;
  onChange: (fields: HouseholdFields) => void; disabled?: boolean; error?: string | null; hasSaved?: boolean;
}) {
  const t = useTranslations("los.applications.workspace.householdContract");
  return <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
    <div><h3 className="text-sm font-semibold">{t("title")}</h3><p className="text-xs text-muted">{t("description")}</p></div>
    <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={enabled} disabled={disabled} onChange={(event) => onEnabledChange(event.target.checked)} className="mt-1" />{t("include")}</label>
    {hasSaved && !enabled ? <Alert tone="warning">{t("clearNote")}</Alert> : null}
    {enabled ? <><p className="text-xs text-muted">{t("optional")}</p>
      {error ? <Alert tone="error">{error}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-2">{householdKeys.map((key) => <TextField key={key} label={t(key)} value={fields[key] ?? ""} restrict={key === "family_member" || key === "earning_member" ? "digits" : "decimal"} disabled={disabled} onChange={(value) => onChange({ ...fields, [key]: value })} />)}</div>
      <p className="text-xs text-muted">{t("proposedHint")}</p>
    </> : null}
  </section>;
}
