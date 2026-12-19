"use client";

import { useCallback, useMemo } from "react";
import { BookMarked, Printer, RotateCcw, Search, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { FormField, SelectField } from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import { parseYmd } from "@/features/deposits/savings/deposit-account.rules";
import { apiDateToIso } from "@/lib/date-format";
import type { MemberLedgerPageSummary, MemberLedgerSummary } from "../types/member-ledger.types";
import {
  STATUS_PENDING,
  STATUS_POSTED,
  STATUS_REJECTED,
  TRANS_MODES,
  type TransMode,
} from "@/features/deposits/savings-transaction/savings-transaction.constants";
import {
  getAccountDisplayNumber,
  type LedgerAccountItem,
  type LedgerDatePreset,
  type LedgerDisplayRow,
  type LedgerTxnStatusFilter,
  type LedgerTxnTypeFilter,
} from "../member-ledger.utils";

type MemberLedgerTransactionTableProps = {
  account: LedgerAccountItem | null;
  businessDate: string;
  datePreset: LedgerDatePreset;
  financialYearAvailable: boolean;
  usesMemberLedgerTransactions: boolean;
  summary: MemberLedgerSummary | null;
  pageSummary: MemberLedgerPageSummary | null;
  fromDate: string;
  toDate: string;
  dateError: boolean;
  txnType: LedgerTxnTypeFilter;
  txnStatus: LedgerTxnStatusFilter;
  sort: "desc" | "asc";
  txnSearch: string;
  rows: LedgerDisplayRow[];
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  sortLimitedNotice: boolean;
  printPreparing: boolean;
  printBusy: boolean;
  onDatePresetChange: (preset: LedgerDatePreset) => void;
  onDateRangeChange: (range: { fromDate: string; toDate: string }) => void;
  onTxnTypeChange: (value: LedgerTxnTypeFilter) => void;
  onTxnStatusChange: (value: LedgerTxnStatusFilter) => void;
  onSortChange: (value: "desc" | "asc") => void;
  onTxnSearchChange: (value: string) => void;
  onResetTxnFilters: () => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onStartPrint: () => void;
};

function statusTone(statusCd: number): BadgeTone {
  if (statusCd === STATUS_POSTED) return "success";
  if (statusCd === STATUS_PENDING) return "warning";
  if (statusCd === STATUS_REJECTED) return "danger";
  return "neutral";
}

const PRESETS: readonly LedgerDatePreset[] = [
  "all",
  "today",
  "this_month",
  "last_month",
  "fin_year",
];

export function MemberLedgerTransactionTable({
  account,
  businessDate,
  datePreset,
  financialYearAvailable,
  usesMemberLedgerTransactions,
  summary,
  pageSummary,
  fromDate,
  toDate,
  dateError,
  txnType,
  txnStatus,
  sort,
  txnSearch,
  rows,
  total,
  page,
  pageSize,
  loading,
  sortLimitedNotice,
  printPreparing,
  printBusy,
  onDatePresetChange,
  onDateRangeChange,
  onTxnTypeChange,
  onTxnStatusChange,
  onSortChange,
  onTxnSearchChange,
  onResetTxnFilters,
  onPageChange,
  onPageSizeChange,
  onStartPrint,
}: MemberLedgerTransactionTableProps) {
  const t = useTranslations("deposits.memberLedger");
  const tTxn = useTranslations("deposits.savingsTransaction");
  const tCommon = useTranslations("common");
  const format = useFormatter();

  const money = useCallback(
    (value: number | null | undefined) =>
      value == null
        ? t("dash")
        : format.number(value, {
            style: "currency",
            currency: "INR",
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }),
    [format, t],
  );

  const columns = useMemo<DataTableColumn<LedgerDisplayRow>[]>(
    () => [
      {
        id: "date",
        header: t("columns.date"),
        cell: (row) => {
          const parsed = parseYmd(row.transDate);
          return parsed
            ? format.dateTime(parsed, { month: "short", day: "numeric", year: "numeric" })
            : row.transDate || t("dash");
        },
      },
      {
        id: "transNo",
        header: t("columns.transNo"),
        cell: (row) => (
          <span className="font-medium text-foreground">{row.transNo || String(row.transId)}</span>
        ),
      },
      {
        id: "particulars",
        header: t("columns.particulars"),
        cell: (row) => {
          const modeLabel =
            row.transModeDesc ||
            (TRANS_MODES.includes(row.transMode as TransMode)
              ? tTxn(`modes.${row.transMode as TransMode}`)
              : row.transMode);
          const typeAndMode = [row.transTypeDesc, modeLabel].filter(Boolean).join(" · ");
          return (
            <span className="block min-w-0 max-w-[16rem]">
              <span className="block truncate font-medium text-foreground">
                {typeAndMode || t("dash")}
              </span>
              {row.ledgerNarration ? (
                <span className="block truncate text-xs text-muted">{row.ledgerNarration}</span>
              ) : null}
            </span>
          );
        },
      },
      {
        id: "voucher",
        header: t("columns.voucher"),
        cell: (row) => (
          <span className="text-muted">{row.voucherNo || t("dash")}</span>
        ),
      },
      {
        id: "credit",
        header: t("columns.credit"),
        align: "end",
        cell: (row) =>
          row.creditAmount > 0 ? (
            <span className="font-semibold tabular-nums text-brand-ink">
              {money(row.creditAmount)}
            </span>
          ) : (
            <span className="text-muted">{t("dash")}</span>
          ),
      },
      {
        id: "debit",
        header: t("columns.debit"),
        align: "end",
        cell: (row) =>
          row.debitAmount > 0 ? (
            <span className="font-semibold tabular-nums text-rose-700 dark:text-rose-300">
              {money(row.debitAmount)}
            </span>
          ) : (
            <span className="text-muted">{t("dash")}</span>
          ),
      },
      {
        id: "balance",
        header: t("columns.balance"),
        align: "end",
        cell: (row) => {
          if (row.statusCd === STATUS_PENDING) {
            return <span className="text-xs text-amber-700 dark:text-amber-300">{tTxn("form.sentForApproval")}</span>;
          }
          if (row.statusCd !== STATUS_POSTED) {
            return <span className="text-muted">{t("dash")}</span>;
          }
          return (
            <span className="font-semibold tabular-nums text-foreground">
              {money(row.runningBalance)}
            </span>
          );
        },
      },
      {
        id: "status",
        header: t("columns.status"),
        cell: (row) => (
          <Badge tone={statusTone(row.statusCd)} caps={false}>
            {row.statusDesc || t("dash")}
          </Badge>
        ),
      },
    ],
    [format, money, t, tTxn],
  );

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <Card className="!p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("filters.presetsLabel")}>
            {PRESETS.map((preset) => {
              const active = datePreset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  disabled={preset === "fin_year" && !financialYearAvailable}
                  title={preset === "fin_year" && !financialYearAvailable ? t("filters.finYearUnavailable") : undefined}
                  onClick={() => onDatePresetChange(preset)}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 disabled:cursor-not-allowed disabled:opacity-50 ${
                    active
                      ? "border-brand bg-brand-soft text-brand-ink"
                      : "border-border bg-surface text-muted hover:border-border-strong hover:text-foreground"
                  }`}
                >
                  {t(`filters.presets.${preset}`)}
                </button>
              );
            })}
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={RotateCcw}
            onClick={onResetTxnFilters}
          >
            {tCommon("reset")}
          </Button>
        </div>

        <div className="mt-2 grid min-w-0 grid-cols-1 items-end gap-3 sm:grid-cols-2 @[1100px]:grid-cols-[minmax(220px,1.8fr)_repeat(3,minmax(120px,1fr))_minmax(200px,1.4fr)]">
          <FormField label={t("filters.txnSearch")}>
            <div className="relative min-w-0">
              <Search
                className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-muted-soft"
                aria-hidden="true"
              />
              <Input
                id="member-ledger-txn-search"
                autoComplete="off"
                value={txnSearch}
                onChange={(event) => onTxnSearchChange(event.target.value)}
                placeholder={t("filters.txnSearchPlaceholder")}
                className="ps-9 pe-9"
                aria-label={t("filters.txnSearch")}
              />
              {txnSearch ? (
                <button
                  type="button"
                  aria-label={t("filters.clearTxnSearch")}
                  title={t("filters.clearTxnSearch")}
                  onClick={() => onTxnSearchChange("")}
                  className="absolute end-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>
          </FormField>


          <SelectField
            label={t("filters.type")}
            value={txnType}
            searchable={false}
            clearable={false}
            onChange={(value) => onTxnTypeChange((value as LedgerTxnTypeFilter) || "")}
            options={[
              { value: "", label: t("filters.typeAll") },
              { value: "1", label: t("filters.typeDeposit") },
              { value: "2", label: t("filters.typeWithdrawal") },
            ]}
          />

          <SelectField
            label={t("filters.status")}
            value={txnStatus}
            searchable={false}
            clearable={false}
            onChange={(value) =>
              onTxnStatusChange((value as LedgerTxnStatusFilter) || "posted")
            }
            options={[
              { value: "posted", label: t("filters.statusPosted") },
              { value: "posted_pending", label: t("filters.statusPostedPending") },
              { value: "pending", label: t("filters.statusPendingOnly") },
              { value: "rejected", label: t("filters.statusRejectedOnly") },
            ]}
          />

          <SelectField
            label={t("filters.sort")}
            value={sort}
            searchable={false}
            clearable={false}
            onChange={(value) => onSortChange(value === "asc" ? "asc" : "desc")}
            options={[
              { value: "desc", label: t("filters.newest") },
              { value: "asc", label: t("filters.passbook") },
            ]}
          />

          <FormField label={t("filters.dateRange")} className="sm:col-span-2 @[1100px]:col-span-1">
            <DateRangePicker
              label={t("filters.dateRange")}
              fromLabel={t("filters.from")}
              toLabel={t("filters.to")}
              placeholder={t("print.allDates")}
              value={{ fromDate, toDate }}
              max={businessDate}
              onChange={onDateRangeChange}
            />
          </FormField>
        </div>
      </Card>

      {dateError ? <Alert tone="error">{t("dateOrder")}</Alert> : null}
      {sortLimitedNotice ? <Alert tone="info">{t("filters.sortLimitedNotice")}</Alert> : null}

      {account && !loading && usesMemberLedgerTransactions && summary && !fromDate && summary.openingEntryMatched === false && summary.accountOpeningDeposit != null ? <Alert tone="warning">{t("summary.openingMismatch", { amount: money(summary.accountOpeningDeposit) })}</Alert> : null}
      {account && !loading && usesMemberLedgerTransactions && summary && ((datePreset === "fin_year" && fromDate) || (!fromDate && summary.openingEntryMatched === true && summary.openingDate)) ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-4 py-3 text-sm">
          <span className="font-medium">{t("summary.byBalance")} · {fromDate || summary.openingDate}</span>
          <span className="font-semibold tabular-nums">{money(summary.openingBalance)}</span>
        </div>
      ) : null}
      {account && !loading && pageSummary?.firstDate && pageSummary.lastDate ? (
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 rounded-xl border border-border bg-surface px-4 py-2 text-xs text-muted">
          <span>{t("summary.pageRange", { first: apiDateToIso(pageSummary.firstDate) ?? pageSummary.firstDate, last: apiDateToIso(pageSummary.lastDate) ?? pageSummary.lastDate })}</span>
          <span>{t("summary.pageOpening")}: <strong className="text-foreground">{money(pageSummary.openingBalance)}</strong></span>
          <span>{t("summary.pageClosing")}: <strong className="text-foreground">{money(pageSummary.closingBalance)}</strong></span>
        </div>
      ) : null}

      <DataTable
        data={account ? rows : []}
        columns={columns}
        getRowKey={(row) => String(row.transId)}
        getRowClassName={(row) =>
          row.statusCd === STATUS_REJECTED ? "line-through opacity-65" : undefined
        }
        loading={account != null && loading}
        minWidth="720px"
        emptyTitle={account ? t("emptyTitle") : t("selectAccount")}
        emptyMessage={account ? t("emptyMessage") : t("selectAccountHint")}
        title={
          account ? (
            <span className="inline-flex items-center gap-2">
              <BookMarked className="h-4 w-4 text-muted" aria-hidden="true" />
              <span>
                {t("accountTitle", {
                  account: getAccountDisplayNumber(account) || t("dash"),
                  holder: account.holderName || account.primaryName || t("dash"),
                })}
              </span>
            </span>
          ) : undefined
        }
        actions={
          account ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={Printer}
              loading={printPreparing}
              disabled={printBusy || loading || (total === 0 && !(usesMemberLedgerTransactions && summary && ((datePreset === "fin_year" && fromDate) || (!fromDate && summary.openingEntryMatched === true && summary.openingDate)))) || dateError}
              onClick={onStartPrint}
            >
              {printPreparing ? tTxn("print.preparing") : t("print.previewButton")}
            </Button>
          ) : undefined
        }
        pagination={
          account
            ? {
                page,
                pageSize,
                total,
                pageSizeOptions: [20, 50, 100],
                onPageChange,
                onPageSizeChange,
              }
            : undefined
        }
      />
    </div>
  );
}
