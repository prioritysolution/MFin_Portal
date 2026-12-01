"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Pencil, Plus, Power } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { SelectField, TextField } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DataTablePagination } from "@/components/shared/DataTable/DataTablePagination";
import { DataTableSkeleton } from "@/components/shared/skeletons/DataTableSkeleton";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { fetchDepositSchemeSetups } from "@/features/master/deposit-schemes/services/deposit-schemes-client";
import type { DepositSchemeSetup } from "@/features/master/deposit-schemes/types/deposit-schemes.types";
import { fetchChargeSetups } from "@/features/master/charges-setup/services/charges-setup-client";
import type { ChargeSetup } from "@/features/master/charges-setup/types/charges-setup.types";
import { FIGURE_PERCENT_OPT_CODE } from "@/features/master/charges-setup/constants";
import { fetchDepositSchemeSlabs } from "../services/deposit-interest-client";
import type { DepositSchemeSlab } from "../types/deposit-interest.types";
import { listAllChargeBands, writeChargeBand, type BandClientError } from "../services/deposit-charge-band-client";
import { bandWriteSchema, type BandRow, type BandWrite } from "../schemas/deposit-charge-band.schema";

type Band = { row: BandRow; assignments: BandRow[] };
type PendingStatus = { band: Band; assignment?: BandRow };

function groupBands(rows: BandRow[]): Band[] {
  const groups = new Map<number, Band>();
  for (const row of rows) {
    const group = groups.get(row.band_id);
    if (
      group &&
      (group.row.revision !== row.revision ||
        group.row.scheme_id !== row.scheme_id ||
        (group.row.slab_id ?? null) !== (row.slab_id ?? null) ||
        group.row.min_amount !== row.min_amount ||
        (group.row.max_amount ?? null) !== (row.max_amount ?? null) ||
        group.row.band_is_active !== row.band_is_active)
    ) {
      throw new Error("Band changed while loading");
    }
    const target = group ?? { row, assignments: [] };
    if (row.charge_id != null) target.assignments.push(row);
    groups.set(row.band_id, target);
  }
  return [...groups.values()];
}

async function loadCatalog() {
  const schemes: DepositSchemeSetup[] = [];
  const slabs: DepositSchemeSlab[] = [];
  const charges: ChargeSetup[] = [];
  for (const active of [1, 0]) {
    let page = 1;
    while (true) {
      const result = await fetchDepositSchemeSetups({ page, perPage: 200, isActive: active });
      schemes.push(...result.items);
      if (!result.meta && result.items.length === 200) throw new Error("Missing scheme pagination");
      if (!result.meta || page >= result.meta.lastPage || !result.items.length) break;
      page++;
    }
  }
  for (const active of [1, 0]) {
    let page = 1;
    while (true) {
      const result = await fetchDepositSchemeSlabs({ page, perPage: 200, isActive: active });
      slabs.push(...result.items);
      if (!result.meta && result.items.length === 200) throw new Error("Missing slab pagination");
      if (!result.meta || page >= result.meta.lastPage || !result.items.length) break;
      page++;
    }
  }
  let page = 1;
  while (true) {
    const result = await fetchChargeSetups("deposit", { page, perPage: 200, isActive: 1 });
    charges.push(...result.items.filter((item) => item.isActive));
    if (!result.meta && result.items.length === 200) throw new Error("Missing charge pagination");
    if (!result.meta || page >= result.meta.lastPage || !result.items.length) break;
    page++;
  }
  return { schemes: [...new Map(schemes.map((item) => [item.id, item])).values()], slabs, charges };
}

