"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronDown, ChevronRight, Pencil } from "lucide-react";
import { DataTablePagination } from "@/components/shared/DataTable/DataTablePagination";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { DataTableSkeleton } from "@/components/shared/skeletons/DataTableSkeleton";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { FIGURE_PERCENT_OPT_CODE } from "@/features/master/charges-setup/constants";
import { fetchChargeSetups } from "@/features/master/charges-setup/services/charges-setup-client";
import type { ChargeSetup } from "@/features/master/charges-setup/types/charges-setup.types";
import { fetchApplOptions } from "@/features/master/appl-options/services/appl-options-client";
import type { SlabChargeAssignment } from "../services/slab-charges.service";
import type { LoanSchemeSlab, PaginationMeta } from "../types/loan-roi-slabs.types";

const EMPTY = "—";
const PREFETCH_CONCURRENCY = 5;

type SlabChargeCacheEntry = {
  status: "loading" | "ready" | "error";
  items: SlabChargeAssignment[];
  error?: string;
};

type SchemeSlabGroup = {
  schemeId: number;
  schemeName: string;
  schemeCode: string;
  slabs: LoanSchemeSlab[];
};

type LoanSlabChargesTableProps = {
  items: LoanSchemeSlab[];
  meta: PaginationMeta | null;
  page: number;
  pageSize: number;
  loading: boolean;
  error: boolean;
  errorMessage?: string;
  chargesEnabled: boolean;
  refreshTarget?: { slabId: number; seq: number } | null;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onManageCharges: (slab: LoanSchemeSlab) => void;
};

function groupByScheme(items: LoanSchemeSlab[]): SchemeSlabGroup[] {
  const groups = new Map<number, SchemeSlabGroup>();
  for (const slab of items) {
    const existing = groups.get(slab.schemeId);
    if (existing) {
      existing.slabs.push(slab);
      continue;
    }
    groups.set(slab.schemeId, {
      schemeId: slab.schemeId,
      schemeName: slab.schemeName,
      schemeCode: slab.schemeCode,
      slabs: [slab],
    });
  }
  return [...groups.values()];
}

function formatWhole(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(value);
}

function formatDecimal(value: number, locale: string, digits: number): string {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

function formatIsoDate(value: string, locale: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date);
}

function formatRate(
  row: SlabChargeAssignment,
  numberFormat: Intl.NumberFormat,
): string {
  if (row.chargeRate == null) return EMPTY;
  const formatted = numberFormat.format(row.chargeRate);
  return row.figureCd === FIGURE_PERCENT_OPT_CODE ? `${formatted}%` : formatted;
}

