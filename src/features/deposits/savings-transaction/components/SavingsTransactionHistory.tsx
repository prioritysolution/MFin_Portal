"use client";

import { memo, useMemo } from "react";
import { Eye, Printer } from "lucide-react";
import { useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { formatDateDMY } from "@/lib/date-format";
import {
  STATUS_PENDING,
  STATUS_POSTED,
  STATUS_REJECTED,
} from "../savings-transaction.constants";
import type { GroupCollectionBatchSummary } from "../types/savings-group-collection.types";
import type { SavingsTransaction } from "../types/savings-transaction.types";
import { useSavingsTransactionLabels } from "./useSavingsTransactionLabels";

function statusTone(statusCd: number): BadgeTone {
  if (statusCd === STATUS_POSTED) return "success";
  if (statusCd === STATUS_PENDING) return "warning";
  if (statusCd === STATUS_REJECTED) return "danger";
  return "neutral";
}

type SavingsTransactionHistoryProps = {
  withdrawal?: boolean;
  groupView: boolean;
  rows: SavingsTransaction[];
  batchRows: GroupCollectionBatchSummary[];
  page: number;
  pageSize: number;
  total: number;
  loading: boolean;
  loadError: string | null;
  printBusy: boolean;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onRetry: () => void;
  onStartPrint: () => void;
  onViewBatch: (batch: GroupCollectionBatchSummary) => void;
};

export const SavingsTransactionHistory = memo(function SavingsTransactionHistory({
  withdrawal = false,
  groupView,
  rows,
  batchRows,
  page,
  pageSize,
  total,
  loading,
  loadError,
  printBusy,
  onPageChange,
  onPageSizeChange,
  onRetry,
  onStartPrint,
  onViewBatch,
}: SavingsTransactionHistoryProps) {
  const t = useTranslations("deposits.savingsTransaction");
  const labels = useSavingsTransactionLabels();
  const { money } = labels;

  const columns = useMemo<DataTableColumn<SavingsTransaction>[]>(
    () => [
      {
        id: "transNo",
        header: t("table.transNo"),
        cell: (row) => row.transNo || String(row.transId),
      },
      {
        id: "member",
        header: t("table.member"),
        cell: (row) => (
          <span className="block min-w-0">
            <span className="block truncate font-medium text-slate-900">
              {row.memberName || "—"}
            </span>
            {row.memberRefCode ? (
              <span className="block truncate text-xs text-muted">{row.memberRefCode}</span>
            ) : null}
          </span>
        ),
      },
      {
        id: "account",
        header: t("table.account"),
        cell: (row) => (
          <span className="block truncate font-medium tabular-nums text-slate-900">
            {labels.account(row)}
          </span>
        ),
      },
      {
        id: "type",
        header: t("table.type"),
        cell: labels.type,
      },
      {
        id: "mode",
        header: t("table.mode"),
        cell: (row) => (
          <div className="min-w-0">
            <div>{labels.mode(row)}</div>
            {row.utrNo ? (
              <div className="truncate font-mono text-[11px] text-slate-500">{row.utrNo}</div>
            ) : null}
          </div>
        ),
      },
      {
        id: "amount",
        header: t("table.amount"),
        align: "end",
        cell: (row) => money(row.transAmount),
      },
      {
        id: "balance",
        header: t("table.balance"),
        align: "end",
        cell: labels.balance,
      },
      {
        id: "status",
        header: t("table.status"),
        cell: (row) => (
          <Badge tone={statusTone(row.statusCd)} caps={false}>
            {labels.status(row)}
          </Badge>
        ),
      },
      {
        id: "voucher",
        header: t("table.voucher"),
        cell: (row) => row.voucherNo || "—",
      },
      {
        id: "date",
        header: t("table.date"),
        cell: labels.date,
      },
    ],
    [labels, money, t],
  );

  const groupBatchColumns = useMemo<DataTableColumn<GroupCollectionBatchSummary>[]>(
    () => [
      {
        id: "batch",
        header: t("bulk.batch"),
        cell: (row) => (
          <div className="min-w-28">
            <div className="font-semibold text-slate-900">
              {t("bulk.batchTitle", { id: row.batchId })}
            </div>
            {row.utrNo ? (
              <div className="truncate font-mono text-[11px] text-slate-500">{row.utrNo}</div>
            ) : null}
          </div>
        ),
      },
      {
        id: "group",
        header: t("bulk.group"),
        cell: (row) => (
          <div className="min-w-40">
            <div className="font-medium text-slate-900">{row.groupName || `#${row.groupId}`}</div>
            {row.groupCode ? <div className="text-xs text-slate-500">{row.groupCode}</div> : null}
          </div>
        ),
      },
      {
        id: "members",
        header: t("bulk.batchMembers"),
        cell: (row) => (
          <span className="text-sm text-slate-700">
            {t("bulk.memberCountSummary", {
              count: row.memberCount,
              posted: row.postedCount,
              pending: row.pendingCount,
              rejected: row.rejectedCount,
            })}
          </span>
        ),
      },
      {
        id: "amount",
        header: t("table.amount"),
        align: "end",
        cell: (row) => (
          <span className="font-semibold tabular-nums text-slate-900">
            {money(row.totalAmount)}
          </span>
        ),
      },
      {
        id: "date",
        header: t("table.date"),
        cell: (row) => (row.transactionDate ? formatDateDMY(row.transactionDate) : "—"),
      },
      {
        id: "status",
        header: t("table.status"),
        cell: (row) => {
          const tone: BadgeTone =
            row.pendingCount > 0
              ? "warning"
              : row.postedCount > 0 && row.rejectedCount === 0
                ? "success"
                : row.rejectedCount > 0 && row.postedCount === 0
                  ? "danger"
                  : "neutral";
          const label =
            row.pendingCount > 0
              ? t(`statuses.${STATUS_PENDING}`)
              : row.postedCount > 0 && row.rejectedCount === 0
                ? t(`statuses.${STATUS_POSTED}`)
                : row.rejectedCount > 0 && row.postedCount === 0
                  ? t(`statuses.${STATUS_REJECTED}`)
                  : t("bulk.mixedStatus");
          return (
            <Badge tone={tone} caps={false}>
              {label}
            </Badge>
          );
        },
      },
      {
        id: "actions",
        header: t("table.actions"),
        align: "end",
        cell: (row) => (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            icon={Eye}
            onClick={() => onViewBatch(row)}
          >
            {t("bulk.viewDetails")}
          </Button>
        ),
      },
    ],
    [money, onViewBatch, t],
  );

  if (groupView) {
    return (
      <DataTable
        data={batchRows}
        columns={groupBatchColumns}
        getRowKey={(row) => String(row.batchId)}
        title={t("bulk.batchHistoryTitle")}
        description={t("bulk.batchHistoryDescription")}
        loading={loading}
        error={loadError != null}
        errorMessage={loadError ?? undefined}
        onRetry={onRetry}
        emptyTitle={t("bulk.batchEmpty")}
        minWidth="920px"
        pagination={{
          page,
          pageSize,
          total,
          onPageChange,
          onPageSizeChange: (size) => {
            onPageSizeChange(size);
            onPageChange(1);
          },
        }}
      />
    );
  }

  return (
    <>
    {withdrawal && !loading && !loadError && rows.length > 0 ? <section className="space-y-3 rounded-xl border border-border bg-surface p-4 md:hidden">
      <div className="flex items-center justify-between gap-2"><div><h2 className="font-semibold">{t("table.title")}</h2><p className="text-xs text-muted">{t("table.description")}</p></div><Button type="button" size="sm" variant="secondary" icon={Printer} disabled={printBusy} loading={printBusy} onClick={onStartPrint}>{t("print.button")}</Button></div>
      {rows.map((row) => <article key={row.transId} className="rounded-lg border border-border p-3 text-sm"><div className="flex justify-between gap-2"><span className="font-semibold">{row.transNo || row.transId}</span><Badge tone={statusTone(row.statusCd)} caps={false}>{labels.status(row)}</Badge></div><p className="mt-1 text-muted">{row.memberName || row.holderName} · {labels.account(row)}</p><p>{labels.type(row)} · {labels.mode(row)}</p><p>{t("table.amount")}: {money(row.transAmount)} · {t("table.balance")}: {labels.balance(row)}</p><p className="text-xs text-muted">{t("table.voucher")}: {row.voucherNo || "—"} · {labels.date(row)}</p></article>)}
      <div className="flex items-center justify-between gap-2 text-xs"><Button type="button" size="sm" variant="secondary" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>{t("picker.previous")}</Button><span>{page} / {Math.max(1, Math.ceil(total / pageSize))}</span><Button type="button" size="sm" variant="secondary" disabled={page * pageSize >= total} onClick={() => onPageChange(page + 1)}>{t("picker.next")}</Button></div>
    </section> : null}
    <div className={withdrawal && !loading && !loadError && rows.length > 0 ? "hidden md:block" : undefined}><DataTable
      data={rows}
      columns={columns}
      getRowKey={(row) => String(row.transId)}
      title={t("table.title")}
      description={t("table.description")}
      loading={loading}
      error={loadError != null}
      errorMessage={loadError ?? undefined}
      onRetry={onRetry}
      emptyTitle={t("table.empty")}
      minWidth="1040px"
      actions={
        <Button
          type="button"
          variant="secondary"
          size="sm"
          icon={Printer}
          loading={printBusy}
          disabled={printBusy || loading || total === 0}
          onClick={onStartPrint}
        >
          {printBusy ? t("print.preparing") : t("print.button")}
        </Button>
      }
      pagination={{
        page,
        pageSize,
        total,
        onPageChange,
        onPageSizeChange: (size) => {
          onPageSizeChange(size);
          onPageChange(1);
        },
      }}
    /></div>
    </>
  );
});
