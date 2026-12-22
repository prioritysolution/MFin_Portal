"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Banknote,
  Clock,
  Eye,
  FileCheck2,
  Plus,
  RotateCw,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModulePageShell } from "@/components/shared/ModulePageShell";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { loanModulePage } from "@/features/loan/loan-screen.data";
import { readRescheduledAccount } from "../utils/rescheduled-readback";
import type { LoanAccount } from "@/features/lms/loan-accounts/types/loan-account.types";
import {
  fetchDisbursements,
  isDisbursementClientError,
} from "../services/disbursement-client";
import type {
  LoanDisbursementAddResult,
  LoanDisbursementReadyRow,
  LoanDisbursementRow,
} from "../types/disbursement.types";
import { getDisbursementChargeRowKey } from "../utils/disbursement-reconciliation";
import { requiresAnotherDisbursementChecker } from "../utils/checker-restriction";
import {
  emptyLmsDisbursementFilters,
  LmsDisbursementFilters,
  type LmsDisbursementFilterValues,
} from "./LmsDisbursementFilters";

const LmsDisbursementModal = dynamic(() =>
  import("./LmsDisbursementModal").then((mod) => mod.LmsDisbursementModal),
);
const LmsDisbursementApproveModal = dynamic(() =>
  import("./LmsDisbursementApproveModal").then(
    (mod) => mod.LmsDisbursementApproveModal,
  ),
);
const LmsDisbursementDetailModal = dynamic(() =>
  import("./LmsDisbursementDetailModal").then(
    (mod) => mod.LmsDisbursementDetailModal,
  ),
);

function approvalTone(status: string): BadgeTone {
  const s = status.toLowerCase();
  if (s === "approved") return "success";
  if (s === "pending") return "warning";
  if (s === "rejected") return "danger";
  return "neutral";
}

function modeTone(modeCd: number): BadgeTone {
  if (modeCd === 4) return "success";
  if (modeCd === 3) return "info";
  return "neutral";
}

type LmsDisbursementViewProps = {
  isHead?: boolean;
  branchId?: number | null;
  branchName?: string;
  currentUserId?: number | null;
};