export function LoanSlabChargesTable({
  items,
  meta,
  page,
  pageSize,
  loading,
  error,
  errorMessage,
  chargesEnabled,
  refreshTarget = null,
  onRetry,
  onPageChange,
  onPageSizeChange,
  onManageCharges,
}: LoanSlabChargesTableProps) {
  const t = useTranslations("master.loanRoiSlabs");
  const locale = useLocale();
  const [openSchemeId, setOpenSchemeId] = useState<number | null>(null);
  const [slabOpenMap, setSlabOpenMap] = useState<Record<number, boolean>>({});
  const [chargeMap, setChargeMap] = useState<Map<number, ChargeSetup>>(new Map());
  const [figureMap, setFigureMap] = useState<Map<number, string>>(new Map());
  const [slabCharges, setSlabCharges] = useState<Record<number, SlabChargeCacheEntry>>({});
  const inFlightRef = useRef<Set<number>>(new Set());
  const slabChargesRef = useRef(slabCharges);
  useEffect(() => {
    slabChargesRef.current = slabCharges;
  }, [slabCharges]);

  const groups = useMemo(() => groupByScheme(items), [items]);
  const numberFormat = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }),
    [locale],
  );

  useEffect(() => {
    if (!chargesEnabled) return;
    let cancelled = false;
    async function loadCatalog() {
      try {
        const [figures, firstPage] = await Promise.all([
          fetchApplOptions(16),
          fetchChargeSetups("loan", { isActive: 1, page: 1, perPage: 200 }),
        ]);
        const catalog: ChargeSetup[] = [...firstPage.items];
        const lastPage = firstPage.meta?.lastPage ?? 1;
        for (let p = 2; p <= lastPage; p += 1) {
          const next = await fetchChargeSetups("loan", { isActive: 1, page: p, perPage: 200 });
          catalog.push(...next.items);
        }
        if (cancelled) return;
        setChargeMap(new Map(catalog.map((item) => [item.chargeId, item])));
        setFigureMap(
          new Map(
            figures
              .filter((option) => option.isActive)
              .map((option) => [option.optCode, option.optDescription]),
          ),
        );
      } catch {
        // Catalog fallback is best-effort; assigned charge IDs still render cleanly.
      }
    }
    void loadCatalog();
    return () => {
      cancelled = true;
    };
  }, [chargesEnabled]);

  const fetchOneSlabCharges = useCallback(
    async (slabId: number, force = false) => {
      if (!chargesEnabled) return;
      const existing = slabChargesRef.current[slabId];
      if (!force && (inFlightRef.current.has(slabId) || existing?.status === "ready")) {
        return;
      }
      inFlightRef.current.add(slabId);
      setSlabCharges((current) => ({
        ...current,
        [slabId]: {
          status: "loading",
          items: current[slabId]?.items ?? [],
        },
      }));
      try {
        const response = await fetch(`/api/master/loan-roi-slabs/charges?slab_id=${slabId}`, {
          cache: "no-store",
        });
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.success || !Array.isArray(payload.data)) {
          throw new Error(payload?.message || t("slabChargesLoadError"));
        }
        setSlabCharges((current) => ({
          ...current,
          [slabId]: {
            status: "ready",
            items: payload.data as SlabChargeAssignment[],
          },
        }));
      } catch (err) {
        setSlabCharges((current) => ({
          ...current,
          [slabId]: {
            status: "error",
            items: current[slabId]?.items ?? [],
            error: err instanceof Error ? err.message : t("slabChargesLoadError"),
          },
        }));
      } finally {
        inFlightRef.current.delete(slabId);
      }
    },
    [chargesEnabled, t],
  );

  useEffect(() => {
    if (!chargesEnabled || items.length === 0) return;
    let cancelled = false;
    const missing = items
      .map((slab) => slab.id)
      .filter((id) => !slabChargesRef.current[id]);
    if (missing.length === 0) return;

    async function prefetch() {
      for (let i = 0; i < missing.length && !cancelled; i += PREFETCH_CONCURRENCY) {
        const chunk = missing.slice(i, i + PREFETCH_CONCURRENCY);
        await Promise.all(chunk.map((id) => fetchOneSlabCharges(id)));
      }
    }
    void prefetch();
    return () => {
      cancelled = true;
    };
  }, [chargesEnabled, fetchOneSlabCharges, items]);

  useEffect(() => {
    if (!chargesEnabled || !refreshTarget) return;
    void fetchOneSlabCharges(refreshTarget.slabId, true);
  }, [chargesEnabled, fetchOneSlabCharges, refreshTarget]);

  const isBusy =
    loading ||
    Object.values(slabCharges).some((entry) => entry.status === "loading");

  const cardClass =
    "min-h-[440px] flex flex-col justify-between rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)] sm:p-5";

  const progressBar = (
    <div
      className={`relative -mx-4 -mt-2 mb-3 h-0.5 overflow-hidden bg-slate-100 transition-opacity duration-200 sm:-mx-5 ${
        isBusy ? "opacity-100" : "pointer-events-none opacity-0"
      }`}
      aria-hidden="true"
    >
      <div className="animate-table-progress h-full w-1/3 rounded-full bg-brand" />
    </div>
  );

  const heading = (
    <div className="mb-4 flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h2 className="text-base font-semibold text-foreground">{t("slabChargesTab")}</h2>
      </div>
    </div>
  );

  if (loading && items.length === 0) {
    return (
      <section className={`relative ${cardClass}`} aria-busy="true">
        <div>
          {progressBar}
          {heading}
          <DataTableSkeleton bare columns={4} />
        </div>
      </section>
    );
  }

  if (error && items.length === 0) {
    return (
      <section className={cardClass}>
        {heading}
        <div className="flex flex-1 items-center justify-center py-8">
          <ErrorState
            title={t("loadErrorTitle")}
            message={errorMessage}
            onRetry={onRetry}
          />
        </div>
      </section>
    );
  }

  if (groups.length === 0) {
    return (
      <section className={cardClass}>
        {heading}
        <div className="flex flex-1 items-center justify-center py-8">
          <EmptyState title={t("emptyTitle")} message={t("emptyMessage")} />
        </div>
        <DataTablePagination
          className="mt-3"
          page={page}
          pageSize={pageSize}
          total={meta?.total ?? items.length}
          totalPages={meta?.lastPage}
          pageSizeOptions={[20, 50, 100, 200]}
          onPageChange={onPageChange}
          onPageSizeChange={onPageSizeChange}
        />
      </section>
    );
  }

  return (
    <section className={`relative ${cardClass}`} aria-busy={isBusy || undefined}>
      {progressBar}
      {heading}
      <div
        className="scrollbar-thin min-h-0 flex-1 space-y-2 overflow-y-auto"
        style={{ maxHeight: "50dvh", scrollbarGutter: "stable" }}
      >
        {groups.map((group) => {
          const schemeOpen = openSchemeId === group.schemeId;
          const allReady = group.slabs.every(
            (slab) => slabCharges[slab.id]?.status === "ready",
          );
          const totalCharges = group.slabs.reduce(
            (sum, slab) => sum + (slabCharges[slab.id]?.items.length ?? 0),
            0,
          );
          const schemeSummary =
            chargesEnabled && allReady
              ? t("slabChargesSchemeSummary", {
                  slabs: group.slabs.length,
                  charges: totalCharges,
                })
              : t("slabChargesSlabCount", { slabs: group.slabs.length });

          return (
            <div
              key={group.schemeId}
              className={`overflow-hidden rounded-xl border transition-colors duration-200 motion-reduce:transition-none ${
                schemeOpen ? "border-brand/40" : "border-border"
              }`}
            >
              <div
                className={`flex items-center gap-2 px-2 py-1.5 ${
                  schemeOpen ? "bg-surface-muted/80" : ""
                }`}
              >
                <button
                  type="button"
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-lg px-1 py-1.5 text-start transition-colors duration-200 hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 motion-reduce:transition-none"
                  aria-expanded={schemeOpen}
                  onClick={() => setOpenSchemeId(schemeOpen ? null : group.schemeId)}
                >
                  {schemeOpen ? (
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted" />
                  ) : (
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                  )}
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-foreground">
                      {group.schemeName || EMPTY}
                    </span>
                    {group.schemeCode ? (
                      <span className="block font-mono text-xs text-muted">
                        {group.schemeCode}
                      </span>
                    ) : null}
                  </span>
                  <span className="ms-auto shrink-0 whitespace-nowrap text-xs font-medium text-foreground">
                    <span className="sr-only">
                      {schemeOpen ? t("slabChargesCollapse") : t("slabChargesExpand")}
                    </span>
                    {schemeSummary}
                  </span>
                </button>
              </div>

              {schemeOpen ? (
                <div className="space-y-2 border-t border-border bg-surface-muted/40 p-3">
                  {group.slabs.map((slab) => {
                    const entry = slabCharges[slab.id];
                    const hasExplicitToggle = Object.prototype.hasOwnProperty.call(
                      slabOpenMap,
                      slab.id,
                    );
                    const slabOpen = hasExplicitToggle
                      ? Boolean(slabOpenMap[slab.id])
                      : Boolean(entry?.status === "ready" && entry.items.length > 0);
                    const durationText = slab.repayScheduleDesc
                      ? `${formatWhole(slab.maxDuration, locale)} ${slab.repayScheduleDesc}`
                      : formatWhole(slab.maxDuration, locale);
                    const slabSubtitle = [
                      durationText,
                      slab.effectFrom ? formatIsoDate(slab.effectFrom, locale) : "",
                    ]
                      .filter(Boolean)
                      .join(" · ");

                    return (
                      <div
                        key={slab.id}
                        className={`overflow-hidden rounded-lg border bg-surface transition-colors duration-200 motion-reduce:transition-none ${
                          slabOpen ? "border-brand/35" : "border-border"
                        }`}
                      >
                        <div
                          className={`flex items-center gap-2 px-2 py-1.5 ${
                            slabOpen ? "bg-surface-muted/60" : ""
                          }`}
                        >
                          <button
                            type="button"
                            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-md px-1 py-1 text-start transition-colors duration-200 hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 motion-reduce:transition-none"
                            aria-expanded={slabOpen}
                            onClick={() => {
                              const nextOpen = !slabOpen;
                              setSlabOpenMap((current) => ({
                                ...current,
                                [slab.id]: nextOpen,
                              }));
                              if (nextOpen && chargesEnabled && !entry) {
                                void fetchOneSlabCharges(slab.id);
                              }
                            }}
                          >
                            {slabOpen ? (
                              <ChevronDown className="h-4 w-4 shrink-0 text-muted" />
                            ) : (
                              <ChevronRight className="h-4 w-4 shrink-0 text-muted" />
                            )}
                            <span className="min-w-0">
                              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-semibold text-foreground">
                                  {formatWhole(slab.minAmount, locale)} –{" "}
                                  {formatWhole(slab.maxAmount, locale)}
                                </span>
                                <span className="text-sm font-bold text-foreground">
                                  · {formatDecimal(slab.roi, locale, 2)}%
                                </span>
                                <Badge tone={slab.isActive ? "success" : "neutral"} caps>
                                  {slab.isActive ? t("statusActive") : t("statusInactive")}
                                </Badge>
                              </span>
                              {slabSubtitle ? (
                                <span className="block font-mono text-xs text-muted">
                                  {slabSubtitle}
                                </span>
                              ) : null}
                            </span>
                            <span className="ms-auto shrink-0 whitespace-nowrap text-xs font-medium text-foreground">
                              {!chargesEnabled
                                ? ""
                                : entry?.status === "ready"
                                  ? t("slabChargesSummary", { count: entry.items.length })
                                  : entry?.status === "error"
                                    ? EMPTY
                                    : t("slabChargesLoading")}
                            </span>
                          </button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            icon={Pencil}
                            tooltip={t("slabChargesTitle")}
                            onClick={() => onManageCharges(slab)}
                          />
                        </div>

                        {slabOpen ? (
                          <div className="border-t border-border bg-surface-muted/30 px-3 py-2.5">
                            {!chargesEnabled ? (
                              <p className="text-sm text-muted">{t("slabChargesNotice")}</p>
                            ) : !entry || entry.status === "loading" ? (
                              <DataTableSkeleton bare columns={5} rows={2} />
                            ) : entry.status === "error" ? (
                              <ErrorState
                                title={t("slabChargesLoadError")}
                                message={entry.error}
                                onRetry={() => void fetchOneSlabCharges(slab.id, true)}
                              />
                            ) : entry.items.length === 0 ? (
                              <div className="flex flex-wrap items-center justify-between gap-2 py-1 text-sm text-muted">
                                <span>{t("slabChargesEmpty")}</span>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  icon={Pencil}
                                  onClick={() => onManageCharges(slab)}
                                >
                                  {t("slabChargesTitle")}
                                </Button>
                              </div>
                            ) : (
                              <div className="table-scroll">
                                <table className="w-full min-w-[640px] text-left text-sm">
                                  <caption className="sr-only">
                                    {`${group.schemeName} ${formatWhole(slab.minAmount, locale)}–${formatWhole(slab.maxAmount, locale)}`}
                                  </caption>
                                  <thead>
                                    <tr className="whitespace-nowrap border-b border-border text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-soft">
                                      <th className="pb-2 pe-3">{t("slabChargesChargeCol")}</th>
                                      <th className="pb-2 pe-3">{t("slabRate")}</th>
                                      <th className="pb-2 pe-3">{t("slabFigure")}</th>
                                      <th className="pb-2 pe-3">{t("slabMax")}</th>
                                      <th className="pb-2 pe-3">{t("slabTax")}</th>
                                      <th className="pb-2">{t("slabChargesPricingCol")}</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {entry.items.map((charge) => {
                                      const name =
                                        charge.chargeName ||
                                        chargeMap.get(charge.chargeId)?.chargeName ||
                                        `#${charge.chargeId}`;
                                      const figure =
                                        charge.figureDesc ||
                                        (charge.figureCd != null
                                          ? figureMap.get(charge.figureCd)
                                          : undefined) ||
                                        EMPTY;
                                      return (
                                        <tr
                                          key={charge.chargeId}
                                          className="border-b border-border/70 last:border-0"
                                        >
                                          <td className="whitespace-nowrap py-2 pe-3 font-medium text-foreground">
                                            {name}
                                          </td>
                                          <td className="whitespace-nowrap py-2 pe-3 text-foreground">
                                            {formatRate(charge, numberFormat)}
                                          </td>
                                          <td className="whitespace-nowrap py-2 pe-3 text-foreground">
                                            {figure}
                                          </td>
                                          <td className="whitespace-nowrap py-2 pe-3 text-foreground">
                                            {charge.maxAmount == null
                                              ? EMPTY
                                              : numberFormat.format(charge.maxAmount)}
                                          </td>
                                          <td className="whitespace-nowrap py-2 pe-3 text-foreground">
                                            {charge.taxPercent == null
                                              ? EMPTY
                                              : `${numberFormat.format(charge.taxPercent)}%`}
                                          </td>
                                          <td className="whitespace-nowrap py-2 text-xs text-muted">
                                            {charge.hasSlabTerms
                                              ? t("slabTermsCustom")
                                              : t("slabTermsCatalog")}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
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
        total={meta?.total ?? items.length}
        totalPages={meta?.lastPage}
        pageSizeOptions={[20, 50, 100, 200]}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />
    </section>
  );
}
