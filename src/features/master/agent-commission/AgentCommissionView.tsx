"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Pencil, RefreshCw, SlidersHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { PageHeader } from "@/components/shared/PageHeader";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Form";
import { isBffClientError } from "@/lib/client";
import { formatDateDMY } from "@/lib/date-format";
import { useRouter } from "@/i18n/navigation";
import { fetchAgentCommissions } from "./agent-commission-client";
import { fetchApplOptionsBatch, type ApplOption } from "@/features/master/appl-options";
import { getStoredAuthUser } from "@/features/auth/utils/auth-user-storage";
import type { AgentCommission, AgentCommissionList } from "./agent-commission.schema";
import { isWholeCount } from "./agent-commission.schema";

const BASE = "/master/agenttargetandincentive";
const formatNumber = (value: string | null, count = false) => value == null ? "—" : new Intl.NumberFormat("en-IN", { minimumFractionDigits: count && isWholeCount(value) ? 0 : 2, maximumFractionDigits: Math.min(20, Math.max(2, value.split(".")[1]?.length ?? 0)) }).format(Number(value));

export function AgentCommissionView() {
  const t = useTranslations("agentCommission");
  const ux = useTranslations("agentCommissionUi");
  const router = useRouter();
  const search = useSearchParams();
  const params = search.toString();
  const query = search.get("q") ?? "";
  const figure = search.get("figure") ?? "";
  const active = search.get("active") ?? "";
  const applicable = search.get("applicable") ?? "";
  const page = Math.max(1, Number(search.get("page")) || 1);
  const perPage = [25, 50, 100, 200].includes(Number(search.get("per_page"))) ? Number(search.get("per_page")) : 50;
  const filtering = Boolean(query.trim() || figure || active || applicable);
  const [result, setResult] = useState<AgentCommissionList | null>(null);
  const [allRows, setAllRows] = useState<AgentCommission[] | null>(null);
  const [settledKey, setSettledKey] = useState("");
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const [options, setOptions] = useState<ApplOption[]>([]);
  const [optionsError, setOptionsError] = useState("");
  const completeRows = useRef<AgentCommission[] | null>(null);
  const completeScope = useRef("");
  const listPage = filtering ? 1 : page;
  const listSize = filtering ? 200 : perPage;
  const loadKey = `${filtering ? "all" : "page"}:${listPage}:${listSize}:${reload}`;
  const loading = settledKey !== loadKey;
  function change(patch: Record<string, string | null>, resetPage = false) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(patch)) { if (value) next.set(key, value); else next.delete(key); }
    if (resetPage) next.delete("page");
    const suffix = next.toString(); router.replace(suffix ? `${BASE}?${suffix}` : BASE, { scroll: false });
  }
  useEffect(() => {
    const controller = new AbortController();
    void fetchApplOptionsBatch([16], true, controller.signal).then((groups) => { if (!controller.signal.aborted) { setOptionsError(""); setOptions(groups[16] ?? []); } }).catch((err: unknown) => { if (!controller.signal.aborted) { setOptions([]); setOptionsError(isBffClientError(err) ? err.message : t("optionsError")); } });
    return () => controller.abort();
  }, [t]);
  useEffect(() => {
    const controller = new AbortController();
    const user = getStoredAuthUser();
    const scope = user ? JSON.stringify([user.orgId, user.userId, user.branchId, user.roleId, user.roles, user.isAdmin, user.isHead]) : "";
    if (!scope || completeScope.current !== scope) { completeRows.current = null; completeScope.current = scope; }
    if (filtering) {
      void (async () => {
        if (completeRows.current) return completeRows.current;
        const rows: AgentCommission[] = [];
        let next = 1;
        do {
          const response = await fetchAgentCommissions(next, 200, controller.signal);
          if (response.meta.page !== next) throw new Error(t("loadError"));
          rows.push(...response.items);
          if (response.items.length === 0 || next >= response.meta.lastPage) break;
          next += 1;
        } while (!controller.signal.aborted);
        return rows;
      })().then((rows) => { if (!controller.signal.aborted) { completeRows.current = rows; setError(""); setAllRows(rows); } })
        .catch((err: unknown) => { if (!controller.signal.aborted) { setAllRows(null); setError(isBffClientError(err) ? err.message : t("loadError")); } })
        .finally(() => { if (!controller.signal.aborted) setSettledKey(loadKey); });
    } else {
      void fetchAgentCommissions(listPage, listSize, controller.signal).then((data) => { if (!controller.signal.aborted) { completeRows.current = data.meta.page === 1 && data.meta.total === data.items.length ? data.items : null; setError(""); setResult(data); } })
        .catch((err: unknown) => { if (!controller.signal.aborted) { setResult(null); setError(isBffClientError(err) ? err.message : t("loadError")); } })
        .finally(() => { if (!controller.signal.aborted) setSettledKey(loadKey); });
    }
    return () => controller.abort();
  }, [listPage, listSize, filtering, loadKey, t]);
  const matching = useMemo(() => (allRows ?? []).filter((row) => row.comm_purpose.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()) && (!figure || String(row.fig_type_cd ?? "") === figure) && (!active || String(Number(row.is_active)) === active) && (!applicable || (row.is_applicable != null && String(Number(row.is_applicable)) === applicable))), [allRows, query, figure, active, applicable]);
  const total = filtering ? matching.length : result?.meta.total ?? 0;
  const rows = filtering ? matching.slice((page - 1) * perPage, page * perPage) : result?.items ?? [];
  const edit = (id: number) => router.push(`${BASE}/${id}/edit${params ? `?${params}` : ""}`);
  const columns = useMemo<DataTableColumn<AgentCommission>[]>(() => [
    { id: "purpose", header: t("purpose"), cell: (row) => <span className="font-semibold">{row.comm_purpose || "—"}</span> },
    { id: "rate", header: t("rate"), align: "end", className: "tabular-nums", cell: (row) => `${formatNumber(row.commission_rate)}${row.commission_rate != null && row.fig_type_cd === 2 ? "%" : ""}` },
    { id: "figure", header: t("figureType"), cell: (row) => row.fig_type_desc || (row.fig_type_cd == null ? "—" : String(row.fig_type_cd)) },
    { id: "measurement", header: t("measurement"), cell: (row) => row.measurement_desc || (row.measurement_cd == null ? "—" : String(row.measurement_cd)) },
    { id: "target", header: t("target"), align: "end", className: "tabular-nums", cell: (row) => formatNumber(row.business_target, row.measurement_cd === 2) },
    { id: "minimum", header: t("minimum"), align: "end", className: "tabular-nums", cell: (row) => formatNumber(row.min_figure_achive, row.measurement_cd === 2) },
    { id: "applicable", header: t("applicable"), cell: (row) => row.is_applicable == null ? "—" : row.is_applicable ? t("yes") : t("no") },
    { id: "effective", header: t("effectiveFrom"), cell: (row) => formatDateDMY(row.effective_from) },
    { id: "status", header: t("status"), cell: (row) => <Badge caps={false} tone={row.is_active ? "success" : "neutral"}>{row.is_active ? t("active") : t("inactive")}</Badge> },
  ], [t]);
  const reset = () => change({ q: null, figure: null, active: null, applicable: null }, true);
  return <div className="flex min-w-0 flex-col gap-4">
    <PageHeader title={t("title")} description={t("description")} leading={<span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand"><SlidersHorizontal className="h-5 w-5" /></span>} />
    <FilterPanel onReset={filtering ? reset : undefined}>
      <TextField label={ux("search")} value={query} onChange={(value) => change({ q: value }, true)} />
      <SelectField label={t("figureType")} value={figure} onChange={(value) => change({ figure: value }, true)} options={options.map((item) => ({ value: String(item.optCode), label: item.isActive ? item.optDescription : `${item.optDescription} (${t("inactive")})` }))} />
      <SelectField label={t("status")} value={active} onChange={(value) => change({ active: value }, true)} options={[{ value: "1", label: t("active") }, { value: "0", label: t("inactive") }]} />
      <SelectField label={t("applicable")} value={applicable} onChange={(value) => change({ applicable: value }, true)} options={[{ value: "1", label: t("yes") }, { value: "0", label: t("no") }]} />
    </FilterPanel>
    {optionsError && <Alert tone="warning">{optionsError}</Alert>}
    <DataTable title={ux("rules")} description={ux("recordCount", { count: total })} data={rows} columns={columns} getRowKey={(row) => String(row.setup_id)} loading={loading} error={Boolean(error)} errorMessage={error} onRetry={() => { completeRows.current = null; setReload((value) => value + 1); }} emptyTitle={filtering ? ux("noMatches") : t("empty")} emptyAction={filtering ? <Button type="button" variant="secondary" size="sm" onClick={reset}>{ux("reset")}</Button> : undefined} minWidth="1150px" reportStyle
      actions={<Button type="button" variant="secondary" icon={RefreshCw} onClick={() => { completeRows.current = null; setReload((value) => value + 1); }}>{t("refresh")}</Button>}
      rowActions={{ render: (row) => <Button type="button" variant="secondary" size="sm" icon={Pencil} onClick={() => edit(row.setup_id)}>{t("edit")}</Button> }}
      pagination={{ page, pageSize: perPage, total, totalPages: filtering ? Math.max(1, Math.ceil(total / perPage)) : result?.meta.lastPage, pageSizeOptions: [25, 50, 100, 200], onPageChange: (value) => change({ page: String(value) }), onPageSizeChange: (value) => change({ per_page: String(value) }, true) }} />
  </div>;
}
