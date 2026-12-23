"use client";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { PageHeader } from "@/components/shared/PageHeader";
import { Card } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DateField, SelectField, TextField } from "@/components/ui/Form";
import { Switch } from "@/components/ui/Switch";
import { Skeleton } from "@/components/ui/Skeleton";
import { showToast } from "@/components/ui/toast";
import { fetchApplOptionsBatch, type ApplOption } from "@/features/master/appl-options";
import { isBffClientError } from "@/lib/client";
import { formatDateDMY } from "@/lib/date-format";
import { fetchAgentCommission, updateAgentCommission } from "./agent-commission-client";
import { agentCommissionEditSchema, isWholeCount, type AgentCommission } from "./agent-commission.schema";

const BASE = "/master/agenttargetandincentive";
type Draft = { rate: string; figure: string; measurement: string; target: string; minimum: string; applicable: boolean | null; active: boolean; date: string };
function draftFor(row: AgentCommission): Draft { return { rate: row.commission_rate ?? "", figure: row.fig_type_cd == null ? "" : String(row.fig_type_cd), measurement: row.measurement_cd == null ? "" : String(row.measurement_cd), target: row.business_target ?? "", minimum: row.min_figure_achive ?? "", applicable: row.is_applicable ?? null, active: row.is_active, date: row.effective_from ?? "" }; }
function displayNumber(value: string, count = false): string { const number = Number(value); return value.trim() && Number.isFinite(number) ? new Intl.NumberFormat("en-IN", { minimumFractionDigits: count && isWholeCount(value) ? 0 : 2, maximumFractionDigits: Math.min(20, Math.max(2, value.split(".")[1]?.length ?? 0)) }).format(number) : "—"; }

export function AgentCommissionEditPage({ id }: { id: string }) {
  const t = useTranslations("agentCommission");
  const ux = useTranslations("agentCommissionUi");
  const router = useRouter();
  const params = useSearchParams().toString();
  const back = `${BASE}${params ? `?${params}` : ""}`;
  const numericId = /^[1-9]\d*$/.test(id) && Number.isSafeInteger(Number(id)) ? Number(id) : null;
  const [row, setRow] = useState<AgentCommission | null>(null);
  const [options, setOptions] = useState<ApplOption[]>([]);
  const [measurementOptions, setMeasurementOptions] = useState<ApplOption[]>([]);
  const [settledKey, setSettledKey] = useState("");
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const requestKey = numericId ? `${numericId}:${reload}` : "";
  const loading = Boolean(requestKey && settledKey !== requestKey);
  useEffect(() => {
    if (!numericId) return;
    const controller = new AbortController();
    void Promise.all([fetchAgentCommission(numericId, controller.signal), fetchApplOptionsBatch([16, 62], false, controller.signal)])
      .then(([record, groups]) => { if (!controller.signal.aborted) { setError(""); setRow(record); setOptions((groups[16] ?? []).filter((option) => option.isActive)); setMeasurementOptions((groups[62] ?? []).filter((option) => option.isActive)); } })
      .catch((err: unknown) => { if (!controller.signal.aborted) { setRow(null); setError(isBffClientError(err) && err.status === 404 ? "" : isBffClientError(err) ? err.message : t("loadError")); } })
      .finally(() => { if (!controller.signal.aborted) setSettledKey(requestKey); });
    return () => controller.abort();
  }, [numericId, requestKey, t]);
  if (loading) return <div className="space-y-4" aria-busy="true" aria-label={ux("loading")}><PageHeader title={t("editTitle")} /><Card><div className="grid gap-4 sm:grid-cols-2"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div></Card></div>;
  if (!row || error) return <div className="space-y-4"><PageHeader title={t("editTitle")} /><Alert tone={error ? "error" : "warning"}>{error || ux("notFound")}</Alert><div className="flex gap-2"><Button variant="secondary" icon={ArrowLeft} onClick={() => router.push(back)}>{ux("back")}</Button>{error && <Button variant="secondary" onClick={() => setReload((v) => v + 1)}>{t("retry")}</Button>}</div></div>;
  return <CommissionForm key={row.setup_id} row={row} options={options} measurementOptions={measurementOptions} back={back} />;
}

