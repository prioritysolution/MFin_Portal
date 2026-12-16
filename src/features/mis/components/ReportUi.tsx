"use client";

import { useState, type ReactNode } from "react";
import { ChevronDown, FileBarChart2, Info, SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";

export function ReportHeader({ title, description }: { title: string; description?: string }) {
  return <header className="flex min-w-0 items-start gap-3 px-1 py-1"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand"><FileBarChart2 className="h-4 w-4" aria-hidden="true" /></span><div className="min-w-0"><h1 className="break-words text-lg font-semibold text-foreground sm:text-xl">{title}</h1>{description && <p className="mt-0.5 text-sm text-muted">{description}</p>}</div></header>;
}

export function ReportInfo({ children }: { children: ReactNode }) {
  return <Alert tone="info" className="!rounded-lg !px-3 !py-2"><div className="flex items-start gap-2"><Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span className="min-w-0 text-xs leading-5 sm:text-sm">{children}</span></div></Alert>;
}

export function ReportFilters({ children, onReset, activeCount }: { children: ReactNode; onReset: () => void; activeCount: number }) {
  const [expanded, setExpanded] = useState(true);
  const t = useTranslations("reportUi");
  return <section className="min-w-0 rounded-[var(--radius-card)] border border-border bg-surface p-3 shadow-[var(--shadow-card)] sm:p-4"><div className="mb-3 flex items-center justify-between gap-2 sm:hidden"><h2 className="flex items-center gap-2 text-sm font-semibold text-foreground"><SlidersHorizontal className="h-4 w-4 text-brand" aria-hidden="true" />{t("filters")}{activeCount > 0 && <span className="rounded-full bg-surface-muted px-2 py-0.5 text-xs text-muted">{activeCount}</span>}</h2><button type="button" aria-expanded={expanded} aria-controls="report-filters" className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-muted" onClick={() => setExpanded((value) => !value)}>{expanded ? t("collapse") : t("expand")}<ChevronDown className={`h-4 w-4 ${expanded ? "rotate-180" : ""}`} aria-hidden="true" /></button></div><div id="report-filters" className={expanded ? "block" : "hidden sm:block"}><FilterPanel onReset={onReset} className="!border-0 !p-0 !shadow-none">{children}</FilterPanel></div></section>;
}

export function ReportResults({ title, total, actions, children, loaded, pageSize, onPageSizeChange, hasMore, loading, onLoadMore, visiblePage, onPrevious, onNext }: { title: string; total: number | null; actions: ReactNode; children: ReactNode; loaded: number; pageSize: number; onPageSizeChange: (value: number) => void; hasMore: boolean; loading: boolean; onLoadMore: () => void; visiblePage: number; onPrevious: () => void; onNext: () => void }) {
  const t = useTranslations("reportUi");
  const common = useTranslations("common");
  const from = loaded ? (visiblePage - 1) * pageSize + 1 : 0;
  const to = Math.min(visiblePage * pageSize, loaded);
  const canNext = visiblePage * pageSize < loaded || hasMore;
  return <section className="min-w-0 rounded-xl border border-border bg-surface p-3 sm:p-4"><div className="flex min-w-0 flex-wrap items-center justify-between gap-3 border-b border-border pb-3"><div className="min-w-0"><h2 className="text-sm font-semibold text-foreground">{title}</h2><p className="mt-1 text-xs text-muted" aria-live="polite">{total == null ? t("loadedOnly", { count: loaded }) : t("matching", { count: total })}</p></div><div className="flex min-w-0 flex-wrap items-end gap-2">{actions}</div></div><div className="mt-3 min-w-0">{children}</div><div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs text-muted"><span aria-live="polite">{total == null ? t("loadedOnly", { count: loaded }) : t("showing", { from, to, total })}</span><div className="flex flex-wrap items-center gap-2"><label className="flex items-center gap-2"><span>{t("rowsPerPage")}</span><Select size="sm" className="w-20" aria-label={t("rowsPerPage")} value={String(pageSize)} onChange={(value) => onPageSizeChange(Number(value))} options={[10,25,50,100].map((value) => ({ value: String(value), label: String(value) }))} clearable={false} searchable={false} /></label>{(visiblePage > 1 || canNext) && <><Button type="button" variant="secondary" size="sm" disabled={loading || visiblePage <= 1} onClick={onPrevious}>{common("previous")}</Button><span>{t("page", { page: visiblePage })}</span><Button type="button" variant="secondary" size="sm" disabled={loading || !canNext} onClick={onNext}>{common("next")}</Button></>}{hasMore && <Button type="button" variant="secondary" size="sm" disabled={loading} onClick={onLoadMore}>{t("loadMore")}</Button>}</div></div></section>;
}
