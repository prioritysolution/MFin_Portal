"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { SelectField, TextField } from "@/components/ui/Form";
import { Alert } from "@/components/ui/Alert";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { fetchChargeSetups } from "@/features/master/charges-setup/services/charges-setup-client";
import { fetchApplOptions } from "@/features/master/appl-options/services/appl-options-client";
import { slabChargeTermsSchema } from "../schemas/slab-charge-terms.schema";
import type { SlabChargeAssignment } from "../services/slab-charges.service";
import type { ChargeSetup } from "@/features/master/charges-setup/types/charges-setup.types";
import type { LoanSchemeSlab } from "../types/loan-roi-slabs.types";

type Pricing = { figureCd: string; chargeRate: string; maxAmount: string; taxPercent: string; hasSlabTerms: boolean };
function toPricing(value: { figureCd: number | null; chargeRate: number | null; maxAmount: number | null; taxPercent: number | null; hasSlabTerms?: boolean }): Pricing {
  return { figureCd: value.figureCd == null ? "" : String(value.figureCd), chargeRate: value.chargeRate == null ? "" : String(value.chargeRate), maxAmount: value.maxAmount == null ? "" : String(value.maxAmount), taxPercent: value.taxPercent == null ? "" : String(value.taxPercent), hasSlabTerms: value.hasSlabTerms === true };
}

