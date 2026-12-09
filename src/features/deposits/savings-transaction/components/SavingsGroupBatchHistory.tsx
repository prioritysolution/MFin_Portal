"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/Form";
import { Select } from "@/components/ui/Select";
import { formatDateDMY } from "@/lib/date-format";
import { fetchGroupCollectionBatch, fetchGroupCollectionBatches, isSavingsTransactionClientError } from "../services/savings-transaction-client";
import type { GroupCollectionBatch, GroupCollectionBatchSummary, GroupCollectionMember, GroupCollectionType } from "../types/savings-group-collection.types";

export function useSavingsGroupBatches(groupId: number | undefined, transactionType: GroupCollectionType) {
  const t = useTranslations("deposits.savingsTransaction");
  const [id, setId] = useState<number | null>(null);
  const [batch, setBatch] = useState<GroupCollectionBatch | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const active = useRef<AbortController | null>(null);

  useEffect(() => () => active.current?.abort(), []);

  function clear() {
    active.current?.abort();
    setId(null);
    setBatch(null);
    setError("");
    setLoading(false);
  }

  function select(batchId: number) {
    active.current?.abort();
    setId(batchId);
    setBatch(null);
    setError("");
    setLoading(false);
  }

  function saved(result: GroupCollectionBatch) {
    active.current?.abort();
    setId(result.batchId);
    setError("");
    setLoading(false);
    setBatch(result);
  }

  async function load(batchId: number) {
    if (groupId == null) return;
    active.current?.abort();
    const controller = new AbortController();
    active.current = controller;
    setId(batchId);
    setBatch(null);
    setError("");
    setLoading(true);
    try {
      const result = await fetchGroupCollectionBatch(batchId, controller.signal);
      if (controller.signal.aborted) return;
      if (result.transactionType !== transactionType) {
        setError(t("bulk.incorrectType"));
      } else if (result.groupId !== groupId) {
        setError(t("bulk.incorrectGroup"));
      } else {
        setBatch(result);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(isSavingsTransactionClientError(err) ? err.message : t("bulk.batchFailed"));
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return { id, batch, error, loading, clear, load, saved, select };
}

const BATCH_PAGE_SIZE = 50;

export function SavingsGroupBatchSelect({ groupId, transactionType, fromDate, toDate, value, onChange }: {
  groupId: number;
  transactionType: GroupCollectionType;
  fromDate: string;
  toDate: string;
  value: number | null;
  onChange: (id: number | null) => void;
}) {
  const t = useTranslations("deposits.savingsTransaction");
  const common = useTranslations("common");
  const { number } = useFormatter();
  const [keyword, setKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<GroupCollectionBatchSummary[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const pending = useRef(true);

  const search = useCallback((value: string) => {
    setKeyword(value.trim().slice(0, 150));
    setPage(1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    pending.current = true;
    setLoading(true);
    setError("");
    if (page === 1) {
      setRows([]);
      setHasMore(false);
    }
    const timer = window.setTimeout(() => {
      void fetchGroupCollectionBatches({
        groupId, transactionType, fromDate, toDate, keyword, page, perPage: BATCH_PAGE_SIZE,
      }, controller.signal).then((result) => {
        if (controller.signal.aborted) return;
        setRows((current) => {
          const merged = new Map((page === 1 ? [] : current).map((row) => [row.batchId, row]));
          for (const row of result.items) merged.set(row.batchId, row);
          return [...merged.values()];
        });
        setHasMore(result.items.length > 0 && result.meta.hasMore);
      }).catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(isSavingsTransactionClientError(err) ? err.message : t("bulk.batchListFailed"));
        }
      }).finally(() => {
        if (controller.signal.aborted) return;
        pending.current = false;
        setLoading(false);
      });
    }, page === 1 ? 250 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [groupId, transactionType, fromDate, toDate, keyword, page, retry, t]);

  const options = rows.map((row) => ({
    value: String(row.batchId),
    label: [
      t("bulk.batchTitle", { id: row.batchId }),
      row.transactionDate && formatDateDMY(row.transactionDate),
      number(row.totalAmount, { style: "currency", currency: "INR" }),
    ].filter(Boolean).join(" · "),
  }));
  if (value != null && !options.some((option) => option.value === String(value))) {
    options.push({ value: String(value), label: t("bulk.batchTitle", { id: value }) });
  }

  return (
    <FormField label={t("bulk.batch")}>
      <Select aria-label={t("bulk.batch")} value={value == null ? "" : String(value)}
        options={options} menuMinWidth={300}
        placeholder={t("bulk.selectBatch")} searchPlaceholder={t("bulk.searchBatch")}
        emptyMessage={loading ? common("loading") : error || t("bulk.noBatches")} onSearchChange={search}
        onReachEnd={() => {
          if (pending.current || !hasMore || error) return;
          pending.current = true;
          setPage((current) => current + 1);
        }}
        onChange={(id) => onChange(id ? Number(id) : null)} />
      {error ? (
        <div role="alert" className="mt-1 flex items-center gap-2 text-xs text-rose-700">
          <span>{error}</span>
          <Button type="button" size="sm" variant="ghost" onClick={() => setRetry((current) => current + 1)}>
            {common("retry")}
          </Button>
        </div>
      ) : null}
    </FormField>
  );
}

export function SavingsGroupBatchTable({ id, batch, members, loading, error, onRefresh }: {
  id: number;
  batch: GroupCollectionBatch | null;
  members: GroupCollectionMember[];
  loading: boolean;
  error: string;
  onRefresh: () => void;
}) {
  const t = useTranslations("deposits.savingsTransaction");
  const format = useFormatter();
  const money = (value: number) => format.number(value, { style: "currency", currency: "INR" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const items = batch?.items ?? [];
  const currentPage = Math.min(page, Math.max(1, Math.ceil(items.length / pageSize)));
  const memberById = new Map(members.map((member) => [member.memberId, member]));
  const columns: DataTableColumn<GroupCollectionBatch["items"][number]>[] = [
    { id: "member", header: t("table.member"), cell: (item) => {
      const member = memberById.get(item.memberId);
      return member ? member.name + " · " + member.memberNo : t("bulk.memberId", { id: item.memberId });
    } },
    { id: "account", header: t("form.accountNo"), cell: (item) =>
      memberById.get(item.memberId)?.accounts.find((account) => account.accountId === item.accountId)?.accountNo ?? item.accountId },
    {
      id: "transaction",
      header: t("table.transNo"),
      cell: (item) => (
        <div className="min-w-0">
          <div>{item.transactionNo || item.transactionId}</div>
          {item.utrNo && item.utrNo !== batch?.utrNo ? (
            <div className="truncate font-mono text-[11px] text-slate-500">
              {item.utrNo}
            </div>
          ) : null}
        </div>
      ),
    },
    { id: "amount", header: t("form.amount"), align: "end", cell: (item) => money(item.amount) },
    { id: "balance", header: t("form.balanceAfter"), align: "end", cell: (item) => item.balanceAfter == null ? "—" : money(item.balanceAfter) },
    { id: "voucher", header: t("bulk.voucherId"), cell: (item) => item.voucherId ?? "—" },
    { id: "status", header: t("table.status"), cell: (item) => (
      <Badge caps={false} tone={item.status === 1 ? "success" : item.status === 2 ? "warning" : "danger"}>{t("statuses." + item.status)}</Badge>
    ) },
  ];

  return (
    <DataTable data={items.slice((currentPage - 1) * pageSize, currentPage * pageSize)} columns={columns}
      getRowKey={(row) => String(row.transactionId)} title={t("bulk.batchTitle", { id })}
      description={
        batch
          ? [
              t("bulk.batchSummary", {
                posted: items.filter((item) => item.status === 1).length,
                pending: items.filter((item) => item.status === 2).length,
                rejected: items.filter((item) => item.status === 3).length,
              }),
              batch.utrNo ? `UTR: ${batch.utrNo}` : "",
            ]
              .filter(Boolean)
              .join(" · ")
          : undefined
      }
      minWidth="680px" maxVisibleRows={8} loading={loading} error={Boolean(error)}
      errorMessage={error} onRetry={onRefresh}
      pagination={{ page: currentPage, pageSize, total: items.length, onPageChange: setPage,
        onPageSizeChange: (size) => { setPageSize(size); setPage(1); } }}
      actions={<Button type="button" variant="secondary" size="sm" icon={RefreshCw}
        disabled={loading} onClick={onRefresh}>{t("bulk.refreshBatch")}</Button>} />
  );
}
