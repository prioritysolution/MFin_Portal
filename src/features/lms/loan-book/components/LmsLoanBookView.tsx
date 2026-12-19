"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  CalendarClock,
  Eye,
  RotateCw,
  ShieldAlert,
  TrendingUp,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { ModulePageShell } from "@/components/shared/ModulePageShell";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DateField, SelectField, TextField } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { useBusinessDay } from "@/features/auth/hooks/useBusinessDay";
import { loanModulePage } from "@/features/loan/loan-screen.data";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import {
  fetchLoanAccountDetail,
  fetchLoanBook,
  fetchLoanMemberLedger,
  isLoanBookClientError,
} from "../services/loan-book-client";
import type {
  LoanAccountDetail,
  LoanBookRow,
  LoanBookSummary,
  LoanMemberLedgerResult,
} from "../types/loan-book.types";

type DetailTab = "overview" | "schedule" | "disbursements" | "collections" | "security" | "ledger";

function bucketTone(bucket: string, isNpa: boolean, isDefaulter: boolean): BadgeTone {
  const b = bucket.toLowerCase();
  if (isNpa || b.startsWith("npa")) return "danger";
  if (isDefaulter || b.startsWith("par")) return "warning";
  if (b === "closed") return "neutral";
  if (b === "approval_pending") return "info";
  return "success";
}

