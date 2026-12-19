"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { PageHeader } from "@/components/shared/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { DateRangeField, SelectField, TextField } from "@/components/ui/Form";
import { useBusinessDay } from "@/features/auth/hooks/useBusinessDay";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import { useDebouncedValue } from "@/hooks";
import { bffGet, bffMutate, isBffClientError } from "@/lib/client";
import { STATUS_PENDING } from "@/features/deposits/savings-transaction/savings-transaction.constants";
import { apiDateToIso, formatDateDMY } from "@/lib/date-format";
import type { SiList, SiRow } from "./si-mandate.types";

const ConfirmDialog = dynamic(() => import("@/components/shared/ConfirmDialog").then((m) => m.ConfirmDialog), { ssr: false });
const MandateSetup = dynamic(() => import("./MandateSetup").then((m) => m.MandateSetup), { ssr: false });
const path = "/api/deposits/si-mandate";

export function SiMandateView({ enabled, canPickBranch }: { enabled: boolean; canPickBranch: boolean }) {
  const t = useTranslations("deposits.siMandate");
  const tDeposits = useTranslations("deposits");
  const tSi = useTranslations("rdMandate");
  const tPayout = useTranslations("deposits.interestPayout");
  const tSettlement = useTranslations("deposits.fdSettlement");
  const format = useFormatter();
  const { businessDay } = useBusinessDay();
  const [keyword, setKeyword] = useState("");
  const debouncedKeyword = useDebouncedValue(keyword);
  const [branch, setBranch] = useState("");
  const [status, setStatus] = useState("0");
  const [range, setRange] = useState({ fromDate: "", toDate: "" });
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(50);
  const [branches, setBranches] = useState<{ value: string; label: string }[]>([]);
  const [data, setData] = useState<SiList | null>(null);
  const [selected, setSelected] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ text: string; tone: "success" | "warning" | "error" } | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [showSetup, setShowSetup] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [posting, setPosting] = useState(false);
  const postingRef = useRef(false);
  const money = (value: string | number) => format.number(Number(value), { style: "currency", currency: "INR" });
  const searchPending = keyword !== debouncedKeyword;

  useEffect(() => {
    if (!canPickBranch) return;
    const controller = new AbortController();
    void fetchBranchList({ page: 1, perPage: 200, isActive: 1 }, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setBranches(result.items.map((b) => ({ value: String(b.branchId), label: `${b.branchCode} · ${b.branchName}` }))); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [canPickBranch]);

  useEffect(() => {
    if (!enabled || searchPending) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(page), per_page: String(perPage) });
    const values = { keyword: debouncedKeyword.trim(), branch_id: branch, is_paid: status === "all" ? "" : status,
      from_date: range.fromDate, to_date: range.toDate };
    for (const [key, value] of Object.entries(values)) if (value) params.set(key, value);
    setLoading(true); setError(""); setSelected([]);
    void bffGet<SiList>(`${path}?${params}`, { signal: controller.signal, dedupeKey: `si-mandate:${params}`, scope: "auth", ttlMs: 0 })
      .then((result) => { if (!controller.signal.aborted) setData(result); })
      .catch((err: unknown) => { if (!controller.signal.aborted) { setData(null); setError(isBffClientError(err) ? err.message : t("loadError")); } })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [enabled, searchPending, debouncedKeyword, branch, status, range, page, perPage, refresh, t]);

  const rows = data?.items ?? [];
  const selectedRows = rows.filter((row) => selected.includes(row.scheduleId));
  const selectedAccount = selectedRows[0]?.accountId;
  const eligible = (row: SiRow) => Boolean(businessDay?.businessDate && row.savingsActive &&
    apiDateToIso(row.dueDate) && apiDateToIso(row.dueDate)! <= businessDay.businessDate &&
    Number(row.paidAmount) === 0 && Number(row.outstandingAmount) > 0 &&
    Number(row.outstandingAmount) === Number(row.installmentAmount) && row.transactionStatus !== 2);

  const columns = useMemo<DataTableColumn<SiRow>[]>(() => [
    { id: "select", header: t("select"), cell: (row) => <Checkbox label="" aria-label={`${t("select")} ${row.accountNo} ${row.installmentNo}`}
      checked={selected.includes(row.scheduleId)} disabled={!eligible(row) || loading || posting || searchPending ||
        (selectedAccount != null && selectedAccount !== row.accountId) || (!selected.includes(row.scheduleId) && selected.length >= 100)}
      onChange={(checked) => setSelected((current) => checked ? [...current, row.scheduleId] : current.filter((id) => id !== row.scheduleId))} /> },
    { id: "account", header: t("account"), cell: (row) => <div><div className="font-semibold">{row.accountNo || `#${row.accountId}`}</div><div className="text-xs text-muted">{row.holderName} · {row.schemeName}</div></div> },
    { id: "branch", header: t("branch"), cell: (row) => row.branchName || "—" },
    { id: "source", header: t("source"), cell: (row) => row.savingsAccountNo || "—" },
    { id: "number", header: t("installment"), cell: (row) => row.installmentNo },
    { id: "due", header: t("dueDate"), cell: (row) => formatDateDMY(row.dueDate) },
    { id: "amount", header: t("scheduled"), align: "end", cell: (row) => money(row.installmentAmount) },
    { id: "paid", header: t("paid"), align: "end", cell: (row) => money(row.paidAmount) },
    { id: "outstanding", header: t("outstanding"), align: "end", cell: (row) => money(row.outstandingAmount) },
    { id: "paidDate", header: tPayout("paidDate"), cell: (row) => formatDateDMY(row.paidDate) },
    { id: "overdue", header: tSettlement("workspace.overdueDays"), align: "end", cell: (row) => row.overdueDays },
    { id: "status", header: t("status"), cell: (row) => <div>{row.transactionStatus === 2 ? t("pendingApproval") : row.status || "—"}<div className="text-xs text-muted">{row.voucherNo || (row.depositTransactionId ? `#${row.depositTransactionId}` : "")}</div></div> },
  ], [selected, selectedAccount, loading, posting, searchPending, businessDay, t, tPayout, tSettlement, format]);

  async function collect() {
    if (postingRef.current || !selectedRows.length) return;
    postingRef.current = true; setPosting(true); setNotice(null);
    const ordered = [...selectedRows].sort((a, b) => (apiDateToIso(a.dueDate) ?? "").localeCompare(apiDateToIso(b.dueDate) ?? "") || a.installmentNo - b.installmentNo);
    try {
      const result = await bffMutate<{ message: string; items: { status_cd: number; voucher_no: string }[] }>(path,
        { scheduleIds: ordered.map((row) => row.scheduleId) }, { timeoutMs: false, invalidateKeys: ["si-mandate:*", "deposits:savings-transactions:*"] });
      const pending = result.items.some((item) => item.status_cd === STATUS_PENDING);
      const vouchers = result.items.map((item) => item.voucher_no).filter(Boolean).join(", ");
      setNotice({ tone: pending ? "warning" : "success", text: [result.message, pending ? t("pendingApproval") : vouchers].filter(Boolean).join(" · ") });
    } catch (err) {
      setNotice({ tone: "error", text: isBffClientError(err) && err.status < 500 ? err.message : t("verifyResult") });
    } finally {
      setConfirm(false); setSelected([]); setRefresh((value) => value + 1); setPosting(false); postingRef.current = false;
    }
  }

  return <div className="flex min-w-0 flex-col gap-4">
    <PageHeader title={t("title")} description={t("description")} />
    <Alert tone="info">{tDeposits("siMandateSetupHint")}</Alert>
    {!enabled && <Alert tone="warning">{t("unavailable")}</Alert>}
    {enabled && <div><Button type="button" variant="secondary" onClick={() => setShowSetup((value) => !value)}>{tSi("manage")}</Button></div>}
    {enabled && showSetup && <MandateSetup onChanged={() => { setSelected([]); setRefresh((value) => value + 1); }} />}
    {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
    <FilterPanel onReset={() => { setKeyword(""); setBranch(""); setStatus("0"); setRange({ fromDate: "", toDate: "" }); setPage(1); setSelected([]); }}>
      <TextField label={t("search")} value={keyword} maxLength={100} onChange={(v) => { setKeyword(v); setPage(1); setSelected([]); }} />
      {canPickBranch && <SelectField label={t("branch")} value={branch} options={branches} placeholder={t("all")} onChange={(v) => { setBranch(v); setPage(1); setSelected([]); }} />}
      <SelectField label={t("status")} value={status} options={[{ value: "0", label: t("unpaid") }, { value: "1", label: t("paid") }, { value: "all", label: t("all") }]} onChange={(v) => { setStatus(v || "all"); setPage(1); setSelected([]); }} />
      <DateRangeField label={t("dueDate")} value={range} className="sm:!min-w-60" onChange={(v) => { setRange(v); setPage(1); setSelected([]); }} />
    </FilterPanel>
    {data && <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{(["scheduled", "paid", "outstanding"] as const).map((key) => <div key={key} className="rounded-xl border border-border bg-surface p-4"><div className="text-xs text-muted">{t(key)}</div><div className="mt-1 text-lg font-semibold">{money(data.meta.amounts[key])}</div></div>)}</div>}
    <DataTable title={t("title")} data={rows} columns={columns} getRowKey={(row) => String(row.scheduleId)} loading={loading} error={Boolean(error)} errorMessage={error} onRetry={() => setRefresh((v) => v + 1)} emptyTitle={t("empty")} minWidth="1300px" pagination={{ page, pageSize: perPage, total: data?.meta.total ?? 0, totalPages: data?.meta.lastPage, onPageChange: setPage, onPageSizeChange: (v) => { setPerPage(v); setPage(1); } }} actions={<div className="flex gap-2"><Button type="button" variant="secondary" icon={RefreshCw} disabled={!enabled} onClick={() => setRefresh((v) => v + 1)}>{t("refresh")}</Button><Button type="button" disabled={!enabled || !selected.length || loading || posting || searchPending} onClick={() => setConfirm(true)}>{t("collectSelected", { count: selected.length })}</Button></div>} />
    {confirm && <ConfirmDialog open onClose={() => { if (!posting) setConfirm(false); }} onConfirm={collect} title={t("confirmTitle")} description={t("confirmDescription", { count: selected.length, account: selectedRows[0]?.accountNo || "", amount: money(selectedRows.reduce((sum, row) => sum + Number(row.outstandingAmount), 0)) })} confirmLabel={t("collect")} loading={posting} disableBackdropClick={posting} />}
  </div>;
}