function CommissionForm({ row, options, measurementOptions, back }: { row: AgentCommission; options: ApplOption[]; measurementOptions: ApplOption[]; back: string }) {
  const t = useTranslations("agentCommission");
  const ux = useTranslations("agentCommissionUi");
  const labels = useTranslations("agentCommissionLabels");
  const extra = useTranslations("agentCommissionExtra");
  const common = useTranslations("common");
  const router = useRouter();
  const initial = useMemo(() => draftFor(row), [row]);
  const [draft, setDraft] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fields, setFields] = useState<Record<string, string[] | undefined>>({});
  const saved = useRef(false);
  const pending = useRef(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);
  const discardText = ux("discardConfirm");
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  useEffect(() => {
    if (!dirty) return;
    const unload = (event: BeforeUnloadEvent) => { if (!saved.current) { event.preventDefault(); event.returnValue = ""; } };
    const click = (event: MouseEvent) => {
      if (saved.current || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(target instanceof HTMLAnchorElement) || target.target === "_blank" || target.origin !== window.location.origin || target.href === window.location.href) return;
      if (!window.confirm(discardText)) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", unload); document.removeEventListener("click", click, true); };
  }, [dirty, discardText]);
  useEffect(() => {
    if (!dirty) return;
    const editUrl = window.location.href;
    window.history.pushState(window.history.state, "", editUrl);
    const pop = () => {
      if (saved.current) return;
      if (window.confirm(discardText)) { saved.current = true; router.push(back); }
      else window.history.pushState(window.history.state, "", editUrl);
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [dirty, discardText, router, back]);
  const target = Number(draft.target), minimum = Number(draft.minimum);
  const threshold = draft.target.trim() && draft.minimum.trim() && Number.isFinite(target) && Number.isFinite(minimum) && target > 0 && minimum >= 0 ? minimum / target * 100 : null;
  const selected = options.find((option) => String(option.optCode) === draft.figure);
  const selectedMeasurement = measurementOptions.find((option) => String(option.optCode) === draft.measurement);
  const measurementChoices: Array<{ value: string; label: string; disabled?: boolean }> = measurementOptions.map((option) => ({ value: String(option.optCode), label: option.optDescription }));
  if (draft.measurement && !selectedMeasurement && draft.measurement === initial.measurement) measurementChoices.unshift({ value: draft.measurement, label: row.measurement_desc || draft.measurement, disabled: true });
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || !dirty) return;
    if (draft.measurement === "2") {
      const countErrors: Record<string, string[]> = {};
      if (!isWholeCount(draft.target.trim())) countErrors.business_target = [t("wholeCountError")];
      if (!isWholeCount(draft.minimum.trim())) countErrors.min_figure_achive = [t("wholeCountError")];
      if (Object.keys(countErrors).length) { setFields(countErrors); setError(t("wholeCountError")); return; }
    }
    const parsed = agentCommissionEditSchema.safeParse({ setup_id: row.setup_id, commission_rate: draft.rate.trim(), fig_type_cd: Number(draft.figure), ...(draft.measurement !== initial.measurement && selectedMeasurement ? { measurement_cd: selectedMeasurement.optCode } : {}), business_target: draft.target.trim(), min_figure_achive: draft.minimum.trim(), is_applicable: draft.applicable, effective_from: draft.date, is_active: draft.active });
    if (!parsed.success || !selected) { setFields(parsed.success ? { fig_type_cd: [ux("chooseFigure")] } : parsed.error.flatten().fieldErrors); setError(t("validationError")); return; }
    pending.current = true; setSaving(true); setError(""); setFields({});
    try { await updateAgentCommission(parsed.data); saved.current = true; showToast(t("saved")); router.push(back); }
    catch (err) {
      if (isBffClientError(err)) { setError(err.message); const details = err.details; if (details && typeof details === "object" && "fieldErrors" in details && details.fieldErrors && typeof details.fieldErrors === "object") setFields(details.fieldErrors as Record<string, string[]>); }
      else setError(t("saveError"));
    } finally { pending.current = false; setSaving(false); }
  }
  function leave() { if (!dirty || window.confirm(discardText)) { saved.current = true; router.push(back); } }
  const field = (name: string) => fields[name]?.[0] || undefined;
  return <form onSubmit={(event) => void submit(event)} className="flex min-w-0 flex-col gap-4">
    <PageHeader title={t("editTitle")} description={ux("editDescription")} leading={<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand"><SlidersHorizontal className="h-5 w-5" /></span>} actions={<Button type="button" variant="secondary" icon={ArrowLeft} onClick={leave} disabled={saving}>{ux("back")}</Button>} />
    {error && <Alert tone="error">{error}</Alert>}
    {options.length === 0 && <Alert tone="warning">{extra("noOptions")}</Alert>}
    <div className="grid min-w-0 gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(16rem,21rem)]"><div className="min-w-0 space-y-4">
      <Card title={row.comm_purpose || "—"} description={ux("purposeReadOnly")} trailing={<Badge caps={false} tone={row.is_active ? "success" : "neutral"}>{row.is_active ? t("active") : t("inactive")}</Badge>}><h2 className="mb-3 text-sm font-semibold">{labels("configuration")}</h2><div className="grid gap-4 sm:grid-cols-2"><SelectField label={t("figureType")} required value={draft.figure} onChange={(v) => set("figure", v)} options={options.map((option) => ({ value: String(option.optCode), label: option.optDescription }))} error={field("fig_type_cd")} /><div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3 dark:border-blue-900 dark:bg-blue-950/20"><TextField label={t("rate")} required inputMode="decimal" maxLength={7} value={draft.rate} onChange={(v) => set("rate", v)} error={field("commission_rate")} trailing={draft.figure === "2" ? "%" : undefined} /></div></div></Card>
      <Card title={ux("targets")}><div className="mb-4"><SelectField label={t("measurement")} value={draft.measurement} onChange={(v) => { if (v) set("measurement", v); }} options={measurementChoices} clearable={false} error={field("measurement_cd")} /></div><div className="grid gap-4 sm:grid-cols-2"><div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3 dark:border-emerald-900 dark:bg-emerald-950/20"><TextField label={t("target")} required inputMode={draft.measurement === "2" ? "numeric" : "decimal"} maxLength={13} value={draft.target} onChange={(v) => set("target", v)} error={field("business_target")} /></div><div className="rounded-lg border border-amber-200 bg-amber-50/40 p-3 dark:border-amber-900 dark:bg-amber-950/20"><TextField label={t("minimum")} required inputMode={draft.measurement === "2" ? "numeric" : "decimal"} maxLength={13} value={draft.minimum} onChange={(v) => set("minimum", v)} error={field("min_figure_achive")} /></div></div>{threshold != null && <div className="mt-4 rounded-lg bg-surface-muted p-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><span>{ux("threshold")}</span><strong>{threshold.toFixed(2)}%</strong></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-border"><div className="h-full bg-brand" style={{ width: `${Math.min(100, threshold)}%` }} /></div><p className="mt-2 text-xs text-muted">{draft.minimum} / {draft.target} · {ux("thresholdHint")}</p></div>}</Card>
      <Card title={ux("validity")}><div className="grid gap-4 sm:grid-cols-2"><div className="space-y-3"><div className="flex items-center justify-between gap-3 text-sm"><span>{t("applicable")}: {draft.applicable == null ? "—" : draft.applicable ? t("yes") : t("no")}</span>{draft.applicable == null ? <SelectField label={t("applicable")} hideLabel value="" onChange={(v) => set("applicable", v === "1")} options={[{ value: "1", label: t("yes") }, { value: "0", label: t("no") }]} /> : <Switch label={t("applicable")} checked={draft.applicable} onChange={(v) => set("applicable", v)} />}</div><div className="flex items-center justify-between gap-3 text-sm"><span>{t("status")}: {draft.active ? t("active") : t("inactive")}</span><Switch label={t("active")} checked={draft.active} onChange={(v) => set("active", v)} /></div></div><DateField label={t("effectiveFrom")} required value={draft.date} onChange={(v) => set("date", v)} error={field("effective_from")} /></div></Card>
    </div><Card title={ux("summary")} description={dirty ? ux("unsaved") : ux("savedState")}><dl className="space-y-3 text-sm">{([[t("purpose"), row.comm_purpose], [t("figureType"), selected?.optDescription || "—"], [t("rate"), `${displayNumber(draft.rate)}${draft.figure === "2" && draft.rate ? "%" : ""}`], [t("target"), displayNumber(draft.target, draft.measurement === "2")], [t("minimum"), displayNumber(draft.minimum, draft.measurement === "2")], [ux("threshold"), threshold == null ? "—" : `${threshold.toFixed(2)}%`], [t("effectiveFrom"), formatDateDMY(draft.date)], [t("applicable"), draft.applicable == null ? "—" : draft.applicable ? t("yes") : t("no")], [t("status"), draft.active ? t("active") : t("inactive")]] as const).map(([label,value]) => <div key={label} className="flex justify-between gap-3 border-b border-border pb-2"><dt className="text-muted">{label}</dt><dd className="break-words text-right font-medium tabular-nums">{value}</dd></div>)}</dl></Card></div>
    <div className="flex flex-wrap justify-end gap-2 rounded-xl border border-border bg-surface p-3"><Button type="button" variant="secondary" disabled={saving} onClick={leave}>{common("cancel")}</Button><Button type="submit" disabled={!dirty || options.length === 0} loading={saving}>{ux("saveChanges")}</Button></div>
  </form>;
}
