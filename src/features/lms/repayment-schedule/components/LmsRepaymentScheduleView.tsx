"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CalendarClock,
  CalendarRange,
  CheckCircle2,
  CreditCard,
  Download,
  IndianRupee,
  Printer,
  RotateCw,
  Search,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { DataTable } from "@/components/shared/DataTable";
import type { DataTableColumn } from "@/components/shared/DataTable";
import { EmptyState } from "@/components/shared/EmptyState";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DateField } from "@/components/ui/Form";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { useBusinessDay } from "@/features/auth/hooks/useBusinessDay";
import {
  fetchLoanBook,
  isLoanBookClientError,
} from "@/features/lms/loan-book/services/loan-book-client";
import type { LoanBookRow } from "@/features/lms/loan-book/types/loan-book.types";
import { apiDateToIso, formatDateDMY } from "@/lib/date-format";
import {
  fetchRepaymentSchedule,
  isRepaymentScheduleClientError,
} from "../services/repayment-schedule-client";
import type { LoanScheduleRow } from "../types/repayment-schedule.types";
import {
  buildRepaymentScheduleCsv,
  reconcileRepaymentSchedule,
} from "../utils/schedule-reconciliation";

function scheduleStatusTone(status: string): BadgeTone {
  const s = status.toLowerCase();
  if (s === "paid") return "success";
  if (s === "due" || s === "partly paid" || s === "approval pending") return "warning";
  if (s === "overdue" || s === "unknown") return "danger";
  if (s === "closed") return "neutral";
  return "neutral";
}

function loanStatusTone(loan: LoanBookRow): BadgeTone {
  if (loan.is_npa) return "danger";
  if (loan.is_defaulter) return "warning";
  if (loan.ln_status_cd === 3) return "warning";
  if (loan.ln_status_cd === 2) return "neutral";
  return "success";
}

