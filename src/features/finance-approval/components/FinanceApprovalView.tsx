"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Banknote,
  CheckCircle2,
  Clock3,
  Eye,
  Landmark,
  RefreshCw,
  ShieldCheck,
  UserRound,
  Users,
  UsersRound,
  XCircle,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionTabs, type SectionTab } from "@/components/shared/SectionTabs";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { FormField, SelectField, TextField } from "@/components/ui/Form";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { Textarea } from "@/components/ui/Textarea";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import {
  fetchFinanceApprovals,
  isFinanceApprovalClientError,
  submitFinanceApprovalAction,
} from "../services/finance-approval-client";
import { DepositBatchApprovalPanel } from "./DepositBatchApprovalPanel";
import { VoucherApprovalDetailModal } from "./VoucherApprovalDetailModal";
import { isVoucherApprovalPage } from "../types/finance-approval.types";
import type {
  FinanceApprovalItem,
  FinanceApprovalItemType,
  FinanceApprovalPage,
} from "../types/finance-approval.types";

type Props = {
  approvalPage: FinanceApprovalPage;
  isHead: boolean;
  branchId: number | null;
  branchName: string;
  savingsWritesEnabled: boolean;
  settlementWritesEnabled: boolean;
};

type Decision = {
  item: FinanceApprovalItem;
  approve: boolean;
};

const typePresentation: Record<
  FinanceApprovalItemType,
  { tone: BadgeTone; icon: typeof Landmark }
> = {
  deposit_account: { tone: "violet", icon: Landmark },
  share_subscription: { tone: "info", icon: UsersRound },
  savings_transaction: { tone: "success", icon: Banknote },
  td_settlement: { tone: "amber", icon: ShieldCheck },
  savings_closure: { tone: "amber", icon: Banknote },
};

function clientMessage(error: unknown, fallback: string): string {
  if (isFinanceApprovalClientError(error)) return error.message;
  if (error instanceof Error) return error.message;
  return fallback;
}

function moneyValue(value: number | null): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function closureDetails(value: Record<string, unknown>, prefix = ""): Array<[string, string]> {
  return Object.entries(value).flatMap(([key, item]): Array<[string, string]> => {
    const label = [prefix, key.replaceAll("_", " ")].filter(Boolean).join(" · ");
    if (item == null) return [];
    if (typeof item === "object" && !Array.isArray(item)) return closureDetails(item as Record<string, unknown>, label);
    return typeof item === "object" ? [] : [[label, String(item)]];
  });
}