export function LmsDisbursementView({
  isHead = false,
  branchId = null,
  branchName = "",
  currentUserId = null,
}: LmsDisbursementViewProps) {
  const t = useTranslations("loanModule.screens.disbursement");
  const tContract = useTranslations("disbursementContractUpdate");
  const tModule = useTranslations("loanModule");
  const tCommon = useTranslations("common");
  const tReady = useTranslations("disbursementReadyQueue");
  const format = useFormatter();
  const searchParams = useSearchParams();

  const urlLoanAccountId = useMemo(() => {
    const raw = Number(searchParams?.get("loan_account_id"));
    return Number.isInteger(raw) && raw > 0 ? raw : null;
  }, [searchParams]);

  const [rows, setRows] = useState<LoanDisbursementRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const initialFilters = useMemo<LmsDisbursementFilterValues>(
    () => ({
      ...emptyLmsDisbursementFilters,
      loanAccountId: urlLoanAccountId ? String(urlLoanAccountId) : "",
    }),
    [urlLoanAccountId],
  );

  const [filters, setFilters] = useState<LmsDisbursementFilterValues>(initialFilters);
  const [applied, setApplied] = useState<LmsDisbursementFilterValues>(initialFilters);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [readyRows, setReadyRows] = useState<LoanDisbursementReadyRow[]>([]);
  const [readyTotal, setReadyTotal] = useState(0);
  const [readyPage, setReadyPage] = useState(1);
  const [readyLoading, setReadyLoading] = useState(true);
  const [readyError, setReadyError] = useState<string | null>(null);
  const [readyRefresh, setReadyRefresh] = useState(0);
  const [modalAccountId, setModalAccountId] = useState<number | null>(null);

  const [selectedDisbursement, setSelectedDisbursement] =
    useState<LoanDisbursementRow | null>(null);

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalOpenEver, setAddModalOpenEver] = useState(false);
  const openAddModal = useCallback(() => {
    setModalAccountId(null);
    setAddModalOpenEver(true);
    setAddModalOpen(true);
  }, []);
  const openReadyAccount = useCallback((id: number) => {
    setModalAccountId(id);
    setAddModalOpenEver(true);
    setAddModalOpen(true);
  }, []);

  const [approveModalOpen, setApproveModalOpen] = useState(false);
  const [approveModalOpenEver, setApproveModalOpenEver] = useState(false);
  const openApproveModal = useCallback((row: LoanDisbursementRow) => {
    setSelectedDisbursement(row);
    setApproveModalOpenEver(true);
    setApproveModalOpen(true);
  }, []);

  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailModalOpenEver, setDetailModalOpenEver] = useState(false);
  const openDetailModal = useCallback((row: LoanDisbursementRow) => {
    setSelectedDisbursement(row);
    setDetailModalOpenEver(true);
    setDetailModalOpen(true);
  }, []);
  const [toastMessage, setToastMessage] = useToastText();
  const [postingResult, setPostingResult] =
    useState<LoanDisbursementAddResult | null>(null);
  const [readbackId, setReadbackId] = useState<number | null>(null);
  const [readback, setReadback] = useState<LoanAccount | null>(null);
  const [readbackError, setReadbackError] = useState(false);
  const [readbackLoading, setReadbackLoading] = useState(false);
  const refreshRescheduled = async (id: number) => {
    setReadbackId(id); setReadback(null); setReadbackError(false); setReadbackLoading(true);
    try {
      setReadback(await readRescheduledAccount(id));
    } catch { setReadbackError(true); } finally { setReadbackLoading(false); }
  };

  const loadAbortRef = useRef<AbortController | null>(null);

  const pageMeta = useMemo(
    () => loanModulePage("/lms/disbursement", "loanModule.screens.disbursement"),
    [],
  );

  const load = useCallback(async () => {
    loadAbortRef.current?.abort();
    const controller = new AbortController();
    loadAbortRef.current = controller;

    setLoading(true);
    setLoadError(null);
    try {
      const resolvedBranchId = isHead
        ? applied.branchId
          ? Number(applied.branchId)
          : undefined
        : (branchId ?? undefined);

      const loanAccId = Number(applied.loanAccountId);
      const res = await fetchDisbursements(
        {
          page,
          per_page: pageSize,
          loan_account_id:
            Number.isInteger(loanAccId) && loanAccId > 0 ? loanAccId : undefined,
          approval: applied.approval || undefined,
          branch_id: resolvedBranchId,
          payment_mode_cd: applied.paymentModeCd
            ? Number(applied.paymentModeCd)
            : undefined,
          is_final:
            applied.tranche === "final"
              ? true
              : applied.tranche === "draft"
                ? false
                : undefined,
          from_date: applied.fromDate || undefined,
          to_date: applied.toDate || undefined,
          keyword: applied.search || undefined,
        },
        controller.signal,
      );

      if (controller.signal.aborted) return;
      const items = Array.isArray(res?.items) ? res.items : [];
      setRows(items);
      setTotal(res?.total ?? items.length);
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      setLoadError(
        isDisbursementClientError(err)
          ? err.message
          : err instanceof Error
            ? err.message
            : tModule("loadError"),
      );
      setRows([]);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [applied, branchId, isHead, page, pageSize, tModule]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setReadyPage(1);
      setApplied(filters);
    }, 350);
    return () => clearTimeout(timer);
  }, [filters]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => {
      clearTimeout(timer);
      loadAbortRef.current?.abort();
    };
  }, [load]);

  useEffect(() => {
    const controller = new AbortController();
    const accountId = Number(applied.loanAccountId);
    setReadyLoading(true);
    setReadyError(null);
    void fetchDisbursements<LoanDisbursementReadyRow>({
      approval: "ready", page: readyPage, per_page: 20,
      loan_account_id: Number.isInteger(accountId) && accountId > 0 ? accountId : undefined,
      branch_id: isHead ? (applied.branchId ? Number(applied.branchId) : undefined) : (branchId ?? undefined),
      keyword: applied.search || undefined,
      from_date: applied.fromDate || undefined,
      to_date: applied.toDate || undefined,
    }, controller.signal).then((result) => {
      if (!controller.signal.aborted) { setReadyRows(result.items); setReadyTotal(result.total); }
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        setReadyRows([]); setReadyTotal(0);
        setReadyError(isDisbursementClientError(error) ? error.message : tModule("loadError"));
      }
    }).finally(() => { if (!controller.signal.aborted) setReadyLoading(false); });
    return () => controller.abort();
  }, [applied, branchId, isHead, readyPage, readyRefresh, tModule]);

  const money = useCallback(
    (val: number | null | undefined) => {
      if (val == null || !Number.isFinite(val)) return t("detail.dash");
      return format.number(val, { style: "currency", currency: "INR" });
    },
    [format, t],
  );

  // Scoped explicitly to the visible page because LoanDisbursementList meta only provides total count
  const pageMetrics = useMemo(() => {
    const totalGross = rows.reduce((acc, r) => acc + (r.gross_amount || 0), 0);
    const totalNet = rows.reduce((acc, r) => acc + (r.net_amount || 0), 0);
    const pendingCount = rows.filter(
      (r) => r.approval_status?.toLowerCase() === "pending",
    ).length;
    const finalCount = rows.filter((r) => r.is_final).length;
    return { totalGross, totalNet, pendingCount, finalCount };
  }, [rows]);

  const columns = useMemo<DataTableColumn<LoanDisbursementRow>[]>(
    () => [
      {
        id: "disbursement_no",
        header: t("columns.disbursementNo"),
        cell: (row) => (
          <div>
            <span className="block font-mono font-bold text-foreground">
              {row.disbursement_no}
            </span>
            <span className="text-[11px] text-muted">{row.disbursement_date}</span>
          </div>
        ),
      },
      {
        id: "loan_account",
        header: t("columns.loanAccount"),
        cell: (row) => (
          <div>
            <span className="block font-mono font-semibold text-foreground">
              {row.loan_account_no}
            </span>
            <span className="font-mono text-[11px] text-muted">
              {row.application_no}
            </span>
          </div>
        ),
      },
      {
        id: "borrower",
        header: t("columns.borrower"),
        cell: (row) => (
          <div>
            <span className="block font-semibold text-foreground">
              {row.member_name}
            </span>
            <span className="text-[11px] text-muted">
              {row.group_name ? `${row.group_name} · ` : ""}
              {row.branch_name}
            </span>
          </div>
        ),
      },
      {
        id: "gross",
        header: t("columns.gross"),
        align: "end",
        cell: (row) => (
          <span className="block text-right font-bold text-foreground">
            {money(row.gross_amount)}
          </span>
        ),
      },
      {
        id: "deductions",
        header: t("columns.deductions"),
        align: "end",
        cell: (row) => {
          const totalDeductions =
            (row.charge_deduction || 0) + (row.other_deduction || 0);
          return (
            <div className="text-right">
              <span className="block font-semibold text-rose-700 dark:text-rose-400">
                {totalDeductions > 0 ? `-${money(totalDeductions)}` : money(0)}
              </span>
              {row.other_deduction > 0 ? (
                <span className="text-[10px] text-muted">
                  {t("columns.otherDeductionTag", {
                    amount: money(row.other_deduction),
                  })}
                </span>
              ) : null}
            </div>
          );
        },
      },
      {
        id: "net",
        header: t("columns.net"),
        align: "end",
        cell: (row) => (
          <div className="text-right">
            <span className="block font-black text-teal-800 dark:text-teal-300">
              {money(row.net_amount)}
            </span>
            <Badge tone={modeTone(row.payment_mode_cd)}>{row.payment_mode}</Badge>
          </div>
        ),
      },
      {
        id: "tranche",
        header: t("columns.tranche"),
        cell: (row) => (
          <Badge tone={row.is_final ? "success" : "neutral"} caps>
            {row.is_final ? t("tranche.final") : t("tranche.draft")}
          </Badge>
        ),
      },
      {
        id: "status",
        header: t("columns.status"),
        cell: (row) => (
          <div>
            <Badge tone={approvalTone(row.approval_status)} caps>
              {row.approval_status}
            </Badge>
            {row.savings_post_status ? <span className="block text-xs text-muted">{tContract(row.savings_post_status)}</span> : null}
            {row.voucher_no ? (
              <span className="mt-0.5 block font-mono text-[11px] text-muted">
                {row.voucher_no}
              </span>
            ) : null}
            <span className="block text-[10px] text-muted">
              {row.approved_by_name
                ? `${row.created_by_name} → ${row.approved_by_name}`
                : row.created_by_name}
            </span>
          </div>
        ),
      },
    ],
    [money, t, tContract],
  );

  return (
    <ModulePageShell page={pageMeta}>
      <PageToast message={toastMessage} />

      {applied.loanAccountId ? (
        <Alert tone="info">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {t("handoffBanner", { accountId: applied.loanAccountId })}
            </span>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                icon={Plus}
                onClick={openAddModal}
              >
                {t("disburse")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => {
                  const next = { ...filters, loanAccountId: "" };
                  setFilters(next);
                  setApplied(next);
                }}
              >
                {t("showAllAccounts")}
              </Button>
            </div>
          </div>
        </Alert>
      ) : null}

      <div className="mb-1 flex items-center justify-between">
        <span className="text-[11px] text-muted">
          {t("metrics.pageScopeNote", { count: rows.length, total })}
        </span>
      </div>
      <div className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-3 shadow-xs">
          <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
            <Banknote className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
            {t("metrics.totalGross")}
          </span>
          <p className="mt-1 text-xl font-black text-foreground">
            {money(pageMetrics.totalGross)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3 shadow-xs">
          <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
            <Wallet className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            {t("metrics.netPaid")}
          </span>
          <p className="mt-1 text-xl font-black text-emerald-700 dark:text-emerald-300">
            {money(pageMetrics.totalNet)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3 shadow-xs">
          <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
            <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            {t("metrics.pending")}
          </span>
          <p className="mt-1 text-xl font-black text-amber-600 dark:text-amber-300">
            {pageMetrics.pendingCount}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-3 shadow-xs">
          <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
            <FileCheck2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            {t("metrics.finalSettled")}
          </span>
          <p className="mt-1 text-xl font-black text-indigo-700 dark:text-indigo-300">
            {pageMetrics.finalCount}
          </p>
        </div>
      </div>

      <LmsDisbursementFilters
        values={filters}
        isHead={isHead}
        branchName={branchName}
        onChange={setFilters}
        onReset={() => {
          setFilters(emptyLmsDisbursementFilters);
          setApplied(emptyLmsDisbursementFilters);
          setPage(1);
        }}
      />

      <DataTable
        title={tReady("title")}
        description={tReady("description")}
        data={readyRows}
        columns={[
          { id: "account", header: t("columns.loanAccount"), cell: (row) => <div><span className="block font-semibold">{row.loan_account_no}</span><span className="text-xs text-muted">{row.application_no}</span></div> },
          { id: "borrower", header: t("columns.borrower"), cell: (row) => <div><span className="block font-semibold">{row.member_name}</span><span className="text-xs text-muted">{[row.borrower_code, row.group_name, row.branch_name].filter(Boolean).join(" · ")}</span></div> },
          { id: "scheme", header: tReady("scheme"), cell: (row) => row.scheme_name || "—" },
          { id: "sanctioned", header: tReady("sanctioned"), align: "end", cell: (row) => money(Number(row.loan_amount)) },
          { id: "disbursed", header: tReady("disbursed"), align: "end", cell: (row) => money(Number(row.disbursed_amount)) },
          { id: "remaining", header: tReady("remaining"), align: "end", cell: (row) => money(Number(row.undisbursed_amount)) },
        ]}
        getRowKey={(row) => String(row.loan_account_id)}
        loading={readyLoading} error={readyError != null} errorMessage={readyError ?? undefined}
        onRetry={() => setReadyRefresh((value) => value + 1)}
        emptyTitle={tReady("emptyTitle")} emptyMessage={tReady("emptyMessage")}
        minWidth="850px"
        pagination={{ page: readyPage, pageSize: 20, total: readyTotal, onPageChange: setReadyPage }}
        rowActions={{ header: tModule("actions"), render: (row) => <Button type="button" size="sm" icon={Plus} onClick={() => openReadyAccount(row.loan_account_id)}>{t("disburse")}</Button> }}
      />

      <DataTable
        title={t("title")}
        description={t("description")}
        actions={
          <div className="flex gap-2">
            <Button
              type="button"
              variant="secondary"
              icon={RotateCw}
              onClick={() => { void load(); setReadyRefresh((value) => value + 1); }}
            >
              {tCommon("retry")}
            </Button>
            <Button
              type="button"
              icon={Plus}
              onClick={openAddModal}
            >
              {t("disburse")}
            </Button>
          </div>
        }
        data={rows}
        columns={columns}
        getRowKey={(row) => String(row.disbursement_id)}
        loading={loading}
        error={loadError != null}
        errorMessage={loadError ?? undefined}
        onRetry={() => void load()}
        emptyTitle={tModule("emptyTitle")}
        emptyMessage={tModule("emptyMessage")}
        minWidth="960px"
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
          header: tModule("actions"),
          render: (row) => {
            const isPending = row.approval_status?.toLowerCase() === "pending";
            const separateChecker = isPending && requiresAnotherDisbursementChecker(row, currentUserId);
            return (
              <div className="inline-flex flex-wrap items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  icon={Eye}
                  tooltip={t("actions.viewTooltip")}
                  onClick={() => openDetailModal(row)}
                >
                  {t("actions.view")}
                </Button>
                {isPending ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    icon={ShieldAlert}
                    disabled={separateChecker}
                    tooltip={separateChecker ? tContract("awaitingSeparateChecker") : t("actions.authorizeTooltip")}
                    onClick={() => openApproveModal(row)}
                  >
                    {t("actions.authorize")}
                  </Button>
                ) : null}
                {separateChecker ? <span className="text-xs text-muted">{tContract("awaitingSeparateChecker")}</span> : null}
              </div>
            );
          },
        }}
      />

      {(addModalOpen || addModalOpenEver) && (
        <LmsDisbursementModal
          open={addModalOpen}
          initialLoanAccountId={
            modalAccountId ?? (applied.loanAccountId ? Number(applied.loanAccountId) : urlLoanAccountId)
          }
          onClose={() => setAddModalOpen(false)}
          onSuccess={(res: LoanDisbursementAddResult, accountId: number) => {
            if (
              Array.isArray(res.charges) ||
              res.savings_transaction ||
              res.schedule_summary ||
              res.reschedule_status || res.savings_post_status ||
              res.voucher_note
            ) {
              setPostingResult(res);
            }
            void load();
            setReadyRefresh((value) => value + 1);
            if (res.reschedule_status === "rescheduled") void refreshRescheduled(accountId);
            setToastMessage(
              res.approval_status?.toLowerCase() === "pending"
                ? t("toast.pendingApproval")
                : t("toast.settled", { number: res.disbursement_no }),
            );
          }}
        />
      )}

      {(detailModalOpen || detailModalOpenEver) && (
        <LmsDisbursementDetailModal
          disbursement={selectedDisbursement}
          open={detailModalOpen}
          onClose={() => setDetailModalOpen(false)}
          onAuthorize={openApproveModal}
          currentUserId={currentUserId}
        />
      )}

      {(approveModalOpen || approveModalOpenEver) && (
        <LmsDisbursementApproveModal
          disbursement={selectedDisbursement}
          open={approveModalOpen}
          onClose={() => setApproveModalOpen(false)}
          currentUserId={currentUserId}
          onSuccess={(res) => {
            if (
              res.approval_status?.toLowerCase() !== "rejected" &&
              (Array.isArray(res.charges) ||
                res.savings_transaction ||
                res.schedule_summary ||
                res.reschedule_status || res.savings_post_status ||
                res.voucher_note)
            ) {
              setPostingResult(res);
            }
            void load();
            setReadyRefresh((value) => value + 1);
            if (res.reschedule_status === "rescheduled" && selectedDisbursement?.loan_account_id) void refreshRescheduled(selectedDisbursement.loan_account_id);
            setToastMessage(
              res.approval_status?.toLowerCase() === "rejected"
                ? t("toast.rejectedRemoved")
                : t("toast.decisionUpdated"),
            );
          }}
        />
      )}

      <Modal
        open={postingResult !== null}
        onClose={() => setPostingResult(null)}
        title={t("modal.postingSummaryTitle")}
      >
        {postingResult ? (
          <div className="space-y-3 text-xs">
            {typeof postingResult.charge_deduction === "number" && typeof postingResult.net_amount === "number" ? <p className="text-sm font-semibold text-foreground">
              {t("modal.chargesTotal", {
                amount: money(postingResult.charge_deduction),
              })}{" "}
              · {t("modal.netLabel")} {money(postingResult.net_amount)}
            </p> : null}

            {postingResult.reschedule_status ? <Alert tone={postingResult.reschedule_status === "blocked_existing_collections" || postingResult.reschedule_status === "pending_reschedule" ? "warning" : "info"}>{t("modal.rescheduleStatus")}: {postingResult.reschedule_status}</Alert> : null}
            {postingResult.reschedule_status === "rescheduled" ? <div className="space-y-2">{readbackLoading ? <p>{t("modal.readbackLoading")}</p> : readbackError ? <><Alert tone="warning">{t("modal.readbackError")}</Alert>{readbackId ? <Button type="button" onClick={() => void refreshRescheduled(readbackId)}>{tCommon("retry")}</Button> : null}</> : readback ? <p>{t("modal.readbackAmounts", { principal: readback.reportedLoanAmount == null ? "—" : money(readback.reportedLoanAmount), interest: readback.interestAmount == null ? "—" : money(readback.interestAmount), total: readback.amountReceivable == null ? "—" : money(readback.amountReceivable) })}</p> : null}</div> : null}
            {postingResult.savings_post_status ? <Alert tone={postingResult.savings_post_status === "pending_approval" ? "warning" : "info"}>{t("modal.savingsPostStatus")}: {postingResult.savings_post_status}</Alert> : null}

            {postingResult.voucher_note ? (
              <Alert tone="warning">{postingResult.voucher_note}</Alert>
            ) : null}

            {postingResult.voucher_no ? (
              <div className="rounded-lg border border-border bg-surface-muted/40 p-2.5">
                <span className="text-muted">{t("detail.voucher")}: </span>
                <span className="font-mono font-bold text-foreground">
                  {postingResult.voucher_no}
                </span>
              </div>
            ) : null}

            {postingResult.savings_transaction ? (
              <div className="space-y-1 rounded-lg border border-teal-200 bg-teal-50/70 p-3 dark:border-teal-800/60 dark:bg-teal-950/30">
                <p className="font-bold text-teal-800 dark:text-teal-300">
                  {postingResult.savings_post_status === "posted" ? t("modal.savingsCreditTitle") : postingResult.savings_post_status === "pending_approval" ? t("modal.savingsPending") : t("modal.savingsUnknown")}
                </p>
                <p>
                  {t("modal.savingsTransNo")}:{" "}
                  <strong className="font-mono">
                    {postingResult.savings_transaction.trans_no}
                  </strong>
                </p>
                {postingResult.savings_post_status === "posted" && typeof postingResult.savings_transaction.balance_after === "number" ? <p>
                  {t("modal.savingsBalanceAfter")}:{" "}
                  <strong>
                    {money(postingResult.savings_transaction.balance_after)}
                  </strong>
                </p> : null}
                {postingResult.savings_post_status === "posted" && postingResult.savings_transaction.savings_voucher ? (
                  <p>
                    {t("modal.savingsVoucherNo")}:{" "}
                    <strong className="font-mono">
                      {postingResult.savings_transaction.savings_voucher.voucher_no}
                    </strong>
                  </p>
                ) : null}
              </div>
            ) : null}

            {postingResult.schedule_summary && postingResult.reschedule_status !== "blocked_existing_collections" ? (
              <div className="rounded-lg border border-border bg-surface-muted/40 p-2.5">
                <p className="font-semibold text-foreground">
                  {postingResult.schedule_summary.message}
                </p>
                <p className="text-muted">
                  {t("modal.scheduleSummaryLine", {
                    count: postingResult.schedule_summary.installments,
                    emi: money(postingResult.schedule_summary.installment_amount),
                    finalDate: postingResult.schedule_summary.final_due_date,
                  })}
                </p>
              </div>
            ) : null}

            {postingResult.charges && postingResult.charges.length > 0 ? (
              <div className="divide-y divide-border rounded-lg border border-border">
                {postingResult.charges.map((charge, index) => (
                  <div
                    key={getDisbursementChargeRowKey(charge, index)}
                    className="flex justify-between gap-3 px-3 py-2"
                  >
                    <span>
                      {charge.charge_name}
                      {charge.member_id != null
                        ? ` · ${tContract("member")} #${charge.member_id}`
                        : ""}
                      {charge.slab_id != null ? ` · ${tContract("slab")} #${charge.slab_id}` : ""}
                      <span className="block text-muted">{charge.source} · {tContract("fee")} {money(charge.charge_amount)} · {tContract("tax")} {money(charge.tax_amount)} · {tContract("waiver")} {money(charge.waived_amount)}</span>
                    </span>
                    <span className="font-semibold">{money(charge.net_amount)}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </ModulePageShell>
  );
}
