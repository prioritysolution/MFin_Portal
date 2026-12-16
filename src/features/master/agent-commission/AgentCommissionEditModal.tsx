"use client";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/Modal";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { DateField, SelectField, TextField } from "@/components/ui/Form";
import { fetchApplOptionsBatch, type ApplOption } from "@/features/master/appl-options";
import { isBffClientError } from "@/lib/client";
import { agentCommissionEditSchema, type AgentCommission, type AgentCommissionEdit } from "./agent-commission.schema";
import { updateAgentCommission } from "./agent-commission-client";

export function AgentCommissionEditModal({ row, onClose, onSaved }: { row: AgentCommission; onClose: () => void; onSaved: (row: AgentCommission) => void }) {
  const t = useTranslations("agentCommission");
  const extra = useTranslations("agentCommissionExtra");
  const common = useTranslations("common");
  const [rate, setRate] = useState(row.commission_rate ?? "");
  const [figure, setFigure] = useState(row.fig_type_cd == null ? "" : String(row.fig_type_cd));
  const [target, setTarget] = useState(row.business_target ?? "");
  const [minimum, setMinimum] = useState(row.min_figure_achive ?? "");
  const [applicable, setApplicable] = useState(row.is_applicable == null ? "" : row.is_applicable ? "1" : "0");
  const [active, setActive] = useState(row.is_active ? "1" : "0");
  const [date, setDate] = useState(row.effective_from ?? "");
  const [options, setOptions] = useState<ApplOption[]>([]);
  const [loadingOptions, setLoadingOptions] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    void fetchApplOptionsBatch([16], false, controller.signal).then((groups) => { if (!controller.signal.aborted) setOptions((groups[16] ?? []).filter((option) => option.isActive)); })
      .catch((err: unknown) => { if (!controller.signal.aborted) setError(isBffClientError(err) ? err.message : t("optionsError")); })
      .finally(() => { if (!controller.signal.aborted) setLoadingOptions(false); });
    return () => controller.abort();
  }, [reload, t]);
  const yesNo = [{ value: "1", label: t("yes") }, { value: "0", label: t("no") }];
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    if (!options.some((option) => String(option.optCode) === figure) || !["0", "1"].includes(applicable)) { setError(t("requiredError")); return; }
    const parsed = agentCommissionEditSchema.safeParse({ setup_id: row.setup_id, commission_rate: rate.trim(), fig_type_cd: Number(figure), business_target: target.trim(), min_figure_achive: minimum.trim(), is_applicable: applicable === "1", effective_from: date, is_active: active === "1" });
    if (!parsed.success) { setError(t("validationError")); return; }
    setSaving(true); setError("");
    try { onSaved(await updateAgentCommission(parsed.data as AgentCommissionEdit)); }
    catch (err) { setError(isBffClientError(err) ? err.message : t("saveError")); }
    finally { setSaving(false); }
  }
  return <Modal open onClose={() => { if (!saving) onClose(); }} title={t("editTitle")} subtitle={row.comm_purpose} size="md" footer={<><Button type="button" variant="secondary" disabled={saving} onClick={onClose}>{common("cancel")}</Button><Button type="submit" form="agent-commission-form" loading={saving} disabled={loadingOptions || options.length === 0}>{common("save")}</Button></>}>
    <form id="agent-commission-form" onSubmit={(event) => void submit(event)} className="space-y-4">
      {error && <div className="space-y-2"><Alert tone="error">{error}</Alert>{!loadingOptions && options.length === 0 && <Button type="button" variant="secondary" size="sm" onClick={() => { setError(""); setLoadingOptions(true); setReload((value) => value + 1); }}>{t("retry")}</Button>}</div>}
      {!loadingOptions && !error && options.length === 0 && <Alert tone="warning">{extra("noOptions")}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={t("rate")} required inputMode="decimal" maxLength={7} value={rate} onChange={setRate} hint={t("rateHint")} />
        <SelectField label={t("figureType")} required value={figure} onChange={setFigure} options={options.map((option) => ({ value: String(option.optCode), label: option.optDescription }))} disabled={loadingOptions} />
        <TextField label={t("target")} required inputMode="decimal" maxLength={13} value={target} onChange={setTarget} hint={t("amountHint")} />
        <TextField label={t("minimum")} required inputMode="decimal" maxLength={13} value={minimum} onChange={setMinimum} hint={t("amountHint")} />
        <SelectField label={t("applicable")} required value={applicable} onChange={setApplicable} options={yesNo} clearable={false} />
        <DateField label={t("effectiveFrom")} required value={date} onChange={setDate} />
        <SelectField label={t("active")} required value={active} onChange={setActive} options={yesNo} clearable={false} />
      </div>
    </form>
  </Modal>;
}