export function FinanceApprovalView({ approvalPage, isHead, branchId, branchName, savingsWritesEnabled, settlementWritesEnabled }: Props) {
  const format = useFormatter();
  const t = useTranslations("financeApproval");
  const tTd = useTranslations("deposits.fdSettlement");
  const tb = useTranslations("financeApproval.depositBatches");
  const tBorrowing = useTranslations("financeApproval.borrowingReceipt");
  const isDepositPage = approvalPage === "deposit";
  const searchParams = useSearchParams();
  const [depositTab, setDepositTab] = useState<"individual" | "group">(() =>
    approvalPage === "deposit" && searchParams.get("tab") === "group" ? "group" : "individual",
  );
  const [batchLoading, setBatchLoading] = useState(false);
  const isVoucher = isVoucherApprovalPage(approvalPage);
  const isBorrowing = approvalPage === "borrowings";
  const [detail, setDetail] = useState<FinanceApprovalItem | null>(null);
  const requestVersion = useRef(0);
  const decisionPending = useRef(false);
  const [rows, setRows] = useState<FinanceApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [itemType, setItemType] = useState<FinanceApprovalItemType | "">(
    () => isDepositPage && searchParams.get("item_type") === "td_settlement" ? "td_settlement" : "",
  );
  const [branchFilter, setBranchFilter] = useState("");
  const [branchOptions, setBranchOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(50);
  const [total, setTotal] = useState(0);
  const [lastPage, setLastPage] = useState(1);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [decision, setDecision] = useState<Decision | null>(null);
  const [remarks, setRemarks] = useState("");
  const [remarksError, setRemarksError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useToastText();
  const [errorMessage, setErrorMessage] = useToastText();

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAppliedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    if (!isHead) return;
    let cancelled = false;
    void fetchBranchList({ page: 1, perPage: 200, isActive: 1 })
      .then((result) => {
        if (!cancelled) {
          setBranchOptions(
            result.items.map((branch) => ({
              value: String(branch.branchId),
              label: branch.branchName,
            })),
          );
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setErrorMessage(clientMessage(error, t("branchLoadError")));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isHead, setErrorMessage, t]);

  const load = useCallback(async (signal: AbortSignal) => {
    if (isDepositPage && depositTab === "group") return;
    const version = ++requestVersion.current;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchFinanceApprovals({
        itemType: itemType || undefined,
        branchId: isHead && branchFilter ? Number(branchFilter) : undefined,
        keyword: appliedSearch || undefined,
        excludeBatched: isDepositPage ? true : undefined,
        page,
        perPage,
      }, approvalPage, signal);
      if (version !== requestVersion.current) return;
      if (page > result.meta.lastPage) {
        setRows([]);
        setTotal(result.meta.total);
        setLastPage(result.meta.lastPage);
        setPage(result.meta.lastPage);
        return;
      }
      setRows(result.items);
      setTotal(result.meta.total);
      setLastPage(result.meta.lastPage);
    } catch (error) {
      if (version === requestVersion.current) {
        setRows([]);
        setTotal(0);
        setLoadError(clientMessage(error, t("loadError")));
      }
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [approvalPage, appliedSearch, branchFilter, depositTab, isDepositPage, isHead, itemType, page, perPage, t]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => { requestVersion.current += 1; controller.abort(); };
  }, [load, refreshVersion]);

  const refreshQueue = useCallback(() => {
    requestVersion.current += 1;
    if (!(isDepositPage && depositTab === "group")) setLoading(true);
    setRefreshVersion((version) => version + 1);
  }, [depositTab, isDepositPage]);

  const openDecision = useCallback(
    (item: FinanceApprovalItem, approve: boolean) => {
      setDecision({ item, approve });
      setRemarks("");
      setRemarksError(null);
      setActionError(null);
    },
    [],
  );

  const confirmDecision = useCallback(async () => {
    if (!decision || decisionPending.current) return;
    if (!decision.approve && !remarks.trim()) {
      setRemarksError(t("remarksRequired"));
      return;
    }

    decisionPending.current = true;
    setSubmitting(true);
    setRemarksError(null);
    setActionError(null);
    try {
      const result = await submitFinanceApprovalAction({
        itemType: decision.item.itemType,
        recordId: decision.item.recordId,
        approve: decision.approve,
        remarks: remarks.trim() || undefined,
      }, approvalPage);
      if (isBorrowing) {
        setRows((current) => current.filter((row) => row.recordId !== decision.item.recordId));
      }
      setDecision(null);
      setToastMessage(result.message);
      refreshQueue();
    } catch (error) {
      const message = clientMessage(
        error,
        decision.approve ? t("approveError") : t("rejectError"),
      );
      if (isVoucher && isFinanceApprovalClientError(error) && (error.status === 404 || error.status === 409)) {
        setDecision(null);
        setErrorMessage(message);
        refreshQueue();
      } else {
        setActionError(message);
      }
    } finally {
      decisionPending.current = false;
      setSubmitting(false);
    }
  }, [approvalPage, decision, isBorrowing, isVoucher, refreshQueue, remarks, setErrorMessage, setToastMessage, t]);

  const titleKey = decision?.approve ? "approveTitle" : "rejectTitle";
  const descriptionKey = decision?.approve ? "approveDescription" : "rejectDescription";

  const money = useCallback(
    (value: number | null) =>
      value == null ? "—" : format.number(value, { style: "currency", currency: "INR" }),
    [format],
  );

  const typeLabel = useCallback(
    (type: string) => {
      if (type === "deposit_account") return t("depositAccount");
      if (type === "share_subscription") return t("shareSubscription");
      if (type === "savings_transaction") return t("savingsTransaction");
      if (type === "td_settlement") return t("tdSettlement");
      if (type === "savings_closure") return t("savingsClosure");
      return t(`pages.${approvalPage}`);
    },
    [approvalPage, t],
  );

  const paymentModeLabel = useCallback(
    (mode: number | null | undefined) => {
      if (mode == null) return null;
      if (mode === 1 || mode === 2 || mode === 3 || mode === 4) {
        return t(`paymentModes.${mode}`);
      }
      return t("paymentModeOther", { code: mode });
    },
    [t],
  );

  const typeOptions = useMemo(
    () => [
      { value: "", label: t("allTypes") },
      { value: "deposit_account", label: t("depositAccounts") },
      { value: "savings_transaction", label: t("savingsTransactions") },
      { value: "td_settlement", label: t("tdSettlements") },
      { value: "savings_closure", label: t("savingsClosure") },
    ],
    [t],
  );

  const columns = useMemo<DataTableColumn<FinanceApprovalItem>[]>(
    () => {
      const queueColumns: DataTableColumn<FinanceApprovalItem>[] = [
        {
          id: "reference",
          header: t("reference"),
          cell: (row) => (
            <div className="min-w-44">
              <p className="font-semibold text-slate-900">{row.referenceNo || `#${row.recordId}`}</p>
              <p className="mt-0.5 text-xs text-muted">{row.title || t("title")}</p>
              {row.loanFee ? <p className="mt-0.5 text-xs font-medium text-brand-ink">{row.loanFee.applicationNo || `#${row.loanFee.applicationId}`}</p> : null}
              {row.closure && <dl className="mt-2 space-y-1 text-xs text-muted">{closureDetails(row.closure).map(([key, value]) => <div key={key}><dt className="inline">{key}: </dt><dd className="inline break-all">{value}</dd></div>)}</dl>}
              {row.openingTransactionRef ? (
                <p className="mt-0.5 text-xs text-slate-700">
                  {t("openingTxnLabel", { ref: row.openingTransactionRef })}
                </p>
              ) : null}
              {row.paymentModeCode != null ? (
                <p className="mt-0.5 text-xs text-muted">
                  {t("paymentModeLabel", { mode: paymentModeLabel(row.paymentModeCode) ?? "" })}
                </p>
              ) : null}
              {row.transfer ? (
                <p className="mt-1 rounded-md border border-brand/20 bg-brand-soft px-2 py-1 text-xs font-medium text-foreground">
                  {t("transferRoute", {
                    sourceAccount: row.transfer.source.accountNo || `#${row.transfer.source.accountId}`,
                    sourceTxn: row.transfer.source.transactionNo || `#${row.transfer.source.transactionId}`,
                    destAccount: row.transfer.destination.accountNo || `#${row.transfer.destination.accountId}`,
                    destTxn: row.transfer.destination.transactionNo || `#${row.transfer.destination.transactionId}`,
                  })}
                </p>
              ) : null}
              {row.utrNo ? (
                <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                  {t("utrLabel", { utr: row.utrNo })}
                </p>
              ) : null}
            </div>
          ),
        },
        {
          id: "type",
          header: t("type"),
          cell: (row) => {
            const presentation = Object.hasOwn(typePresentation, row.itemType)
              ? typePresentation[row.itemType as FinanceApprovalItemType]
              : { tone: "neutral" as const, icon: Landmark };
            const Icon = presentation.icon;
            return (
              <Badge tone={presentation.tone} caps={false}>
                <span className="inline-flex items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5" />
                  {row.itemType === "td_settlement" && row.settlementTypeCode === 3 ? tTd("renewalTab") : typeLabel(row.itemType)}
                </span>
              </Badge>
            );
          },
        },
        {
          id: "party",
          header: t("customerBranch"),
          cell: (row) => (
            <div className="min-w-40">
              <p className="font-medium text-slate-900">{row.partyName || "—"}</p>
              <p className="mt-0.5 text-xs text-muted">{row.branchName || `Branch #${row.branchId}`}</p>
            </div>
          ),
        },
        {
          id: "amount",
          header: t("amount"),
          align: "end",
          cell: (row) => (
            <span className="font-semibold tabular-nums text-slate-900">
              {money(row.amount)}
            </span>
          ),
        },
        {
          id: "requester",
          header: t("requestedBy"),
          cell: (row) => (
            <div className="min-w-36">
              <p className="font-medium text-slate-800">{row.requestedByName || "—"}</p>
              <p className="mt-0.5 text-xs text-muted">{row.requestedAt || "—"}</p>
            </div>
          ),
        },
        {
          id: "status",
          header: t("status"),
          cell: (row) => (
            <Badge tone="warning" caps={false}>
              {row.statusDescription || t("pendingStatus")}
            </Badge>
          ),
        },
      ];
      return isVoucher ? queueColumns.filter((column) => column.id !== "type") : queueColumns;
    },
    [isVoucher, money, paymentModeLabel, t, tTd, typeLabel],
  );

  const visibleAmount = rows.reduce((sum, row) => sum + moneyValue(row.amount), 0);
  const restrictedCount = rows.filter((row) => !row.canApprove).length;
  const showGroupBatches = isDepositPage && depositTab === "group";
  const depositTabs = useMemo<SectionTab<"individual" | "group">[]>(
    () => [
      {
        id: "individual",
        title: tb("individualTab"),
        description: tb("individualHint"),
        icon: UserRound,
      },
      {
        id: "group",
        title: tb("groupTab"),
        description: tb("groupHint"),
        icon: Users,
      },
    ],
    [tb],
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t(`pages.${approvalPage}`)}
        actions={
          <Button
            type="button"
            variant="secondary"
            icon={RefreshCw}
            loading={showGroupBatches ? batchLoading : loading}
            onClick={refreshQueue}
          >
            {t("refresh")}
          </Button>
        }
      />
      <PageToast message={toastMessage} />
      <PageToast message={errorMessage} tone="error" />
      {isDepositPage && !savingsWritesEnabled && <Alert tone="warning">{t("savingsApprovalUnavailable")}</Alert>}
      {isDepositPage && !showGroupBatches && !settlementWritesEnabled && <Alert tone="warning">{t("settlementApprovalUnavailable")}</Alert>}

      {isDepositPage ? (
        <SectionTabs<"individual" | "group">
          label={tb("tabsLabel")}
          activeId={depositTab}
          tabs={depositTabs}
          onChange={(nextTab) => {
            if (nextTab === depositTab) return;
            const url = new URL(window.location.href);
            if (nextTab === "group") url.searchParams.set("tab", "group");
            else url.searchParams.delete("tab");
            window.history.replaceState(null, "", url);
            setDepositTab(nextTab);
          }}
        />
      ) : null}

      {showGroupBatches ? (
        <DepositBatchApprovalPanel
          writesEnabled={savingsWritesEnabled}
          isHead={isHead}
          branchId={branchId}
          branchName={branchName}
          branchOptions={branchOptions}
          refreshVersion={refreshVersion}
          onLoadingChange={setBatchLoading}
          onSuccessToast={setToastMessage}
          onRefresh={refreshQueue}
        />
      ) : (
        <>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                {t("pendingQueue")}
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">
                {format.number(total)}
              </p>
            </div>
            <span className="rounded-xl bg-amber-50 p-2.5 text-amber-700">
              <Clock3 className="h-5 w-5" />
            </span>
          </div>
        </div>
        <div className="rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                {t("visibleAmount")}
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">
                {money(visibleAmount)}
              </p>
            </div>
            <span className="rounded-xl bg-emerald-50 p-2.5 text-emerald-700">
              <Banknote className="h-5 w-5" />
            </span>
          </div>
        </div>
        <div className="rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                {t("restrictedActions")}
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">
                {format.number(restrictedCount)}
              </p>
            </div>
            <span className="rounded-xl bg-slate-100 p-2.5 text-slate-600">
              <ShieldCheck className="h-5 w-5" />
            </span>
          </div>
        </div>
      </div>

      <FilterPanel
        onReset={() => {
          setSearch("");
          setAppliedSearch("");
          setItemType("");
          setBranchFilter("");
          setPage(1);
        }}
      >
        <TextField
          label={t("search")}
          value={search}
          maxLength={100}
          placeholder={t("searchPlaceholder")}
          onChange={setSearch}
        />
        {approvalPage === "deposit" ? <SelectField
          label={t("type")}
          value={itemType}
          options={typeOptions}
          onChange={(value) => {
            setItemType(value as FinanceApprovalItemType | "");
            setPage(1);
          }}
        /> : null}
        {isHead ? (
          <SelectField
            label={t("branch")}
            value={branchFilter}
            options={branchOptions}
            placeholder={t("allBranches")}
            onChange={(value) => {
              setBranchFilter(value);
              setPage(1);
            }}
          />
        ) : (
          <TextField label={t("branch")} value={branchName || `#${branchId ?? "—"}`} readOnly />
        )}
      </FilterPanel>

      <DataTable
        title={t("queueTitle")}
        data={rows}
        columns={columns}
        getRowKey={(row) => `${row.itemType}:${row.recordId}`}
        loading={loading}
        error={loadError != null}
        errorMessage={loadError ?? undefined}
        onRetry={refreshQueue}
        emptyTitle={t("emptyTitle")}
        emptyMessage={t("emptyDescription")}
        minWidth="960px"
        pagination={{
          page,
          pageSize: perPage,
          total,
          totalPages: lastPage,
          pageSizeOptions: [20, 50, 100, 200],
          onPageChange: setPage,
          onPageSizeChange: (size) => {
            setPerPage(size);
            setPage(1);
          },
        }}
        rowActions={{
          header: t("decision"),
          className: "w-48",
          render: (row) => (
            <div className="flex justify-end gap-2">
              {isVoucher ? (
                <Button type="button" size="sm" variant="secondary" icon={Eye} onClick={() => setDetail(row)}>
                  {t("details")}
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="success"
                icon={CheckCircle2}
                disabled={loading || !row.canApprove || (row.itemType === "td_settlement" && !settlementWritesEnabled) || (row.itemType === "savings_transaction" && !savingsWritesEnabled)}
                tooltip={row.canApprove ? undefined : t("cannotApprove")}
                onClick={() => openDecision(row, true)}
              >
                {t("approve")}
              </Button>
              {row.itemType !== "deposit_account" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  icon={XCircle}
                  disabled={loading || row.canReject === false || !row.canApprove || (row.itemType === "td_settlement" && !settlementWritesEnabled) || (row.itemType === "savings_transaction" && !savingsWritesEnabled)}
                  tooltip={row.canReject !== false && row.canApprove ? undefined : t("cannotReject")}
                  onClick={() => openDecision(row, false)}
                >
                  {t("reject")}
                </Button>
              ) : null}
            </div>
          ),
        }}
      />

      {isVoucher && detail ? (
        <VoucherApprovalDetailModal
          page={approvalPage}
          item={detail}
          onClose={() => setDetail(null)}
        />
      ) : null}

      <ConfirmDialog
        open={decision != null}
        onClose={() => {
          if (!submitting) {
            setDecision(null);
            setActionError(null);
          }
        }}
        onConfirm={confirmDecision}
        actionType={decision?.approve ? "approve" : "reject"}
        title={isBorrowing ? tBorrowing(titleKey) : t(titleKey)}
        description={isBorrowing ? tBorrowing(descriptionKey) : t(descriptionKey)}
        itemName={
          decision
            ? `${decision.item.referenceNo || `#${decision.item.recordId}`} · ${decision.item.partyName || decision.item.title}`
            : undefined
        }
        itemType={decision ? typeLabel(decision.item.itemType) : t("title")}
        confirmLabel={decision?.approve ? t("approveConfirm") : t("rejectConfirm")}
        loading={submitting}
        disableBackdropClick={submitting}
      >
        <div className="space-y-4">
          {decision?.item.closure && <dl className="space-y-1 rounded-xl border border-border bg-surface-muted/60 px-3 py-2 text-xs text-slate-700">{closureDetails(decision.item.closure).map(([key, value]) => <div key={key}><dt className="inline font-semibold">{key}: </dt><dd className="inline break-all">{value}</dd></div>)}</dl>}
          {decision?.item.openingTransactionRef || decision?.item.paymentModeCode != null ? (
            <div className="space-y-1 rounded-xl border border-border bg-surface-muted/60 px-3 py-2 text-xs text-slate-700">
              {decision.item.openingTransactionRef ? (
                <p>{t("openingTxnLabel", { ref: decision.item.openingTransactionRef })}</p>
              ) : null}
              {decision.item.paymentModeCode != null ? (
                <p>{t("paymentModeLabel", { mode: paymentModeLabel(decision.item.paymentModeCode) ?? "" })}</p>
              ) : null}
            </div>
          ) : null}
          {decision?.item.transfer ? (
            <div className="rounded-xl border border-border bg-surface-muted/60 px-3 py-2.5 text-xs text-slate-700">
              <p>
                <span className="font-semibold text-slate-900">{t("transferSource")}:</span>{" "}
                {decision.item.transfer.source.accountNo || `#${decision.item.transfer.source.accountId}`}{" "}
                ({decision.item.transfer.source.transactionNo || `#${decision.item.transfer.source.transactionId}`})
              </p>
              <p className="mt-1">
                <span className="font-semibold text-slate-900">{t("transferDestination")}:</span>{" "}
                {decision.item.transfer.destination.accountNo || `#${decision.item.transfer.destination.accountId}`}{" "}
                ({decision.item.transfer.destination.transactionNo || `#${decision.item.transfer.destination.transactionId}`})
              </p>
            </div>
          ) : null}
          {decision?.item.utrNo ? (
            <p className="font-mono text-xs text-slate-700">
              {t("utrLabel", { utr: decision.item.utrNo })}
            </p>
          ) : null}
          {actionError ? <Alert tone="error">{actionError}</Alert> : null}
          <FormField
            label={decision?.approve ? t("remarks") : t("rejectionReason")}
            required={!decision?.approve}
            error={remarksError ?? undefined}
          >
            <Textarea
              value={remarks}
              maxLength={500}
              rows={4}
              disabled={submitting}
              placeholder={
                decision?.approve
                  ? t("approvalPlaceholder")
                  : t("rejectionPlaceholder")
              }
              onChange={(event) => {
                setRemarks(event.target.value);
                setActionError(null);
                if (event.target.value.trim()) setRemarksError(null);
              }}
            />
          </FormField>
        </div>
      </ConfirmDialog>
        </>
      )}
    </div>
  );
}
