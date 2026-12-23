"use client";
import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { PageToast } from "@/components/ui/PageToast";
import { CheckboxField, SelectField, TextField } from "@/components/ui/Form";
import { makerCheckerCreateInputSchema } from "../schemas/maker-checker.schema";
import type { MakerCheckerCreateInput, MakerCheckerRule, MakerCheckerUpdateInput } from "../types/maker-checker.types";

type Option = { value: string; label: string; disabled?: boolean };
type Props = { open: boolean; mode: "create" | "edit"; rule: MakerCheckerRule | null; saving: boolean; errorMessage?: string | null; roleOptions: Option[]; voucherOptions: Option[]; modeOptions: Option[]; sourceOptions: Option[]; policyOptions: Option[]; voucherTypesDisabled: boolean; onClose: () => void; onSubmitCreate: (input: MakerCheckerCreateInput) => Promise<void> | void; onSubmitUpdate: (input: MakerCheckerUpdateInput) => Promise<void> | void };
export function MakerCheckerForm(props: Props) {
  const t = useTranslations("master.makerChecker");
  return <Modal open={props.open} onClose={props.onClose} title={props.mode === "create" ? t("createTitle") : t("editTitle")} size="md" footer={<><Button type="button" variant="secondary" disabled={props.saving} onClick={props.onClose}>{t("cancel")}</Button><Button type="submit" form="maker-checker-form" icon={Save} disabled={props.saving || props.voucherTypesDisabled}>{props.saving ? t("saving") : t("save")}</Button></>}>
    <FormBody key={props.mode === "edit" ? `edit-${props.rule?.id}` : "create"} {...props} />
  </Modal>;
}
function FormBody({ mode, rule, errorMessage, roleOptions, voucherOptions, modeOptions, sourceOptions, policyOptions, voucherTypesDisabled, onSubmitCreate, onSubmitUpdate }: Props) {
  const t = useTranslations("master.makerChecker");
  const [form, setForm] = useState(() => ({ voucherType: rule ? String(rule.voucherType) : "", voucherMode: rule?.voucherMode == null ? "" : String(rule.voucherMode), transSource: rule?.transSource == null ? "" : String(rule.transSource), approvalPolicy: rule ? String(rule.approvalPolicy) : "", thresholdAmount: rule?.thresholdAmount ?? "0", checkerRoleId: rule?.checkerRoleId == null ? "" : String(rule.checkerRoleId), isActive: rule?.isActive ?? true }));
  const thresholdPolicy = policyOptions.find((option) => option.value === "3");
  const [errors, setErrors] = useState<Record<string, string>>({});
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (voucherTypesDisabled) return;
    const result = makerCheckerCreateInputSchema.safeParse({ voucherType: Number(form.voucherType), voucherMode: form.voucherMode ? Number(form.voucherMode) : null, transSource: form.transSource ? Number(form.transSource) : null, approvalPolicy: Number(form.approvalPolicy), thresholdAmount: form.approvalPolicy === "3" ? form.thresholdAmount.trim() : "0", checkerRoleId: form.checkerRoleId ? Number(form.checkerRoleId) : null, isActive: form.isActive });
    if (!result.success) { const next: Record<string, string> = {}; for (const issue of result.error.issues) next[String(issue.path[0])] = issue.message; setErrors(next); return; }
    setErrors({});
    if (mode === "edit" && rule) void onSubmitUpdate({ id: rule.id, ...result.data });
    else if (mode === "create") void onSubmitCreate(result.data);
  }
  return <form id="maker-checker-form" autoComplete="off" className="space-y-4" onSubmit={submit}>
    <PageToast message={errorMessage ?? null} />
    <div className="grid gap-3 sm:grid-cols-2">
      <SelectField label={t("fields.voucherType")} required value={form.voucherType} options={voucherOptions} disabled={voucherTypesDisabled} error={errors.voucherType} onChange={(value) => setForm((p) => ({ ...p, voucherType: value }))} />
      <SelectField label={t("contract.mode")} value={form.voucherMode} options={[{ value: "", label: t("contract.allModes") }, ...modeOptions]} error={errors.voucherMode} onChange={(value) => setForm((p) => ({ ...p, voucherMode: value }))} />
      <SelectField label={t("contract.source")} value={form.transSource} options={[{ value: "", label: t("contract.allSources") }, ...sourceOptions]} error={errors.transSource} onChange={(value) => setForm((p) => ({ ...p, transSource: value }))} />
      <SelectField label={t("contract.policy")} required value={form.approvalPolicy} options={policyOptions} error={errors.approvalPolicy} onChange={(value) => setForm((p) => ({ ...p, approvalPolicy: value }))} />
      {form.approvalPolicy === "3" ? <TextField label={t("contract.threshold")} required value={form.thresholdAmount} inputMode="decimal" restrict="decimal" hint={t("hints.thresholdLimit")} error={errors.thresholdAmount} onChange={(value) => setForm((p) => ({ ...p, thresholdAmount: value }))} /> : null}
      <SelectField label={t("fields.checkerRoleId")} required={form.approvalPolicy === "2" || form.approvalPolicy === "3"} value={form.checkerRoleId} options={roleOptions} clearable error={errors.checkerRoleId} onChange={(value) => setForm((p) => ({ ...p, checkerRoleId: value }))} />
    </div>
    {form.approvalPolicy && form.approvalPolicy !== "3" && thresholdPolicy && !thresholdPolicy.disabled ? <p className="text-xs text-muted">{t("thresholdPolicyHint", { policy: thresholdPolicy.label })}</p> : null}
    <p className="text-xs text-muted">{t("contract.matchHint")}</p>
    <CheckboxField label={t("fields.isActive")} checked={form.isActive} onChange={(value) => setForm((p) => ({ ...p, isActive: value }))} />
  </form>;
}
