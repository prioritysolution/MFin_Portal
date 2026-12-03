"use client";

import { useCallback, useMemo, type ReactNode } from "react";
import { Eye, Pencil, Plus, ShieldCheck, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { DataTableSkeleton } from "@/components/shared/skeletons/DataTableSkeleton";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { STATUS_ENTERED } from "../share-subscription.constants";
import { cents, statusTone } from "../share-subscription.utils";
import type { ShareSubscription, ShareSubscriptionListResult } from "../types/share-subscription.types";

type ShareSubscriptionTableProps = {
  items: ShareSubscription[];
  meta: ShareSubscriptionListResult["meta"];
  page: number;
  pageSize: number;
  loading: boolean;
  error: boolean;
  errorMessage?: string;
  hasFiltersApplied: boolean;
  statusLabel: (row: ShareSubscription) => string;
  typeLabel: (row: ShareSubscription) => string;
  modeLabel: (row: ShareSubscription) => string;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onView: (row: ShareSubscription) => void;
  onEdit: (row: ShareSubscription) => void;
  onVerify: (row: ShareSubscription) => void;
  onReject: (row: ShareSubscription) => void;
  onResetFilters?: () => void;
  onCreateNew?: () => void;
  headerActions?: ReactNode;
};

export function ShareSubscriptionTable({
  items,
  meta,
  page,
  pageSize,
  loading,
  error,
  errorMessage,
  hasFiltersApplied,
  statusLabel,
  typeLabel,
  modeLabel,
  onRetry,
  onPageChange,
  onPageSizeChange,
  onView,
  onEdit,
  onVerify,
  onReject,
  onResetFilters,
  onCreateNew,
  headerActions,
}: ShareSubscriptionTableProps) {
  const t = useTranslations("onboarding.shareSubscription");
  const tCommon = useTranslations("common");
  const format = useFormatter();

  const money = useCallback(
    (value: number) =>
      format.number(value, {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
    [format],
  );

  const formatDate = useCallback(
    (raw: string) => {
      if (!raw) return "—";
      const parsed = new Date(`${raw.slice(0, 10)}T00:00:00`);
      return Number.isNaN(parsed.getTime())
        ? raw
        : format.dateTime(parsed, { day: "2-digit", month: "short", year: "numeric" });
    },
    [format],
  );

  const columns = useMemo<DataTableColumn<ShareSubscription>[]>(
    () => [
      {
        id: "subscriptionNo",
        header: t("table.subscriptionNo"),
        cell: (row) => (
          <div className="flex flex-col">
            <button
              type="button"
              onClick={() => onView(row)}
              className="inline-block w-fit cursor-pointer rounded-full bg-blue-50 px-2.5 py-1 font-mono text-[11px] font-semibold text-blue-700 transition hover:bg-blue-100"
            >
              {row.subscriptionNo || String(row.subscriptionId)}
            </button>
            {row.voucherNo ? (
              <span className="mt-0.5 font-mono text-[11px] text-muted">
                {row.voucherNo}
              </span>
            ) : null}
          </div>
        ),
      },
      {
        id: "subscriber",
        header: t("table.subscriber"),
        cell: (row) => (
          <div className="flex min-w-0 flex-col">
            <button
              type="button"
              onClick={() => onView(row)}
              className="cursor-pointer truncate text-left font-medium text-slate-800 transition hover:text-brand hover:underline"
            >
              {row.customerName || "—"}
            </button>
            <span className="truncate text-[11px] text-muted">
              {[row.customerCode, typeLabel(row)].filter(Boolean).join(" · ")}
            </span>
          </div>
        ),
      },
      {
        id: "branch",
        header: t("form.branch"),
        cell: (row) => (
          <span className="text-xs font-medium text-slate-700">
            {row.branchName || "—"}
          </span>
        ),
      },
      {
        id: "date",
        header: t("table.date"),
        cell: (row) => (
          <span className="whitespace-nowrap text-xs text-slate-700">
            {formatDate(row.subscriptionDate)}
          </span>
        ),
      },
      {
        id: "shares",
        header: t("table.shares"),
        align: "end",
        cell: (row) => (
          <div className="flex flex-col items-end">
            <span className="font-semibold text-slate-800 tabular-nums">
              {format.number(row.noOfShares)}
            </span>
            <span className="text-[11px] text-muted tabular-nums">
              {t("table.atFaceValue", { value: money(row.faceValue) })}
            </span>
          </div>
        ),
      },
      {
        id: "amount",
        header: t("table.amount"),
        align: "end",
        cell: (row) => (
          <span className="whitespace-nowrap font-medium text-slate-800 tabular-nums">
            {money(row.subscriptionAmount)}
          </span>
        ),
      },
      {
        id: "paid",
        header: t("table.paid"),
        align: "end",
        cell: (row) => (
          <span className="whitespace-nowrap text-slate-700 tabular-nums">
            {money(row.paidAmount)}
          </span>
        ),
      },
      {
        id: "outstanding",
        header: t("table.outstanding"),
        align: "end",
        cell: (row) => {
          const unpaid = Math.max(0, cents(row.subscriptionAmount - row.paidAmount) / 100);
          return (
            <span
              className={`whitespace-nowrap tabular-nums ${
                unpaid > 0 ? "font-medium text-amber-700" : "text-slate-600"
              }`}
            >
              {money(unpaid)}
            </span>
          );
        },
      },
      {
        id: "mode",
        header: t("table.mode"),
        cell: (row) => (
          <div className="flex flex-col">
            <span className="text-xs font-medium text-slate-700">{modeLabel(row)}</span>
            {row.transRefNo ? (
              <span className="font-mono text-[11px] text-muted">{row.transRefNo}</span>
            ) : null}
          </div>
        ),
      },
      {
        id: "status",
        header: t("table.status"),
        cell: (row) => (
          <Badge tone={statusTone(row.statusCd)} caps={false}>
            {statusLabel(row)}
          </Badge>
        ),
      },
    ],
    [format, formatDate, modeLabel, money, onView, statusLabel, t, typeLabel],
  );

  if (loading && items.length === 0) {
    return (
      <section
        className="min-w-0 rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)] sm:p-5"
        aria-busy="true"
      >
        <div className="mb-4 flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900">{t("title")}</h2>
            <p className="mt-1 text-sm text-muted">{t("description")}</p>
          </div>
          {headerActions ? (
            <div className="flex shrink-0 justify-end">{headerActions}</div>
          ) : null}
        </div>
        <DataTableSkeleton bare columns={columns.length + 1} />
      </section>
    );
  }

  return (
    <DataTable<ShareSubscription>
      title={t("title")}
      description={t("description")}
      actions={headerActions}
      data={items}
      columns={columns}
      getRowKey={(row) => String(row.subscriptionId)}
      loading={loading}
      error={error && items.length === 0}
      errorMessage={errorMessage || t("table.loadError")}
      onRetry={onRetry}
      minWidth="1060px"
      minHeight="480px"
      className="min-w-0 min-h-[480px] flex flex-col !justify-start"
      caption={t("title")}
      pagination={
        meta
          ? {
              page,
              pageSize,
              total: meta.total,
              totalPages: meta.lastPage,
              pageSizeOptions: [10, 25, 50, 100],
              onPageChange,
              onPageSizeChange,
            }
          : undefined
      }
      emptyTitle={t("table.empty")}
      emptyAction={
        hasFiltersApplied && onResetFilters ? (
          <Button type="button" size="sm" variant="secondary" onClick={onResetFilters}>
            {tCommon("reset")}
          </Button>
        ) : onCreateNew ? (
          <Button type="button" size="sm" icon={Plus} onClick={onCreateNew}>
            {t("form.title")}
          </Button>
        ) : undefined
      }
      rowActions={{
        header: t("table.actions"),
        render: (row) => (
          <div className="inline-flex items-center justify-end gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              icon={Eye}
              tooltip={t("table.view")}
              aria-label={t("table.view")}
              onClick={() => onView(row)}
            />
            {row.statusCd === STATUS_ENTERED ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="success"
                  icon={ShieldCheck}
                  tooltip={t("table.verify")}
                  aria-label={t("table.verify")}
                  onClick={() => onVerify(row)}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  icon={Pencil}
                  tooltip={t("table.edit")}
                  aria-label={t("table.edit")}
                  onClick={() => onEdit(row)}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  icon={X}
                  tooltip={t("table.reject")}
                  aria-label={t("table.reject")}
                  onClick={() => onReject(row)}
                />
              </>
            ) : null}
          </div>
        ),
      }}
    />
  );
}