export function DepositChargeBandsView({ onOpenSlabs, initialSlabId = null }: { onOpenSlabs: () => void; initialSlabId?: number | null }) {
  const t = useTranslations("master.depositSchemes.chargeBands");
  const common = useTranslations("common");
  const ui = useTranslations("ui");
  const [bands, setBands] = useState<Band[]>([]);
  const [schemes, setSchemes] = useState<DepositSchemeSetup[]>([]);
  const [slabs, setSlabs] = useState<DepositSchemeSlab[]>([]);
  const [charges, setCharges] = useState<ChargeSetup[]>([]);
  const [loading, setLoading] = useState(true);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [error, setError] = useState("");
  const [catalogError, setCatalogError] = useState(false);
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const [schemeFilter, setSchemeFilter] = useState("");
  const [slabFilter, setSlabFilter] = useState(initialSlabId != null ? String(initialSlabId) : "");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [expanded, setExpanded] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Band | null>(null);
  const [scope, setScope] = useState<"savings" | "term">("savings");
  const [schemeId, setSchemeId] = useState("");
  const [slabId, setSlabId] = useState("");
  const [minimum, setMinimum] = useState("");
  const [maximum, setMaximum] = useState("");
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [zeroConfirmed, setZeroConfirmed] = useState(false);
  const [formError, setFormError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [pendingStatus, setPendingStatus] = useState<PendingStatus | null>(null);

  useEffect(() => {
    let cancelled = false;
    setCatalogLoading(true);
    setCatalogError(false);
    loadCatalog()
      .then((data) => {
        if (!cancelled) {
          setSchemes(data.schemes);
          setSlabs(data.slabs);
          setCharges(data.charges);
        }
      })
      .catch(() => {
        if (!cancelled) setCatalogError(true);
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reload]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listAllChargeBands({
      scheme_id: schemeFilter ? Number(schemeFilter) : undefined,
      slab_id: slabFilter ? Number(slabFilter) : undefined,
      is_active: statusFilter === "" ? undefined : (Number(statusFilter) as 0 | 1),
    })
      .then((rows) => {
        if (!cancelled) setBands(groupBands(rows));
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setBands([]);
          setError((err as BandClientError)?.message || t("loadError"));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reload, schemeFilter, slabFilter, statusFilter, t]);

  const eligibleCharges = useMemo(
    () => (scope === "term" ? charges.filter((c) => c.figureCd === FIGURE_PERCENT_OPT_CODE) : charges),
    [scope, charges],
  );
  const filteredSchemes = schemes.filter(
    (item) => item.isActive && item.depositTypeCd === (scope === "savings" ? 1 : 2),
  );
  const slabOptions = slabs.filter((item) => item.isActive && item.schemeId === Number(schemeId));
  const unavailableIds = selectedIds.filter((id) => !eligibleCharges.some((item) => item.chargeId === id));
  const displayed = bands.slice((page - 1) * pageSize, page * pageSize);

  function handleFailure(err: unknown, inForm: boolean) {
    const failure = err as BandClientError;
    const fields = (failure.errors as { fieldErrors?: Record<string, string[]> } | null)?.fieldErrors ?? {};
    if (failure.status === 409) {
      if (fields.min_amount?.includes("overlapping_band")) {
        if (inForm) {
          setFieldErrors({ min_amount: t("overlap") });
          setFormError(t("overlap"));
        } else setError(t("overlap"));
        return;
      }
      const message = fields.charge_id?.includes("too_many_charges") ? t("termLimit") : t("stale");
      if (inForm) {
        setFormError(message);
        setEditing(null);
        setFormOpen(false);
      }
      setError(message);
      setReload((value) => value + 1);
      return;
    }
    if (inForm) {
      const mapped: Record<string, string> = {};
      for (const [key, values] of Object.entries(fields)) {
        const code = values[0];
        mapped[key.startsWith("charge_ids.") ? "charge_ids" : key] =
          code === "ineligible_scope"
            ? t("ineligibleScope")
            : code === "ineligible_charges"
              ? t("ineligibleCharges")
              : code === "slab_not_found" ||
                  code === "scheme_not_found" ||
                  code === "band_not_found" ||
                  code === "assignment_not_found"
                ? t("missingRecord")
                : t("invalidField");
      }
      setFieldErrors(mapped);
      setFormError(
        failure.status === 401
          ? t("signIn")
          : failure.status === 403
            ? t("forbidden")
            : failure.status === 404
              ? t("missingRecord")
              : Object.keys(mapped).length
                ? t("invalid")
                : failure.message || t("saveError"),
      );
    } else {
      setError(
        failure.status === 401
          ? t("signIn")
          : failure.status === 403
            ? t("forbidden")
            : failure.status === 404
              ? t("missingRecord")
              : failure.message || t("saveError"),
      );
    }
  }

  function openAdd() {
    setEditing(null);
    const selectedSlab = slabs.find((item) => String(item.id) === slabFilter && item.isActive);
    setScope(selectedSlab ? "term" : "savings");
    setSchemeId(selectedSlab ? String(selectedSlab.schemeId) : "");
    setSlabId(selectedSlab ? String(selectedSlab.id) : "");
    setMinimum("");
    setMaximum("");
    setSelectedIds([]);
    setZeroConfirmed(false);
    setFormError("");
    setFieldErrors({});
    setFormOpen(true);
  }

  async function openEdit(band: Band) {
    setSaving(true);
    setError("");
    try {
      const latest = groupBands(await listAllChargeBands({ band_id: band.row.band_id }));
      if (latest.length !== 1) throw new Error("Band unavailable");
      const item = latest[0];
      const ids = item.assignments.filter((row) => row.is_active).map((row) => row.charge_id!);
      setEditing(item);
      setScope(item.row.slab_id == null ? "savings" : "term");
      setSchemeId(String(item.row.scheme_id));
      setSlabId(item.row.slab_id == null ? "" : String(item.row.slab_id));
      setMinimum(item.row.min_amount);
      setMaximum(item.row.max_amount ?? "");
      setSelectedIds(ids);
      setZeroConfirmed(false);
      setFormError("");
      setFieldErrors({});
      setFormOpen(true);
    } catch (err) {
      setError((err as BandClientError)?.message || t("loadError"));
    } finally {
      setSaving(false);
    }
  }

  async function save() {
    const proposed = editing
      ? {
          action: "edit" as const,
          band_id: editing.row.band_id,
          revision: editing.row.revision,
          charge_ids: selectedIds,
        }
      : {
          action: "add" as const,
          ...(scope === "savings"
            ? { scheme_id: schemeId ? Number(schemeId) : undefined }
            : { slab_id: slabId ? Number(slabId) : undefined }),
          min_amount: minimum.trim(),
          max_amount: maximum.trim() || null,
          charge_ids: selectedIds,
        };
    const parsed = bandWriteSchema.safeParse(proposed);
    if (!parsed.success) {
      const flattened = parsed.error.flatten().fieldErrors;
      const mapped: Record<string, string> = {};
      for (const [key, msgs] of Object.entries(flattened)) {
        if (msgs && msgs.length > 0) {
          mapped[key] = msgs[0];
        }
      }
      setFieldErrors(mapped);
      setFormError(t("invalid"));
      return;
    }
    if (!selectedIds.length && !zeroConfirmed) {
      setFormError(t("confirmZero"));
      return;
    }
    if (unavailableIds.length) {
      setFormError(t("catalogMismatch"));
      return;
    }
    if (scope === "term" && selectedIds.length > 1) {
      setFormError(t("termLimit"));
      return;
    }
    setSaving(true);
    setFormError("");
    try {
      await writeChargeBand(parsed.data);
      setFormOpen(false);
      setNotice(t("saved"));
      setReload((value) => value + 1);
    } catch (err) {
      handleFailure(err, true);
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(target: PendingStatus) {
    const assignment = target.assignment;
    const input: BandWrite = {
      action: "status",
      band_id: target.band.row.band_id,
      revision: target.band.row.revision,
      ...(assignment?.charge_id ? { charge_id: assignment.charge_id } : {}),
      is_active: assignment ? !assignment.is_active : !target.band.row.band_is_active,
    };
    setSaving(true);
    setError("");
    try {
      await writeChargeBand(input);
      setNotice(t("saved"));
      setReload((value) => value + 1);
    } catch (err) {
      handleFailure(err, false);
    } finally {
      setSaving(false);
      setPendingStatus(null);
    }
  }

  return (
    <div className="space-y-4">
      <Alert tone="info">{t("cutoverNotice")}</Alert>
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      {error ? <Alert tone="error">{error}</Alert> : null}
      {catalogError ? <Alert tone="error">{t("catalogError")}</Alert> : null}
      <FilterPanel
        onReset={() => {
          setSchemeFilter("");
          setSlabFilter("");
          setStatusFilter("");
          setError("");
          setPage(1);
        }}
      >
        <div className="min-w-[12rem] sm:max-w-xs">
          <SelectField
            label={t("scheme")}
            value={schemeFilter}
            onChange={(value) => {
              setSchemeFilter(value);
              setSlabFilter("");
              setError("");
              setPage(1);
            }}
            options={[
              { value: "", label: t("allSchemes") },
              ...schemes.map((item) => ({
                value: String(item.id),
                label: `${item.schemeCode} · ${item.schemeName}`,
              })),
            ]}
            searchPlaceholder={ui("selectSearch")}
            emptyMessage={ui("selectEmpty")}
          />
        </div>
        <div className="min-w-[12rem] sm:max-w-xs">
          <SelectField
            label={t("slab")}
            value={slabFilter}
            onChange={(value) => { setSlabFilter(value); setError(""); setPage(1); }}
            options={[
              { value: "", label: t("all") },
              ...slabs.filter((slab) => !schemeFilter || slab.schemeId === Number(schemeFilter)).map((slab) => ({
                value: String(slab.id),
                label: `${slab.schemeName} · ${slab.minDuration} – ${slab.maxDuration} ${slab.termDesc} · ${slab.roi}%`,
              })),
            ]}
            searchPlaceholder={ui("selectSearch")}
            emptyMessage={ui("selectEmpty")}
          />
        </div>
        <div className="min-w-[10rem] sm:max-w-xs">
          <SelectField
            label={t("status")}
            value={statusFilter}
            onChange={(value) => {
              setStatusFilter(value);
              setError("");
              setPage(1);
            }}
            searchable={false}
            options={[
              { value: "", label: t("all") },
              { value: "1", label: t("active") },
              { value: "0", label: t("inactive") },
            ]}
          />
        </div>
      </FilterPanel>
      <section className="rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)] sm:p-5">
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
          <div>
            <h2 className="font-semibold">{t("title")}</h2>
            <p className="mt-1 text-sm text-muted">{t("description")}</p>
          </div>
          <Button icon={Plus} onClick={openAdd} disabled={catalogLoading || catalogError || saving}>
            {t("add")}
          </Button>
        </div>
        {loading ? (
          <DataTableSkeleton bare columns={4} />
        ) : bands.length === 0 ? (
          <div className="space-y-3 py-5 text-center text-sm text-muted">
            <p>{t("empty")}</p>
            <Button variant="secondary" onClick={onOpenSlabs}>
              {t("openSlabs")}
            </Button>
          </div>
        ) : (
          <>
            <div className="space-y-2">
              {displayed.map((band) => {
                const row = band.row;
                const open = expanded === row.band_id;
                const active = band.assignments.filter((a) => a.is_active).length;
                const slab = slabs.find((item) => item.id === row.slab_id);
                return (
                  <div
                    key={row.band_id}
                    className={`overflow-hidden rounded-xl border ${open ? "border-brand/40" : "border-border"}`}
                  >
                    <div className="flex items-center gap-2 px-2 py-2">
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 items-center gap-3 rounded-lg p-1 text-start hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                        aria-expanded={open}
                        onClick={() => setExpanded(open ? null : row.band_id)}
                      >
                        {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                        <span className="min-w-0 flex-1">
                          <span className="block font-semibold">
                            {row.scheme_name || row.scheme_code || "—"}
                          </span>
                          <span className="block text-xs text-muted">
                            {row.slab_id == null
                              ? t("savings")
                              : slab
                                ? `${t("slab")} #${slab.id} · ${slab.minDuration} – ${slab.maxDuration} ${slab.termDesc} · ${slab.roi}%`
                                : `${t("slab")} #${row.slab_id}`}{" "}
                            · {row.min_amount} – {row.max_amount ?? t("unbounded")}
                          </span>
                        </span>
                        <span className="text-xs text-muted">
                          {t("activeCount", { count: active })}
                        </span>
                        <Badge tone={row.band_is_active ? "success" : "neutral"} caps={false}>
                          {row.band_is_active ? t("active") : t("inactive")}
                        </Badge>
                      </button>
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Pencil}
                        tooltip={t("edit")}
                        disabled={saving || catalogLoading || catalogError}
                        onClick={() => void openEdit(band)}
                      />
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={Power}
                        tooltip={row.band_is_active ? t("deactivate") : t("activate")}
                        disabled={saving}
                        onClick={() => setPendingStatus({ band })}
                      />
                    </div>
                    {open ? (
                      <div className="space-y-2 border-t border-border bg-surface-muted/60 p-4">
                        {band.assignments.length === 0 ? (
                          <p className="text-sm text-muted">{t("zeroHistory")}</p>
                        ) : (
                          band.assignments.map((assignment) => (
                            <div
                              key={assignment.id ?? assignment.charge_id}
                              className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 text-sm last:border-0"
                            >
                              <span>
                                {assignment.charge_name || `#${assignment.charge_id}`} · {assignment.charge_rate ?? "—"}{" "}
                                {assignment.figure_desc ?? ""}
                              </span>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs text-muted">{t("catalogStatus")}</span>
                                <Badge tone={assignment.charge_is_active ? "success" : "neutral"} caps={false}>
                                  {assignment.charge_is_active ? t("active") : t("inactive")}
                                </Badge>
                                <span className="text-xs text-muted">{t("assignmentStatus")}</span>
                                <Badge tone={assignment.is_active ? "success" : "neutral"} caps={false}>
                                  {assignment.is_active ? t("active") : t("inactive")}
                                </Badge>
                                <Button
                                  size="sm"
                                  variant="secondary"
                                  icon={Power}
                                  tooltip={assignment.is_active ? t("deactivate") : t("activate")}
                                  disabled={saving}
                                  onClick={() => setPendingStatus({ band, assignment })}
                                />
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <DataTablePagination
              className="mt-3"
              page={page}
              pageSize={pageSize}
              total={bands.length}
              pageSizeOptions={[20, 50, 100, 200]}
              onPageChange={setPage}
              onPageSizeChange={(value) => {
                setPageSize(value);
                setPage(1);
              }}
            />
          </>
        )}
      </section>
      <Modal
        open={formOpen}
        onClose={() => {
          if (!saving) setFormOpen(false);
        }}
        title={editing ? t("edit") : t("add")}
        size="lg"
        footer={
          <>
            <Button variant="secondary" disabled={saving} onClick={() => setFormOpen(false)}>
              {common("cancel")}
            </Button>
            <Button onClick={() => void save()} loading={saving} disabled={catalogError || catalogLoading}>
              {common("save")}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {formError ? <Alert tone="error">{formError}</Alert> : null}
          {editing ? (
            <>
              <Alert tone="info">{t("immutable")}</Alert>
              <p className="text-sm font-medium">
                {editing.row.scheme_name || editing.row.scheme_code} ·{" "}
                {editing.row.slab_id == null ? t("savings") : `${t("slab")} #${editing.row.slab_id}`}
              </p>
            </>
          ) : (
            <>
              <SelectField
                label={t("scope")}
                value={scope}
                onChange={(value) => {
                  setScope(value as "savings" | "term");
                  setSchemeId("");
                  setSlabId("");
                  setSelectedIds([]);
                  setZeroConfirmed(false);
                }}
                options={[
                  { value: "savings", label: t("savings") },
                  { value: "term", label: t("term") },
                ]}
                searchable={false}
              />
              <SelectField
                label={t("scheme")}
                required
                value={schemeId}
                onChange={(value) => {
                  setSchemeId(value);
                  setSlabId("");
                  setZeroConfirmed(false);
                  setFieldErrors({});
                }}
                options={filteredSchemes.map((item) => ({
                  value: String(item.id),
                  label: `${item.schemeCode} · ${item.schemeName}`,
                }))}
                error={fieldErrors.scheme_id}
                searchPlaceholder={ui("selectSearch")}
                emptyMessage={ui("selectEmpty")}
              />
              {scope === "term" ? (
                <SelectField
                  label={t("slab")}
                  required
                  value={slabId}
                  onChange={(value) => {
                    setSlabId(value);
                    setZeroConfirmed(false);
                    setFieldErrors({});
                  }}
                  options={slabOptions.map((item) => ({
                    value: String(item.id),
                    label: `${item.minDuration} – ${item.maxDuration} ${item.termDesc} · ${item.roi}% · ${item.effectFrm} – ${item.effectUpto || "…"}`,
                  }))}
                  error={fieldErrors.slab_id}
                  searchPlaceholder={ui("selectSearch")}
                  emptyMessage={ui("selectEmpty")}
                />
              ) : null}
            </>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label={t("minimum")}
              required
              value={minimum}
              onChange={(value) => {
                setMinimum(value);
                setZeroConfirmed(false);
                setFieldErrors({});
              }}
              inputMode="decimal"
              disabled={Boolean(editing)}
              error={fieldErrors.min_amount}
            />
            <TextField
              label={t("maximum")}
              value={maximum}
              onChange={(value) => {
                setMaximum(value);
                setZeroConfirmed(false);
                setFieldErrors({});
              }}
              inputMode="decimal"
              disabled={Boolean(editing)}
              error={fieldErrors.max_amount}
              hint={t("unboundedHint")}
            />
          </div>
          <div>
            <p className="mb-2 text-xs font-semibold text-slate-600">{t("charges")}</p>
            <p className="mb-2 text-xs text-muted">{scope === "term" ? t("termHint") : t("emptyHint")}</p>
            {fieldErrors.charge_ids ? (
              <p className="text-xs text-rose-600" role="alert">
                {fieldErrors.charge_ids}
              </p>
            ) : null}
            <div className="max-h-56 space-y-2 overflow-y-auto rounded-xl border border-border p-3">
              {unavailableIds.map((id) => (
                <Checkbox
                  key={`unavailable-${id}`}
                  variant="row"
                  label={`${t("unavailableCharge")} #${id}`}
                  checked
                  onChange={(checked) => {
                    setZeroConfirmed(false);
                    if (!checked) setSelectedIds((current) => current.filter((item) => item !== id));
                  }}
                />
              ))}
              {eligibleCharges.length ? (
                eligibleCharges.map((item) => (
                  <Checkbox
                    key={item.chargeId}
                    variant="row"
                    label={`${item.chargeName} (${item.chargeRate ?? "—"}${item.figureCd === FIGURE_PERCENT_OPT_CODE ? "%" : ""})`}
                    checked={selectedIds.includes(item.chargeId)}
                    onChange={(checked) => {
                      setZeroConfirmed(false);
                      setSelectedIds((current) =>
                        checked
                          ? scope === "term"
                            ? [item.chargeId]
                            : [...new Set([...current, item.chargeId])]
                          : current.filter((id) => id !== item.chargeId),
                      );
                    }}
                  />
                ))
              ) : (
                <p className="text-sm text-muted">{t("noCharges")}</p>
              )}
            </div>
          </div>
          {selectedIds.length === 0 ? (
            <Checkbox label={t("confirmZero")} checked={zeroConfirmed} onChange={setZeroConfirmed} />
          ) : null}
        </div>
      </Modal>
      <ConfirmDialog
        open={Boolean(pendingStatus)}
        onClose={() => setPendingStatus(null)}
        onConfirm={async () => {
          if (pendingStatus) await toggleStatus(pendingStatus);
        }}
        actionType={
          (pendingStatus?.assignment ? pendingStatus.assignment.is_active : pendingStatus?.band.row.band_is_active)
            ? "deactivate"
            : "activate"
        }
        itemName={pendingStatus?.assignment?.charge_name || pendingStatus?.band.row.scheme_name || undefined}
      />
    </div>
  );
}