export function LmsRepaymentScheduleView() {
  const t = useTranslations("loanModule.screens.repaymentSchedule");
  const format = useFormatter();
  const searchParams = useSearchParams();
  const { businessDate } = useBusinessDay();

  const urlLoanAccountId = useMemo(() => {
    const raw = Number(searchParams?.get("loan_account_id"));
    return Number.isInteger(raw) && raw > 0 ? raw : null;
  }, [searchParams]);

  const [accounts, setAccounts] = useState<LoanBookRow[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [asOnDate, setAsOnDate] = useState(businessDate);
  const [selectedId, setSelectedId] = useState<number | null>(urlLoanAccountId);

  const [schedule, setSchedule] = useState<LoanScheduleRow[]>([]);
  const [scheduleAccountId, setScheduleAccountId] = useState<number | null>(null);
  const [loadingSchedule, setLoadingSchedule] = useState(false);
  const [scheduleError, setScheduleError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useToastText();

  const accountsAbortRef = useRef<AbortController | null>(null);
  const scheduleAbortRef = useRef<AbortController | null>(null);

  const money = useCallback(
    (val: number | null | undefined) => {
      if (val == null || !Number.isFinite(val)) return t("dash");
      return format.number(val, { style: "currency", currency: "INR" });
    },
    [format, t],
  );

  // Format calendar dates safely without JS Date string ambiguity on DD/MM/YYYY
  const formatCalendarDate = useCallback(
    (raw: string | null | undefined) => {
      if (!raw) return t("dash");
      const iso = apiDateToIso(raw) ?? raw;
      return formatDateDMY(iso);
    },
    [t],
  );

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => clearTimeout(timer);
  }, [query]);

  const loadAccounts = useCallback(async () => {
    accountsAbortRef.current?.abort();
    const controller = new AbortController();
    accountsAbortRef.current = controller;

    setLoadingAccounts(true);
    setAccountsError(null);
    try {
      const res = await fetchLoanBook(
        {
          page: 1,
          per_page: 100,
          as_on_date: asOnDate || undefined,
          keyword: debouncedQuery || undefined,
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setAccounts(res.items);
      setSelectedId((prev) => {
        if (prev != null && res.items.some((a) => a.loan_account_id === prev)) {
          return prev;
        }
        return res.items[0]?.loan_account_id ?? null;
      });
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      setAccounts([]);
      setSelectedId(null);
      setAccountsError(
        isLoanBookClientError(err)
          ? err.message
          : err instanceof Error
            ? err.message
            : t("errors.accountsFailed"),
      );
    } finally {
      if (!controller.signal.aborted) setLoadingAccounts(false);
    }
  }, [asOnDate, debouncedQuery, t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadAccounts();
    }, 0);
    return () => {
      clearTimeout(timer);
      accountsAbortRef.current?.abort();
    };
  }, [loadAccounts]);

  const selectedLoan = useMemo(
    () => accounts.find((a) => a.loan_account_id === selectedId) ?? null,
    [accounts, selectedId],
  );

  const loadSchedule = useCallback(async () => {
    scheduleAbortRef.current?.abort();
    if (!selectedId) {
      setSchedule([]);
      setScheduleAccountId(null);
      setScheduleError(null);
      return;
    }

    const controller = new AbortController();
    scheduleAbortRef.current = controller;
    const requestedId = selectedId;

    setLoadingSchedule(true);
    setScheduleError(null);
    setSchedule([]);
    setScheduleAccountId(null);

    try {
      const res = await fetchRepaymentSchedule(
        { loanAccountId: requestedId, asOn: asOnDate || undefined },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      if (res.loanAccountId != null && res.loanAccountId !== requestedId) {
        return;
      }
      setSchedule(res.items);
      setScheduleAccountId(requestedId);
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      setSchedule([]);
      setScheduleAccountId(null);
      setScheduleError(
        isRepaymentScheduleClientError(err)
          ? err.message
          : err instanceof Error
            ? err.message
            : t("errors.scheduleFailed"),
      );
    } finally {
      if (!controller.signal.aborted) setLoadingSchedule(false);
    }
  }, [asOnDate, selectedId, t]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadSchedule();
    }, 0);
    return () => {
      clearTimeout(timer);
      scheduleAbortRef.current?.abort();
    };
  }, [loadSchedule]);

  const reconciliation = useMemo(() => {
    if (!selectedLoan || scheduleAccountId !== selectedLoan.loan_account_id) {
      return null;
    }
    return reconcileRepaymentSchedule(schedule, {
      expectedLoanAccountId: selectedLoan.loan_account_id,
      expectedTenure: selectedLoan.tenure,
    });
  }, [schedule, scheduleAccountId, selectedLoan]);

  const paidCount = useMemo(
    () => schedule.filter((row) => row.status.toLowerCase() === "paid").length,
    [schedule],
  );
  const upcomingCount = useMemo(
    () =>
      schedule.filter((row) => {
        const s = row.status.toLowerCase();
        return s === "upcoming" || s === "due" || s === "partly paid";
      }).length,
    [schedule],
  );
  const nextDueRow = useMemo(
    () =>
      schedule.find((row) => {
        const s = row.status.toLowerCase();
        return (
          s === "overdue" ||
          s === "partly paid" ||
          s === "due" ||
          s === "upcoming"
        );
      }) ?? null,
    [schedule],
  );
  const scheduledEmi = useMemo(() => {
    if (selectedLoan?.installment_amount != null) return selectedLoan.installment_amount;
    if (nextDueRow) return nextDueRow.totalDue;
    return schedule[0]?.totalDue ?? null;
  }, [nextDueRow, schedule, selectedLoan]);

  const columns = useMemo<DataTableColumn<LoanScheduleRow>[]>(
    () => [
      {
        id: "installment",
        header: t("columns.installment"),
        className: "font-semibold text-foreground",
        cell: (row) => `#${row.installmentNo}`,
      },
      {
        id: "dueDate",
        header: t("columns.dueDate"),
        className: "text-foreground",
        cell: (row) => formatCalendarDate(row.dueDate),
      },
      {
        id: "principal",
        header: t("columns.principal"),
        align: "end",
        className: "font-medium text-foreground",
        cell: (row) => money(row.principalDue),
      },
      {
        id: "interest",
        header: t("columns.interest"),
        align: "end",
        className: "text-muted",
        cell: (row) => money(row.interestDue),
      },
      {
        id: "total",
        header: t("columns.emiTotal"),
        align: "end",
        className: "font-semibold text-foreground",
        cell: (row) => money(row.totalDue),
      },
      {
        id: "paidBreakdown",
        header: t("columns.paidBreakdown"),
        align: "end",
        cell: (row) => (
          <div className="text-right">
            <span className="block font-medium text-foreground">
              {money(row.paidAmount)}
            </span>
            <span className="text-[10px] text-muted">
              P {money(row.principalPaid)} · I {money(row.interestPaid)}
              {row.advancePaid > 0 ? ` · Adv ${money(row.advancePaid)}` : ""}
            </span>
          </div>
        ),
      },
      {
        id: "waived",
        header: t("columns.waived"),
        align: "end",
        className: "text-muted",
        cell: (row) => money(row.principalWaived + row.interestWaived),
      },
      {
        id: "balanceDue",
        header: t("columns.balanceDue"),
        align: "end",
        className: "font-semibold text-foreground",
        cell: (row) => money(row.balanceDue),
      },
      {
        id: "balance",
        header: t("columns.balance"),
        align: "end",
        className: "text-muted",
        cell: (row) => money(row.outsPrincipal),
      },
      {
        id: "receipt",
        header: t("columns.receiptNo"),
        className: "font-mono text-xs text-muted",
        cell: (row) => row.collectionTransNo || t("dash"),
      },
      {
        id: "status",
        header: t("columns.status"),
        cell: (row) => (
          <Badge tone={scheduleStatusTone(row.status)} caps={false}>
            {row.status}
          </Badge>
        ),
      },
    ],
    [formatCalendarDate, money, t],
  );

  function handleExport() {
    if (
      !selectedLoan ||
      schedule.length === 0 ||
      scheduleAccountId !== selectedLoan.loan_account_id
    ) {
      setToastMessage(t("toast.nothingToExport"));
      return;
    }
    const csv = buildRepaymentScheduleCsv(schedule);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `repayment-schedule-${selectedLoan.loan_account_no}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setToastMessage(t("toast.exported"));
  }

  function handlePrint() {
    if (
      !selectedLoan ||
      schedule.length === 0 ||
      scheduleAccountId !== selectedLoan.loan_account_id
    ) {
      setToastMessage(t("toast.nothingToPrint"));
      return;
    }
    window.print();
  }

  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
      <PageToast message={toastMessage} />

      <div className="flex flex-wrap items-end justify-between gap-3 print:hidden">
        <div className="w-full sm:w-52">
          <DateField
            label={t("asOnDateLabel")}
            value={asOnDate}
            onChange={setAsOnDate}
          />
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button
            variant="secondary"
            icon={RotateCw}
            onClick={() => {
              void loadAccounts();
              void loadSchedule();
            }}
            disabled={loadingAccounts || loadingSchedule}
          >
            {t("refresh")}
          </Button>
          <Button
            variant="secondary"
            icon={Download}
            onClick={handleExport}
            disabled={
              !selectedLoan ||
              schedule.length === 0 ||
              scheduleAccountId !== selectedLoan.loan_account_id
            }
          >
            {t("export")}
          </Button>
          <Button
            icon={Printer}
            onClick={handlePrint}
            disabled={
              !selectedLoan ||
              schedule.length === 0 ||
              scheduleAccountId !== selectedLoan.loan_account_id
            }
          >
            {t("print")}
          </Button>
        </div>
      </div>

      {selectedLoan ? (
        <div className="mb-1 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-border bg-surface p-3 shadow-xs">
            <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
              <CreditCard className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
              {t("metrics.loanAccount")}
            </span>
            <p className="mt-1 truncate font-mono text-lg font-black text-foreground">
              {selectedLoan.loan_account_no}
            </p>
            <p className="mt-0.5 truncate text-xs text-muted">
              {selectedLoan.member_name}
              {selectedLoan.group_name ? ` · ${selectedLoan.group_name}` : ""}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-3 shadow-xs">
            <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
              <IndianRupee className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              {t("metrics.sanctioned")}
            </span>
            <p className="mt-1 text-lg font-black text-foreground">
              {money(selectedLoan.loan_amount)}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {t("metrics.disbursedOutstanding", {
                disbursed: money(selectedLoan.disbursed_amount),
                outstanding: money(selectedLoan.principal_outstanding),
              })}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-3 shadow-xs">
            <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              {t("metrics.installmentsPaid")}
            </span>
            <p className="mt-1 text-lg font-black text-emerald-700 dark:text-emerald-300">
              {t("metrics.paidOfTotal", {
                paid: paidCount,
                total: schedule.length || selectedLoan.tenure || 0,
              })}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {t("metrics.upcomingHint", { count: upcomingCount })} ·{" "}
              {t("metrics.rateHint", {
                rate: format.number(selectedLoan.interest_rate, {
                  maximumFractionDigits: 2,
                }),
              })}
            </p>
          </div>
          <div className="rounded-xl border border-border bg-surface p-3 shadow-xs">
            <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
              <CalendarClock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              {t("metrics.scheduledEmi")}
            </span>
            <p className="mt-1 text-lg font-black text-amber-700 dark:text-amber-300">
              {money(scheduledEmi)}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {selectedLoan.overdue_amount > 0
                ? t("metrics.overdueHint", {
                    amount: money(selectedLoan.overdue_amount),
                  })
                : nextDueRow
                  ? t("metrics.nextDueHint", {
                      date: formatCalendarDate(nextDueRow.dueDate),
                    })
                  : t("metrics.noNextDue")}
            </p>
          </div>
        </div>
      ) : null}

      {reconciliation && !reconciliation.ok ? (
        <Alert tone="warning">{reconciliation.warnings.join(" ")}</Alert>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
        <section className="rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-card)] print:hidden">
          <h2 className="text-sm font-semibold text-foreground">
            {t("selectLoan")}
          </h2>
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-soft" />
            <input
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("searchPlaceholder")}
              className="w-full rounded-xl border border-border bg-surface-muted py-2.5 pr-3 pl-9 text-sm text-foreground outline-none focus:border-brand/40 focus:bg-surface focus:ring-4 focus:ring-brand/10"
            />
          </div>

          {accountsError ? (
            <p className="mt-3 text-xs font-medium text-rose-700 dark:text-rose-400">
              {accountsError}
            </p>
          ) : null}

          <ul className="mt-3 max-h-[420px] space-y-1.5 overflow-y-auto scrollbar-thin">
            {loadingAccounts ? (
              <li className="px-2 py-6 text-center text-xs text-muted">
                {t("loadingAccounts")}
              </li>
            ) : accounts.length === 0 ? (
              <li className="px-2 py-6 text-center text-xs text-muted">
                {t("noAccounts")}
              </li>
            ) : (
              accounts.map((row) => (
                <li key={row.loan_account_id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(row.loan_account_id)}
                    className={`w-full rounded-xl border px-3 py-2.5 text-left transition ${
                      row.loan_account_id === selectedId
                        ? "border-teal-300 bg-teal-50/70 dark:border-teal-800 dark:bg-teal-950/30"
                        : "border-transparent hover:border-border hover:bg-surface-muted"
                    }`}
                  >
                    <span className="block font-mono text-sm font-semibold text-foreground">
                      {row.loan_account_no}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {row.member_name} · {row.ln_status}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </section>

        {!selectedLoan ? (
          <div className="rounded-2xl border border-border bg-surface p-8">
            <EmptyState
              title={t("emptyTitle")}
              message={t("emptyMessage")}
            />
          </div>
        ) : (
          <DataTable
            data={schedule}
            columns={columns}
            getRowKey={(row) => `${row.scheduleId}-${row.installmentNo}`}
            minWidth="960px"
            loading={loadingSchedule}
            error={Boolean(scheduleError)}
            errorTitle={t("errors.scheduleFailed")}
            errorMessage={scheduleError ?? undefined}
            onRetry={() => {
              void loadSchedule();
            }}
            emptyTitle={t("emptyScheduleTitle")}
            emptyMessage={t("emptyScheduleMessage")}
            title={
              <span className="flex w-full flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2">
                  <CalendarRange className="h-4 w-4 text-muted" />
                  {t("tableTitle", { account: selectedLoan.loan_account_no })}
                </span>
                <Badge tone={loanStatusTone(selectedLoan)} caps={false}>
                  {selectedLoan.is_npa
                    ? t("status.npa")
                    : selectedLoan.is_defaulter
                      ? t("status.defaulter")
                      : selectedLoan.ln_status || t("status.current")}
                </Badge>
              </span>
            }
            description={t("tableDescription", {
              borrower: selectedLoan.member_name,
              branch: selectedLoan.branch_name || t("dash"),
              scheme: selectedLoan.scheme_name || t("dash"),
            })}
          />
        )}
      </div>
    </div>
  );
}