export function SlabChargesModal({ slab, onClose, onSaved, chargesEnabled, termsEnabled }: { slab: LoanSchemeSlab; onClose: () => void; onSaved?: (slabId: number) => void; chargesEnabled: boolean; termsEnabled: boolean }) {
  const t = useTranslations("master.loanRoiSlabs");
  const [charges, setCharges] = useState<ChargeSetup[]>([]);
  const [selected, setSelected] = useState<number[]>([]);
  const [assigned, setAssigned] = useState<number[]>([]);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [saved, setSaved] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [pricing, setPricing] = useState<Record<number, Pricing>>({});
  const [figureOptions, setFigureOptions] = useState<{ value: string; label: string }[]>([]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setBusy(true); setError(""); setLoaded(false);
      try {
        const response = await fetch(`/api/master/loan-roi-slabs/charges?slab_id=${slab.id}`, { cache: "no-store" });
        const payload = await response.json();
        if (!response.ok || !payload.success || !Array.isArray(payload.data)) throw new Error(payload.message || t("slabChargesLoadError"));
        const assignments = payload.data as SlabChargeAssignment[];
        const figures = await fetchApplOptions(16);
        const activeFigures = figures.filter((option) => option.isActive && (option.optCode === 1 || option.optCode === 2)).map((option) => ({ value: String(option.optCode), label: option.optDescription }));
        if (activeFigures.length === 0) throw new Error(t("slabChargesLoadError"));
        const catalog: ChargeSetup[] = [];
        let page = 1, last = 1;
        do {
          const result = await fetchChargeSetups("loan", { isActive: 1, page, perPage: 200 });
          catalog.push(...result.items);
          if (!result.meta && result.items.length === 200) throw new Error(t("slabChargesLoadError"));
          last = result.meta?.lastPage ?? 1;
          page++;
        } while (page <= last);
        const active = new Set(catalog.map((item) => item.chargeId));
        if (assignments.some((item) => !active.has(item.chargeId))) throw new Error(t("slabChargesLoadError"));
        const byCharge = new Map(assignments.map((item) => [item.chargeId, item]));
        const initial: Record<number, Pricing> = {};
        for (const item of catalog) {
          const source = byCharge.get(item.chargeId) ?? item;
          initial[item.chargeId] = toPricing({ ...source, maxAmount: source.maxAmount ?? null });
        }
        if (!cancelled) { const ids = assignments.map((item) => item.chargeId); setSelected(ids); setAssigned(ids); setPricing(initial); setFigureOptions(activeFigures); setCharges(catalog); setLoaded(true); }
      } catch (e) { if (!cancelled) setError(e instanceof Error ? e.message : t("slabChargesLoadError")); }
      finally { if (!cancelled) setBusy(false); }
    }
    void load();
    return () => { cancelled = true; };
  }, [slab.id, t]);

  async function save(action: "add" | "edit") {
    setConfirm(false); setError(""); setSaved(false);
    const chargeIds = action === "add" ? selected.filter((id) => !assigned.includes(id)) : selected;
    if (action === "add" && chargeIds.length === 0) return;
    const terms = termsEnabled ? chargeIds.map((chargeId) => {
      const p = pricing[chargeId];
      return { chargeId, figureCd: Number(p?.figureCd), chargeRate: p?.chargeRate === "" ? NaN : Number(p?.chargeRate), maxAmount: p?.maxAmount === "" ? null : Number(p?.maxAmount), taxPercent: p?.taxPercent === "" ? NaN : Number(p?.taxPercent) };
    }) : undefined;
    if (terms && (terms.some((item) => !slabChargeTermsSchema.safeParse(item).success || !figureOptions.some((option) => option.value === String(item.figureCd))))) { setError(t("slabTermsInvalid")); return; }
    setBusy(true);
    setSaving(true);
    try {
      const response = await fetch("/api/master/loan-roi-slabs/charges", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slabId: slab.id, chargeIds, action, ...(terms ? { terms } : {}) }) });
      const payload = await response.json();
      if (!response.ok || !payload.success) throw new Error(payload.message || t("slabChargesSaveError"));
      setLoaded(false);
      const refresh = await fetch(`/api/master/loan-roi-slabs/charges?slab_id=${slab.id}`, { cache: "no-store" });
      const refreshed = await refresh.json();
      if (!refresh.ok || !refreshed.success || !Array.isArray(refreshed.data)) throw new Error(t("slabChargesRefreshError"));
      const assignments = refreshed.data as SlabChargeAssignment[];
      setSelected(assignments.map((item) => item.chargeId));
      setAssigned(assignments.map((item) => item.chargeId));
      setPricing((previous) => { const next = { ...previous }; for (const item of assignments) next[item.chargeId] = toPricing(item); return next; });
      setLoaded(true); setSaved(true);
      onSaved?.(slab.id);
    } catch (e) { setError(e instanceof Error ? e.message : t("slabChargesSaveError")); }
    finally { setBusy(false); setSaving(false); }
  }
  const canSave = loaded && selected.length <= 200 && (selected.length > 0 || assigned.length > 0);
  return <>
    <Modal
      open
      onClose={onClose}
      title={t("slabChargesTitle")}
      subtitle={`${slab.schemeName} · ${slab.minAmount} – ${slab.maxAmount} · ${slab.roi}% · ${slab.effectFrom}`}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            {t("slabChargesClose")}
          </Button>
          <Button
            type="button"
            loading={saving}
            disabled={busy || !canSave}
            onClick={() =>
              selected.length > 0
                ? void save(assigned.length === 0 ? "add" : "edit")
                : setConfirm(true)
            }
          >
            {t("slabChargesSave")}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {!chargesEnabled ? <Alert tone="warning">{t("slabChargesNotice")}</Alert> : null}
        {error ? <Alert tone="error">{error}</Alert> : null}
        {saved ? <Alert tone="success">{t("slabChargesSaved")}</Alert> : null}
        {!termsEnabled && loaded ? <Alert tone="info">{t("slabTermsPending")}</Alert> : null}
        {busy && !saving ? <p>{t("slabChargesLoading")}</p> : charges.map((charge) => {
          const checked = selected.includes(charge.chargeId);
          const p = pricing[charge.chargeId];
          const change = (key: keyof Pricing, value: string) => setPricing((previous) => ({ ...previous, [charge.chargeId]: { ...previous[charge.chargeId], [key]: value } }));
          return <div key={charge.chargeId} className="space-y-2 rounded-lg border border-border p-3">
            <Checkbox variant="row" label={charge.chargeName} checked={checked} disabled={saving} onChange={(on) => { setSaved(false); setError(""); setSelected((ids) => on ? [...ids, charge.chargeId] : ids.filter((id) => id !== charge.chargeId)); }} />
            {checked && p ? <><p className="text-xs text-muted">{p.hasSlabTerms ? t("slabTermsCustom") : t("slabTermsCatalog")}</p><div className="grid gap-3 sm:grid-cols-2">
              <SelectField label={t("slabFigure")} value={p.figureCd} options={figureOptions} disabled={saving || !termsEnabled} onChange={(v) => change("figureCd", v)} />
              <TextField label={t("slabRate")} type="number" value={p.chargeRate} min={0} step="0.01" disabled={saving || !termsEnabled} onChange={(v) => change("chargeRate", v)} />
              <TextField label={t("slabMax")} type="number" value={p.maxAmount} min={0} step="0.01" disabled={saving || !termsEnabled} onChange={(v) => change("maxAmount", v)} />
              <TextField label={t("slabTax")} type="number" value={p.taxPercent} min={0} max={100} step="0.01" disabled={saving || !termsEnabled} onChange={(v) => change("taxPercent", v)} />
            </div></> : null}
          </div>;
        })}
      </div>
    </Modal>
    <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => save("edit")} actionType="custom" variant="warning" title={t("clearSlabChargesTitle")} description={t("clearSlabChargesDescription")} confirmLabel={t("clearChargesConfirm")} />
  </>;
}
