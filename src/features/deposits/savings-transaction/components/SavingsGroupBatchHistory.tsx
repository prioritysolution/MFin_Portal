"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { apiDateToIso, formatDateDMY } from "@/lib/date-format";
import { STATUS_PENDING, STATUS_POSTED, STATUS_REJECTED } from "../savings-transaction.constants";
import {
  fetchGroupCollectionBatch,
  fetchGroupCollectionBatches,
  fetchGroupCollectionMembers,
  fetchSavingsTransactions,
  isSavingsTransactionClientError,
} from "../services/savings-transaction-client";
import type {
  GroupCollectionBatch,
  GroupCollectionBatchSummary,
  GroupCollectionMember,
  GroupCollectionType,
} from "../types/savings-group-collection.types";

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

export function SavingsGroupBatchTable({ id, batch, members, voucherNoByTransId, loading, error, onRefresh }: {
  id: number;
  batch: GroupCollectionBatch | null;
  members: GroupCollectionMember[];
  voucherNoByTransId?: Map<number, string>;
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
      if (member) return member.name + " · " + member.memberNo;
      return item.memberName || t("bulk.memberId", { id: item.memberId });
    } },
    { id: "account", header: t("form.accountNo"), cell: (item) =>
      item.accountNo ||
      memberById.get(item.memberId)?.accounts.find((account) => account.accountId === item.accountId)?.accountNo ||
      item.accountId },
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
    { id: "balance", header: t("form.balanceAfter"), align: "end", cell: (item) => item.status !== STATUS_POSTED || item.balanceAfter == null ? "—" : money(item.balanceAfter) },
    {
      id: "voucher",
      header: t("table.voucher"),
      cell: (item) => item.status === STATUS_POSTED ? item.voucherNo || voucherNoByTransId?.get(item.transactionId) || "—" : "—",
    },
    { id: "status", header: t("table.status"), cell: (item) => (
      <Badge caps={false} tone={item.status === STATUS_POSTED ? "success" : item.status === STATUS_PENDING ? "warning" : "danger"}>{t("statuses." + item.status)}</Badge>
    ) },
  ];

  return (
    <DataTable data={items.slice((currentPage - 1) * pageSize, currentPage * pageSize)} columns={columns}
      getRowKey={(row) => String(row.transactionId)} title={t("bulk.batchTitle", { id })}
      description={
        batch
          ? [
              t("bulk.batchSummary", {
                posted: items.filter((item) => item.status === STATUS_POSTED).length,
                pending: items.filter((item) => item.status === STATUS_PENDING).length,
                rejected: items.filter((item) => item.status === STATUS_REJECTED).length,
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

/** Modal displaying batch summary and every member transaction inside a group batch. */
export function SavingsGroupBatchModal({
  batchSummary,
  onClose,
}: {
  batchSummary: GroupCollectionBatchSummary;
  onClose: () => void;
}) {
  const t = useTranslations("deposits.savingsTransaction");
  const common = useTranslations("common");
  const format = useFormatter();
  const money = (value: number) =>
    format.number(value, { style: "currency", currency: "INR" });
  const [batch, setBatch] = useState<GroupCollectionBatch | null>(null);
  const [members, setMembers] = useState<GroupCollectionMember[]>([]);
  const [voucherNoByTransId, setVoucherNoByTransId] = useState<Map<number, string>>(() => new Map());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    void Promise.all([
      fetchGroupCollectionBatch(batchSummary.batchId),
      fetchGroupCollectionMembers(batchSummary.groupId).catch(
        () => [] as GroupCollectionMember[],
      ),
    ])
      .then(async ([loadedBatch, loadedMembers]) => {
        if (cancelled) return;
        const nextVoucherMap = new Map<number, string>();
        if (loadedBatch.items.some((item) => item.voucherId != null && !item.voucherNo)) {
          const txDate = apiDateToIso(batchSummary.transactionDate ?? "") ?? undefined;
          const txResult = await fetchSavingsTransactions({
            collectionGroupId: batchSummary.groupId,
            transTypeCd: batchSummary.transactionType,
            statusCd: 1,
            fromDate: txDate,
            toDate: txDate,
            perPage: 200,
          }).catch(() => null);
          if (txResult) {
            for (const row of txResult.items) {
              if (row.voucherNo) nextVoucherMap.set(row.transId, row.voucherNo);
            }
          }
        }
        if (cancelled) return;
        setBatch(loadedBatch);
        setMembers(loadedMembers);
        setVoucherNoByTransId(nextVoucherMap);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setBatch(null);
        setVoucherNoByTransId(new Map());
        setError(
          isSavingsTransactionClientError(err) ? err.message : t("bulk.batchFailed"),
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [batchSummary.batchId, batchSummary.groupId, batchSummary.transactionDate, batchSummary.transactionType, reloadKey, t]);

  const utr = batch?.utrNo || batchSummary.utrNo;

  return (
    <Modal
      open
      onClose={onClose}
      title={t("bulk.batchTitle", { id: batchSummary.batchId })}
      subtitle={t("bulk.batchModalSubtitle")}
      size="xl"
      confirmOnClose={false}
      footer={
        <div className="flex justify-end">
          <Button type="button" variant="secondary" onClick={onClose}>
            {common("close")}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-background/70 p-3 text-sm sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted">{t("bulk.group")}</p>
            <p className="font-medium text-slate-900">
              {batchSummary.groupName || `#${batchSummary.groupId}`}
              {batchSummary.groupCode ? ` · ${batchSummary.groupCode}` : ""}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted">{t("table.type")}</p>
            <p className="font-medium text-slate-900">
              {t(`types.${batchSummary.transactionType}`)}
            </p>
            {utr ? (
              <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                UTR: {utr}
              </p>
            ) : null}
          </div>
          <div>
            <p className="text-xs text-muted">{t("table.date")}</p>
            <p className="font-medium text-slate-900">
              {batchSummary.transactionDate
                ? formatDateDMY(batchSummary.transactionDate)
                : "—"}
            </p>
          </div>
          <div>
            <p className="text-xs text-muted">{t("bulk.totalAmount")}</p>
            <p className="font-semibold tabular-nums text-slate-900">
              {money(batchSummary.totalAmount)}
            </p>
          </div>
        </div>

        <SavingsGroupBatchTable
          id={batchSummary.batchId}
          batch={batch}
          members={members}
          voucherNoByTransId={voucherNoByTransId}
          loading={loading}
          error={error}
          onRefresh={() => setReloadKey((value) => value + 1)}
        />
      </div>
    </Modal>
  );
}