export function LmsLoanBookView({
  isHead = false,
  branchId = null,
}: {
  isHead?: boolean;
  branchId?: number | null;
}) {
  const t = useTranslations("loanModule.screens.loanBook");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const { businessDate } = useBusinessDay();

  const [rows, setRows] = useState<LoanBookRow[]>([]);
  const [total, setTotal] = useState(0);
  const [summary, setSummary] = useState<LoanBookSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [bucket, setBucket] = useState("");
  const [statusCd, setStatusCd] = useState("");
  const [branchFilter, setBranchFilter] = useState(
    !isHead && branchId ? String(branchId) : "",
  );
  const [asOnDate, setAsOnDate] = useState(businessDate);
  const [branchOptions, setBranchOptions] = useState<{ value: string; label: string }[]>([]);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [detailOpen, setDetailOpen] = useState(false);
  const [detailTab, setDetailTab] = useState<DetailTab>("overview");
  const [activeRow, setActiveRow] = useState<LoanBookRow | null>(null);
  const [detail, setDetail] = useState<LoanAccountDetail | null>(null);
  const [ledger, setLedger] = useState<LoanMemberLedgerResult | null>(null);
  const [ledgerError, setLedgerError] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const detailAbortRef = useRef<AbortController | null>(null);

  const [toastMessage] = useToastText();
  const loadAbortRef = useRef<AbortController | null>(null);

  const pageMeta = useMemo(
    () => loanModulePage("/lms/loan-book", "loanModule.screens.loanBook"),
    [],
  );

  const money = useCallback(
    (val: number | null | undefined) => {
      if (val == null || !Number.isFinite(val)) return t("dash");
      return format.number(val, { style: "currency", currency: "INR" });
    },
    [format, t],
  );

  useEffect(() => {
    if (!isHead) return;
    fetchBranchList({ page: 1, perPage: 100, isActive: 1 })
      .then((res) =>
        setBranchOptions(
          res.items.map((b) => ({ value: String(b.branchId), label: b.branchName })),
        ),
      )
      .catch(() => {});
  }, [isHead]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setAppliedSearch(search.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  const load = useCallback(async () => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;

    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetchLoanBook(
        {
          page,
          per_page: pageSize,
          keyword: appliedSearch || undefined,
          bucket: bucket || undefined,
          ln_status_cd: statusCd ? Number(statusCd) : undefined,
          branch_id: branchFilter ? Number(branchFilter) : undefined,
          as_on_date: asOnDate || undefined,
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setRows(res.items);
      setTotal(res.total);
      setSummary(res.summary);
    } catch (error) {
      if (controller.signal.aborted) return;
      setLoadError(
        isLoanBookClientError(error)
          ? error.message
          : error instanceof Error
            ? error.message
            : t("errors.loadFailed"),
      );
      setRows([]);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [appliedSearch, asOnDate, branchFilter, bucket, page, pageSize, statusCd, t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => {
      clearTimeout(timer);
      loadAbortRef.current?.abort();
    };
  }, [load]);

  const openDetailModal = useCallback(
    async (row: LoanBookRow) => {
      detailAbortRef.current?.abort();
      const controller = new AbortController();
      detailAbortRef.current = controller;

      setActiveRow(row);
      setDetailTab("overview");
      setDetail(null);
      setLedger(null);
      setLedgerError(null);
      setDetailError(null);
      setDetailOpen(true);
      setLoadingDetail(true);

      try {
        const [accDetail, ledgerOutcome] = await Promise.all([
          fetchLoanAccountDetail(
            row.loan_account_id,
            asOnDate || undefined,
            controller.signal,
          ),
          fetchLoanMemberLedger(
            { loan_account_id: row.loan_account_id },
            controller.signal,
          )
            .then((data) => ({ ok: true as const, data }))
            .catch((err: unknown) => ({ ok: false as const, err })),
        ]);
        if (controller.signal.aborted) return;
        if (accDetail.loan_account_id !== row.loan_account_id) {
          setDetailError(t("errors.detailFailed"));
          return;
        }
        setDetail(accDetail);
        if (ledgerOutcome.ok) {
          setLedger(ledgerOutcome.data);
        } else {
          setLedger(null);
          setLedgerError(
            isLoanBookClientError(ledgerOutcome.err)
              ? ledgerOutcome.err.message
              : t("errors.ledgerFailed"),
          );
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setDetailError(
          isLoanBookClientError(error)
            ? error.message
            : error instanceof Error
              ? error.message
              : t("errors.detailFailed"),
        );
      } finally {
        if (!controller.signal.aborted) setLoadingDetail(false);
      }
    },
    [asOnDate, t],
  );

  useEffect(() => {
    return () => detailAbortRef.current?.abort();
  }, []);

  const columns = useMemo<DataTableColumn<LoanBookRow>[]>(
    () => [
      {
        id: "loan_account_no",
        header: t("columns.account"),
        cell: (row) => (
          <div>
            <span className="block font-mono text-xs font-bold text-foreground">
              {row.loan_account_no}
            </span>
            <span className="text-[11px] text-muted">{row.application_no}</span>
          </div>
        ),
      },
      {
        id: "member",
        header: t("columns.borrower"),
        cell: (row) => (
          <div>
            <span className="block font-medium text-foreground">{row.member_name}</span>
            <span className="text-[11px] text-muted">
              {row.group_name ? `${row.group_name} · ` : ""}
              {row.scheme_name}
            </span>
          </div>
        ),
      },
      {
        id: "loan_amount",
        header: t("columns.sanctionedDisbursed"),
        align: "end",
        cell: (row) => (
          <div className="text-right">
            <span className="block font-semibold text-foreground">
              {money(row.loan_amount)}
            </span>
            <span className="text-[11px] text-muted">
              {t("disbursedLabel")}: {money(row.disbursed_amount)}
            </span>
          </div>
        ),
      },
      {
        id: "principal_outstanding",
        header: t("columns.outstanding"),
        align: "end",
        cell: (row) => (
          <div className="text-right">
            <span className="block font-bold text-foreground">
              {money(row.principal_outstanding)}
            </span>
            {row.overdue_amount > 0 ? (
              <span className="text-[11px] font-semibold text-red-600 dark:text-red-400">
                {t("overdueLabel")}: {money(row.overdue_amount)}
              </span>
            ) : (
              <span className="text-[11px] text-muted">
                {row.paid_installments}/{row.tenure}
              </span>
            )}
          </div>
        ),
      },
      {
        id: "next_due",
        header: t("columns.nextDue"),
        cell: (row) => (
          <div>
            <span className="block font-medium text-foreground">
              {row.next_due_date ?? t("dash")}
            </span>
            <span className="text-[11px] text-muted">
              {row.next_due_amount != null ? money(row.next_due_amount) : t("dash")}
            </span>
          </div>
        ),
      },
      {
        id: "bucket",
        header: t("columns.bucketDpd"),
        cell: (row) => (
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={bucketTone(row.bucket, row.is_npa, row.is_defaulter)} caps={false}>
              {row.bucket} ({row.dpd}d)
            </Badge>
            <Badge tone={row.ln_status_cd === 1 ? "success" : row.ln_status_cd === 3 ? "warning" : "neutral"} caps={false}>
              {row.ln_status}
            </Badge>
          </div>
        ),
      },
    ],
    [money, t],
  );

  return (
    <ModulePageShell page={pageMeta}>
      <PageToast message={toastMessage} />

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{t("metrics.totalOutstanding")}</span>
            <BookOpen className="h-4 w-4 text-teal-600 dark:text-teal-400" />
          </div>
          <p className="mt-1.5 text-lg font-bold text-foreground">
            {summary ? money(summary.total_outstanding) : t("dash")}
          </p>
          <p className="text-[11px] text-muted">
            {summary
              ? t("metrics.activeCount", {
                  active: summary.active_count,
                  total: summary.total_count,
                })
              : t("metrics.serverSummaryHint")}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{t("metrics.totalOverdue")}</span>
            <CalendarClock className="h-4 w-4 text-red-600 dark:text-red-400" />
          </div>
          <p className="mt-1.5 text-lg font-bold text-red-600 dark:text-red-400">
            {summary ? money(summary.total_overdue) : t("dash")}
          </p>
          <p className="text-[11px] text-muted">
            {summary
              ? t("metrics.currentClosed", {
                  current: summary.current_count,
                  closed: summary.closed_count,
                })
              : t("dash")}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{t("metrics.parExposure")}</span>
            <TrendingUp className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="mt-1.5 text-lg font-bold text-amber-700 dark:text-amber-300">
            {summary ? money(summary.par_amount) : t("dash")}
          </p>
          <p className="text-[11px] text-muted">
            {summary ? t("metrics.accountCount", { count: summary.par_count }) : t("dash")}
          </p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between text-xs text-muted">
            <span>{t("metrics.npaExposure")}</span>
            <ShieldAlert className="h-4 w-4 text-red-600 dark:text-red-400" />
          </div>
          <p className="mt-1.5 text-lg font-bold text-red-700 dark:text-red-300">
            {summary ? money(summary.npa_amount) : t("dash")}
          </p>
          <p className="text-[11px] text-muted">
            {summary ? t("metrics.accountCount", { count: summary.npa_count }) : t("dash")}
          </p>
        </div>
      </div>

      <FilterPanel
        onReset={() => {
          setSearch("");
          setAppliedSearch("");
          setBucket("");
          setStatusCd("");
          if (isHead) setBranchFilter("");
          setAsOnDate(businessDate);
          setPage(1);
        }}
      >
        <div className="min-w-[12rem] sm:max-w-[16rem]">
          <TextField
            label={t("filters.search")}
            value={search}
            placeholder={t("filters.searchPlaceholder")}
            onChange={setSearch}
          />
        </div>
        <div className="min-w-[9rem]">
          <SelectField
            label={t("filters.bucket")}
            value={bucket}
            options={[
              { value: "current", label: t("buckets.current") },
              { value: "par", label: t("buckets.par") },
              { value: "npa", label: t("buckets.npa") },
              { value: "closed", label: t("buckets.closed") },
              { value: "approval_pending", label: t("buckets.approvalPending") },
            ]}
            placeholder={t("filters.allBuckets")}
            onChange={(v) => {
              setBucket(v);
              setPage(1);
            }}
          />
        </div>
        <div className="min-w-[9rem]">
          <SelectField
            label={t("filters.status")}
            value={statusCd}
            options={[
              { value: "1", label: t("statuses.active") },
              { value: "2", label: t("statuses.closed") },
              { value: "3", label: t("statuses.approvalPending") },
            ]}
            placeholder={t("filters.allStatuses")}
            onChange={(v) => {
              setStatusCd(v);
              setPage(1);
            }}
          />
        </div>
        <div className="min-w-[9rem]">
          <DateField
            label={t("filters.asOnDate")}
            value={asOnDate}
            onChange={(v) => {
              setAsOnDate(v);
              setPage(1);
            }}
          />
        </div>
        {isHead && branchOptions.length > 0 ? (
          <div className="min-w-[10rem]">
            <SelectField
              label={t("filters.branch")}
              value={branchFilter}
              options={branchOptions}
              placeholder={t("filters.allBranches")}
              onChange={(v) => {
                setBranchFilter(v);
                setPage(1);
              }}
            />
          </div>
        ) : null}
      </FilterPanel>

      <DataTable
        title={t("title")}
        description={t("description")}
        actions={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={RotateCw}
            onClick={() => void load()}
          >
            {tCommon("retry")}
          </Button>
        }
        data={rows}
        columns={columns}
        getRowKey={(row) => String(row.loan_account_id)}
        loading={loading}
        error={loadError != null}
        errorMessage={loadError ?? undefined}
        onRetry={() => void load()}
        emptyTitle={t("emptyTitle")}
        emptyMessage={t("emptyMessage")}
        minWidth="920px"
        pagination={{
          page,
          pageSize,
          total,
          pageSizeOptions: [20, 50, 100],
          onPageChange: setPage,
          onPageSizeChange: (size) => {
            setPageSize(size);
            setPage(1);
          },
        }}
        rowActions={{
          header: t("columns.actions"),
          render: (row) => (
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={Eye}
                onClick={() => void openDetailModal(row)}
              >
                {t("actions.view")}
              </Button>
              <Link
                href={`/lms/repayment-schedule?loan_account_id=${row.loan_account_id}`}
                className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-2 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-surface-muted"
              >
                <span>{t("actions.schedule")}</span>
              </Link>
              {row.ln_status_cd !== 2 &&
              (row.undisbursed_amount == null || row.undisbursed_amount > 0) ? (
                <Link
                  href={`/lms/disbursement?loan_account_id=${row.loan_account_id}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-2 py-1.5 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300"
                >
                  <span>{t("actions.disburse")}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              ) : null}
            </div>
          ),
        }}
      />

      <Modal
        open={detailOpen}
        onClose={() => {
          detailAbortRef.current?.abort();
          setDetailOpen(false);
        }}
        title={t("detail.title", {
          accountNo: detail?.loan_account_no ?? activeRow?.loan_account_no ?? "",
        })}
        subtitle={
          detail
            ? `${detail.member_name} · ${detail.scheme_name} · ${detail.branch_name}`
            : activeRow
              ? `${activeRow.member_name} · ${activeRow.scheme_name}`
              : undefined
        }
        size="xl"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              {activeRow ? (
                <>
                  <Link
                    href={`/lms/repayment-schedule?loan_account_id=${activeRow.loan_account_id}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-surface-muted"
                  >
                    {t("actions.schedule")}
                  </Link>
                  {activeRow.ln_status_cd !== 2 ? (
                    <Link
                      href={`/lms/disbursement?loan_account_id=${activeRow.loan_account_id}`}
                      className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                    >
                      {t("actions.disburse")}
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </Link>
                  ) : null}
                </>
              ) : null}
            </div>
            <Button
              type="button"
              variant="secondary"
              onClick={() => setDetailOpen(false)}
            >
              {tCommon("cancel")}
            </Button>
          </div>
        }
      >
        <div className="space-y-4 text-xs">
          {detailError ? <Alert tone="error">{detailError}</Alert> : null}

          <div className="flex flex-wrap gap-1 border-b border-border pb-2">
            {(
              [
                "overview",
                "schedule",
                "disbursements",
                "collections",
                "security",
                "ledger",
              ] as DetailTab[]
            ).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setDetailTab(tab)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                  detailTab === tab
                    ? "bg-teal-600 text-white"
                    : "bg-surface-muted text-foreground hover:bg-surface-muted/80"
                }`}
              >
                {t(`detail.tabs.${tab}`)}
              </button>
            ))}
          </div>

          {loadingDetail ? (
            <p className="py-6 text-center text-muted">{t("detail.loading")}</p>
          ) : detail ? (
            <>
              {detailTab === "overview" ? (
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface-muted/30 p-4 sm:grid-cols-3">
                  <div>
                    <span className="block text-muted">{t("detail.applicationNo")}</span>
                    <span className="font-semibold text-foreground">{detail.application_no}</span>
                  </div>
                  <div>
                    <span className="block text-muted">{t("detail.sanctioned")}</span>
                    <span className="font-semibold text-foreground">{money(detail.loan_amount)}</span>
                  </div>
                  <div>
                    <span className="block text-muted">{t("detail.disbursed")}</span>
                    <span className="font-semibold text-foreground">{money(detail.disbursed_amount)}</span>
                  </div>
                  <div>
                    <span className="block text-muted">{t("detail.outstanding")}</span>
                    <span className="font-bold text-foreground">{money(detail.principal_outstanding)}</span>
                  </div>
                  <div>
                    <span className="block text-muted">{t("detail.overdue")}</span>
                    <span className="font-bold text-red-600 dark:text-red-400">
                      {money(detail.overdue_amount)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-muted">{t("detail.penaltyDue")}</span>
                    <span className="font-semibold text-foreground">{money(detail.penalty_due)}</span>
                  </div>
                  <div>
                    <span className="block text-muted">{t("detail.interestRate")}</span>
                    <span className="font-semibold text-foreground">{detail.interest_rate}%</span>
                  </div>
                  <div>
                    <span className="block text-muted">{t("detail.tenure")}</span>
                    <span className="font-semibold text-foreground">
                      {detail.paid_installments}/{detail.tenure}
                    </span>
                  </div>
                  <div>
                    <span className="block text-muted">{t("detail.fieldOfficer")}</span>
                    <span className="font-semibold text-foreground">{detail.fo_name ?? t("dash")}</span>
                  </div>
                </div>
              ) : null}

              {detailTab === "schedule" ? (
                <div className="max-h-72 overflow-auto rounded-lg border border-border">
                  <table className="w-full text-xs">
                    <thead className="bg-surface-muted text-muted">
                      <tr>
                        <th className="p-2 text-start">#</th>
                        <th className="p-2 text-start">{t("detail.dueDate")}</th>
                        <th className="p-2 text-end">{t("detail.principal")}</th>
                        <th className="p-2 text-end">{t("detail.interest")}</th>
                        <th className="p-2 text-end">{t("detail.paid")}</th>
                        <th className="p-2 text-end">{t("detail.balanceDue")}</th>
                        <th className="p-2 text-start">{t("detail.status")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {(detail.mappedSchedule ?? []).map((s) => (
                        <tr key={`${s.scheduleId}-${s.installmentNo}`}>
                          <td className="p-2 font-mono">{s.installmentNo}</td>
                          <td className="p-2">{s.dueDate}</td>
                          <td className="p-2 text-end">{money(s.principalDue)}</td>
                          <td className="p-2 text-end">{money(s.interestDue)}</td>
                          <td className="p-2 text-end">{money(s.paidAmount)}</td>
                          <td className="p-2 text-end">{money(s.balanceDue)}</td>
                          <td className="p-2">{s.status}</td>
                        </tr>
                      ))}
                      {(detail.mappedSchedule ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-4 text-center text-muted">
                            {t("detail.emptySection")}
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {detailTab === "disbursements" ? (
                <div className="max-h-72 overflow-auto rounded-lg border border-border">
                  <table className="w-full text-xs">
                    <thead className="bg-surface-muted text-muted">
                      <tr>
                        <th className="p-2 text-start">{t("detail.refNo")}</th>
                        <th className="p-2 text-start">{t("detail.date")}</th>
                        <th className="p-2 text-end">{t("detail.gross")}</th>
                        <th className="p-2 text-end">{t("detail.net")}</th>
                        <th className="p-2 text-start">{t("detail.mode")}</th>
                        <th className="p-2 text-start">{t("detail.status")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {(detail.disbursements ?? []).map((d) => (
                        <tr key={d.disbursement_id}>
                          <td className="p-2 font-mono">{d.disbursement_no}</td>
                          <td className="p-2">{d.disbursement_date}</td>
                          <td className="p-2 text-end">{money(d.gross_amount)}</td>
                          <td className="p-2 text-end font-semibold">{money(d.net_amount)}</td>
                          <td className="p-2">{d.payment_mode}</td>
                          <td className="p-2">
                            {d.approval_status} · {d.status}
                          </td>
                        </tr>
                      ))}
                      {(detail.disbursements ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={6} className="p-4 text-center text-muted">
                            {t("detail.emptySection")}
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {detailTab === "collections" ? (
                <div className="space-y-3">
                  <div className="max-h-60 overflow-auto rounded-lg border border-border">
                    <table className="w-full text-xs">
                      <thead className="bg-surface-muted text-muted">
                        <tr>
                          <th className="p-2 text-start">{t("detail.refNo")}</th>
                          <th className="p-2 text-start">{t("detail.date")}</th>
                          <th className="p-2 text-end">{t("detail.principal")}</th>
                          <th className="p-2 text-end">{t("detail.interest")}</th>
                          <th className="p-2 text-end">{t("detail.total")}</th>
                          <th className="p-2 text-start">{t("detail.status")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {(detail.collections ?? []).map((c, idx) => (
                          <tr key={String(c.collection_id ?? idx)}>
                            <td className="p-2 font-mono">{String(c.trans_no ?? "—")}</td>
                            <td className="p-2">{String(c.collection_date ?? "—")}</td>
                            <td className="p-2 text-end">
                              {money(typeof c.principal_collected === "number" ? c.principal_collected : null)}
                            </td>
                            <td className="p-2 text-end">
                              {money(typeof c.interest_collected === "number" ? c.interest_collected : null)}
                            </td>
                            <td className="p-2 text-end font-semibold">
                              {money(typeof c.total_collected === "number" ? c.total_collected : null)}
                            </td>
                            <td className="p-2">{String(c.tr_status ?? "—")}</td>
                          </tr>
                        ))}
                        {(detail.collections ?? []).length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-4 text-center text-muted">
                              {t("detail.emptySection")}
                            </td>
                          </tr>
                        ) : null}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              {detailTab === "security" ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-lg border border-border p-3">
                    <h4 className="mb-1.5 font-bold text-foreground">
                      {t("detail.chargesCount", { count: (detail.charges ?? []).length })}
                    </h4>
                    <ul className="space-y-1 text-muted">
                      {(detail.charges ?? []).map((c, idx) => (
                        <li key={`${c.loan_charge_id ?? idx}`}>
                          {c.charge_name} — {money(c.net_amount)} ({c.deduct_during})
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="rounded-lg border border-border p-3">
                    <h4 className="mb-1.5 font-bold text-foreground">
                      {t("detail.guarantorsCount", { count: (detail.guarantors ?? []).length })} /{" "}
                      {t("detail.mortgagesCount", { count: (detail.mortgages ?? []).length })}
                    </h4>
                    <ul className="space-y-1 text-muted">
                      {(detail.guarantors ?? []).map((g, idx) => (
                        <li key={`g-${g.loan_guarantor_id ?? g.guarantor_id ?? idx}`}>
                          {g.guarantor_name} ({g.relationship_with_borrower || "Guarantor"})
                        </li>
                      ))}
                      {(detail.mortgages ?? []).map((m, idx) => (
                        <li key={`m-${m.mortgage_id ?? idx}`}>
                          {m.collateral_type || m.mortgage_description} — {money(m.market_value)}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : null}

              {detailTab === "ledger" ? (
                <div className="space-y-2">
                  {ledgerError ? <Alert tone="error">{ledgerError}</Alert> : null}
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/40 px-3 py-2">
                    <span>
                      {t("detail.openingBalance")}:{" "}
                      <strong>{money(ledger?.opening_balance)}</strong>
                    </span>
                    <span>
                      {t("detail.closingBalance")}:{" "}
                      <strong>{money(ledger?.closing_balance)}</strong>
                    </span>
                  </div>
                  <div className="max-h-64 overflow-auto rounded-lg border border-border">
                    <table className="w-full text-xs">
                      <thead className="bg-surface-muted text-muted">
                        <tr>
                          <th className="p-2 text-start">{t("detail.date")}</th>
                          <th className="p-2 text-start">{t("detail.refNo")}</th>
                          <th className="p-2 text-start">{t("detail.narration")}</th>
                          <th className="p-2 text-end">{t("detail.debit")}</th>
                          <th className="p-2 text-end">{t("detail.credit")}</th>
                          <th className="p-2 text-end">{t("detail.balance")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {(ledger?.entries ?? []).map((entry, idx) => (
                          <tr key={`${entry.ref_no}-${idx}`}>
                            <td className="p-2">{entry.entry_date || entry.date}</td>
                            <td className="p-2 font-mono">{entry.ref_no}</td>
                            <td className="p-2">{entry.narration}</td>
                            <td className="p-2 text-end">{money(entry.debit)}</td>
                            <td className="p-2 text-end">{money(entry.credit)}</td>
                            <td className="p-2 text-end font-semibold">{money(entry.balance)}</td>
                          </tr>
                        ))}
                        {(ledger?.entries ?? []).length === 0 ? (
                          <tr>
                            <td colSpan={6} className="p-4 text-center text-muted">
                              {t("detail.emptySection")}
                            </td>
                          </tr>
                        ) : null}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </Modal>
    </ModulePageShell>
  );
}
