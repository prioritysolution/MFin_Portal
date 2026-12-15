"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { Banknote, Landmark, RefreshCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionTabs } from "@/components/shared/SectionTabs";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { DateField, DateRangeField, SelectField, TextField } from "@/components/ui/Form";
import { useBusinessDay } from "@/features/auth/hooks/useBusinessDay";
import { fetchApplOptions } from "@/features/master/appl-options";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import { useDebouncedValue } from "@/hooks";
import { bffGet, bffMutate, isBffClientError } from "@/lib/client";
import { apiDateToIso, formatDateDMY } from "@/lib/date-format";
import type { PayoutList, PayoutRow } from "./payout.types";

const ConfirmDialog = dynamic(() => import("@/components/shared/ConfirmDialog").then((m) => m.ConfirmDialog), { ssr: false });
const path = "/api/deposits/interest-payout";
type Filters = { keyword: string; branch: string; product: string; status: string; from: string; to: string; paidFrom: string; paidTo: string };
const empty: Filters = { keyword: "", branch: "", product: "", status: "0", from: "", to: "", paidFrom: "", paidTo: "" };

export function InterestPayoutView({ canPickBranch }: { canPickBranch: boolean }) {
  const t = useTranslations("deposits.interestPayout");
  const format = useFormatter();
  const { businessDate } = useBusinessDay();
  const [mode, setMode] = useState<"1" | "4">("1");
  const [filters, setFilters] = useState<Filters>(empty);
  const [applied, setApplied] = useState<Filters>(empty);
  const debouncedKeyword = useDebouncedValue(filters.keyword);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(50);
  const [data, setData] = useState<PayoutList | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [branches, setBranches] = useState<{ value: string; label: string }[]>([]);
  const [products, setProducts] = useState<{ value: string; label: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reload, setReload] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [posting, setPosting] = useState(false);
  const [paidDate, setPaidDate] = useState("");
  const postingRef = useRef(false);
  const money = (n: number | string) => format.number(Number(n), { style: "currency", currency: "INR" });

  useEffect(() => {
    if (debouncedKeyword !== filters.keyword || debouncedKeyword === applied.keyword) return;
    setPage(1);
    setApplied((current) => ({ ...current, keyword: debouncedKeyword }));
  }, [debouncedKeyword, filters.keyword, applied.keyword]);

  function updateFilter(change: Partial<Omit<Filters, "keyword">>) {
    setFilters((current) => ({ ...current, ...change }));
    setApplied((current) => ({ ...current, ...change }));
    setPage(1);
    setSelected([]);
  }

  useEffect(() => {
    const controller = new AbortController();
    if (canPickBranch) void fetchBranchList({ page: 1, perPage: 200, isActive: 1 }, controller.signal)
      .then((r) => setBranches(r.items.map((b) => ({ value: String(b.branchId), label: `${b.branchCode} · ${b.branchName}` }))))
      .catch(() => undefined);
    void fetchApplOptions(6, false, controller.signal).then((options) => setProducts(options.filter((o) => o.isActive)
      .map((o) => ({ value: String(o.optCode), label: o.optDescription })))).catch(() => undefined);
    return () => controller.abort();
  }, [canPickBranch]);

  useEffect(() => {
    const controller = new AbortController();
    const params = new URLSearchParams({ tab_mode_cd: mode, page: String(page), per_page: String(perPage) });
    const values = { keyword: applied.keyword.trim(), branch_id: applied.branch, prod_type_cd: applied.product,
      is_paid: applied.status === "all" ? "" : applied.status, from_date: applied.from, to_date: applied.to, paid_from_date: applied.paidFrom, paid_to_date: applied.paidTo };
    Object.entries(values).forEach(([key, value]) => { if (value) params.set(key, value); });
    setLoading(true); setError(""); setSelected([]);
    void bffGet<PayoutList>(`${path}?${params}`, { signal: controller.signal, dedupeKey: `deposit-payout:${params}`, scope: "auth", ttlMs: 0 })
      .then((result) => { if (!controller.signal.aborted) setData(result); })
      .catch((err: unknown) => { if (!controller.signal.aborted) { setData(null); setError(isBffClientError(err) ? err.message : t("loadError")); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [applied, mode, page, perPage, reload, t]);

  const columns = useMemo<DataTableColumn<PayoutRow>[]>(() => [
    { id: "select", header: t("select"), cell: (row) => <Checkbox label="" aria-label={`${t("select")} ${row.accountNo} ${row.dueDate}`} checked={selected.includes(row.payoutId)} disabled={!row.payable || row.statusCode === 1 || loading || posting || filters.keyword !== applied.keyword} onChange={(checked) => setSelected((v) => checked ? [...v, row.payoutId] : v.filter((id) => id !== row.payoutId))} /> },
    { id: "account", header: t("account"), cell: (row) => <div><div className="font-semibold">{row.accountNo || `#${row.accountId}`}</div><div className="text-xs text-muted">{row.holderName} · {row.schemeName}</div></div> },
    { id: "principal", header: t("principal"), align: "end", cell: (row) => row.principal == null ? "—" : money(row.principal) },
    { id: "due", header: t("dueDate"), cell: (row) => formatDateDMY(row.dueDate) },
    { id: "amount", header: t("amount"), align: "end", cell: (row) => money(row.amount) },
    { id: "paid", header: t("paidDate"), cell: (row) => <div>{formatDateDMY(row.paidDate)}<div className="text-xs text-muted">{formatDateDMY(row.paidAt)}</div></div> },
    { id: "renewal", header: t("renewalDate"), cell: (row) => formatDateDMY(row.renewalDate) },
    { id: "sb", header: t("savingsAccount"), cell: (row) => row.savingsAccount || "—" },
    { id: "status", header: t("status"), cell: (row) => <div>{row.status || "—"}<div className="text-xs text-muted">{row.voucherNo || ""}</div></div> },
  ], [selected, loading, posting, filters.keyword, applied.keyword, t, format]);

  async function pay() {
    if (postingRef.current || !selected.length) return;
    postingRef.current = true; setPosting(true); setError("");
    try {
      const ordered = (data?.items ?? []).filter((row) => selected.includes(row.payoutId)).sort((a, b) =>
        (apiDateToIso(a.dueDate) ?? "").localeCompare(apiDateToIso(b.dueDate) ?? "") || a.payoutId - b.payoutId);
      const result = await bffMutate<{ message: string }>(path, { payoutIds: ordered.map((row) => row.payoutId), paymentMode: Number(mode), paidDate: paidDate || undefined }, { timeoutMs: false, invalidateKeys: ["deposit-payout:*"] });
      setNotice(result.message); setConfirm(false); setSelected([]); setReload((v) => v + 1);
    } catch (err) {
      setConfirm(false); setSelected([]); setReload((v) => v + 1);
      setNotice(isBffClientError(err) && err.status < 500 ? err.message : t("verifyResult"));
    } finally { postingRef.current = false; setPosting(false); }
  }
  const selectedRows = data?.items.filter((row) => selected.includes(row.payoutId)) ?? [];

  return <div className="flex min-w-0 flex-col gap-4">
    <PageHeader title={t("title")} description={t("description")} />
    <SectionTabs label={t("mode")} activeId={mode} onChange={(v) => { setMode(v); setPage(1); }} tabs={[{ id: "1", title: t("cash"), icon: Banknote }, { id: "4", title: t("savings"), icon: Landmark }]} />
    {notice && <Alert tone="warning">{notice}</Alert>}
    <FilterPanel onReset={() => { setFilters(empty); setApplied(empty); setPage(1); }}>
      <TextField label={t("search")} value={filters.keyword} onChange={(v) => { setFilters((current) => ({ ...current, keyword: v })); setSelected([]); }} maxLength={100} />
      {canPickBranch && <SelectField label={t("branch")} value={filters.branch} options={branches} placeholder={t("all")} onChange={(v) => updateFilter({ branch: v })} />}
      <SelectField label={t("product")} value={filters.product} options={products} placeholder={t("all")} onChange={(v) => updateFilter({ product: v })} />
      <SelectField label={t("status")} value={filters.status} options={[{ value: "0", label: t("unpaid") }, { value: "1", label: t("paid") }, { value: "all", label: t("all") }]} onChange={(v) => updateFilter({ status: v || "all" })} />
      <DateRangeField label={t("dueDate")} fromLabel={t("dueFrom")} toLabel={t("dueTo")} className="sm:!min-w-60"
        value={{ fromDate: filters.from, toDate: filters.to }}
        onChange={(range) => updateFilter({ from: range.fromDate, to: range.toDate })} />
      <DateRangeField label={t("paidDate")} fromLabel={t("paidFrom")} toLabel={t("paidTo")} className="sm:!min-w-60"
        value={{ fromDate: filters.paidFrom, toDate: filters.paidTo }}
        onChange={(range) => updateFilter({ paidFrom: range.fromDate, paidTo: range.toDate })} />
    </FilterPanel>
    {data && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{(["total", "paid", "unpaid", "due"] as const).map((key) => <div key={key} className="rounded-xl border border-border bg-surface p-4"><div className="text-xs text-muted">{t(key)}</div><div className="mt-1 text-lg font-semibold">{money(data.meta.amounts[key])}</div></div>)}</div>}
    <DataTable title={t("title")} data={data?.items ?? []} columns={columns} getRowKey={(row) => String(row.payoutId)} loading={loading} error={Boolean(error)} errorMessage={error} onRetry={() => setReload((v) => v + 1)} emptyTitle={t("empty")} minWidth="1250px" pagination={{ page, pageSize: perPage, total: data?.meta.total ?? 0, totalPages: data?.meta.lastPage, onPageChange: setPage, onPageSizeChange: (v) => { setPerPage(v); setPage(1); } }} actions={<div className="flex gap-2"><Button type="button" variant="secondary" icon={RefreshCw} onClick={() => setReload((v) => v + 1)}>{t("refresh")}</Button><Button type="button" disabled={!selected.length || loading || posting} onClick={() => { setPaidDate(businessDate); setConfirm(true); }}>{t("paySelected", { count: selected.length })}</Button></div>} />
    {confirm && <ConfirmDialog open onClose={() => { if (!posting) setConfirm(false); }} onConfirm={pay} title={t("confirmTitle")} description={t("confirmDescription", { count: selected.length, amount: money(selectedRows.reduce((sum, row) => sum + row.amount, 0)) })} confirmLabel={t("pay")} loading={posting} disableBackdropClick={posting}><DateField label={t("paidDate")} value={paidDate} max={businessDate} onChange={setPaidDate} /></ConfirmDialog>}
  </div>;
}
