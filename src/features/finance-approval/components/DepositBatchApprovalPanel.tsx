"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Banknote,
  CheckCircle2,
  Clock3,
  Eye,
  Layers,
  XCircle,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { FormField, SelectField, TextField } from "@/components/ui/Form";
import { Textarea } from "@/components/ui/Textarea";
import {
  fetchGroupCollectionBatch,
  fetchGroupCollectionBatches,
  isSavingsTransactionClientError,
} from "@/features/deposits/savings-transaction/services/savings-transaction-client";
import type {
  GroupCollectionBatchSummary,
  GroupCollectionType,
} from "@/features/deposits/savings-transaction/types/savings-group-collection.types";
import { formatDateDMY } from "@/lib/date-format";
import {
  isFinanceApprovalClientError,
  submitFinanceApprovalAction,
} from "../services/finance-approval-client";
import { DepositBatchApprovalModal } from "./DepositBatchApprovalModal";

type BranchOption = { value: string; label: string };

type Props = {
  isHead: boolean;
  branchId: number | null;
  branchName: string;
  branchOptions: BranchOption[];
  refreshVersion: number;
  onLoadingChange?: (loading: boolean) => void;
  onSuccessToast: (message: string) => void;
  onRefresh: () => void;
};

type BatchDecision = {
  batch: GroupCollectionBatchSummary;
  approve: boolean;
};

const FETCH_PAGE_SIZE = 200;

export function DepositBatchApprovalPanel({
  isHead,
  branchId,
  branchName,
  branchOptions,
  refreshVersion,
  onLoadingChange,
  onSuccessToast,
  onRefresh,
}: Props) {
  const t = useTranslations("financeApproval");
  const tb = useTranslations("financeApproval.depositBatches");
  const format = useFormatter();

  const requestVersion = useRef(0);
  const decisionPending = useRef(false);

  const [batches, setBatches] = useState<GroupCollectionBatchSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [transTypeCd, setTransTypeCd] = useState<"" | "1" | "2">("");
  const [branchFilter, setBranchFilter] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);

  const [reviewingBatch, setReviewingBatch] = useState<GroupCollectionBatchSummary | null>(
    null,
  );
  const [decision, setDecision] = useState<BatchDecision | null>(null);
  const [remarks, setRemarks] = useState("");
  const [remarksError, setRemarksError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const money = useCallback(
    (value: number) => format.number(value, { style: "currency", currency: "INR" }),
    [format],
  );

  const branchNameMap = useMemo(
    () => new Map(branchOptions.map((option) => [Number(option.value), option.label])),
    [branchOptions],
  );

  const resolveBranchLabel = useCallback(
    (rowBranchId: number) =>
      branchNameMap.get(rowBranchId) ||
      (branchId === rowBranchId && branchName ? branchName : `Branch #${rowBranchId}`),
    [branchId, branchName, branchNameMap],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAppliedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    onLoadingChange?.(loading);
  }, [loading, onLoadingChange]);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const version = ++requestVersion.current;
      setLoading(true);
      setLoadError(null);
      try {
        const result = await fetchGroupCollectionBatches(
          {
            transactionType: transTypeCd
              ? (Number(transTypeCd) as GroupCollectionType)
              : undefined,
            keyword: appliedSearch || undefined,
            page: 1,
            perPage: FETCH_PAGE_SIZE,
          },
          signal,
        );
        if (version !== requestVersion.current || signal?.aborted) return;
        const pendingOnly = result.items.filter((row) => row.pendingCount > 0);
        setBatches(pendingOnly);
      } catch (error) {
        if (version !== requestVersion.current || signal?.aborted) return;
        setBatches([]);
        setLoadError(
          isSavingsTransactionClientError(error) ? error.message : tb("loadError"),
        );
      } finally {
        if (version === requestVersion.current && !signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [appliedSearch, tb, transTypeCd],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => {
      controller.abort();
      requestVersion.current += 1;
    };
  }, [load, refreshVersion]);

  const visibleBatches = useMemo(() => {
    if (!isHead || !branchFilter) return batches;
    const selectedBranch = Number(branchFilter);
    return batches.filter((row) => row.branchId === selectedBranch);
  }, [batches, branchFilter, isHead]);

  const total = visibleBatches.length;
  const lastPage = Math.max(1, Math.ceil(total / perPage));
  const currentPage = Math.min(page, lastPage);
  const pagedBatches = useMemo(
    () => visibleBatches.slice((currentPage - 1) * perPage, currentPage * perPage),
    [currentPage, perPage, visibleBatches],
  );

  const visibleAmount = useMemo(
    () => pagedBatches.reduce((sum, row) => sum + row.totalAmount, 0),
    [pagedBatches],
  );
  const totalPendingTransactions = useMemo(
    () => visibleBatches.reduce((sum, row) => sum + row.pendingCount, 0),
    [visibleBatches],
  );

  const openBatchDecision = useCallback(
    (batch: GroupCollectionBatchSummary, approve: boolean) => {
      setDecision({ batch, approve });
      setRemarks("");
      setRemarksError(null);
      setActionError(null);
    },
    [],
  );

  const confirmBatchDecision = useCallback(async () => {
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
      const detail = await fetchGroupCollectionBatch(decision.batch.batchId);
      const pendingItems = detail.items.filter((item) => item.status === 2);

      if (pendingItems.length === 0) {
        setDecision(null);
        onRefresh();
        return;
      }

      let completed = 0;
      for (const item of pendingItems) {
        try {
          await submitFinanceApprovalAction(
            {
              itemType: "savings_transaction",
              recordId: item.transactionId,
              approve: decision.approve,
              remarks: remarks.trim() || undefined,
            },
            "deposit",
          );
          completed += 1;
        } catch (error) {
          const message = isFinanceApprovalClientError(error)
            ? error.message
            : decision.approve
              ? t("approveError")
              : t("rejectError");
          setActionError(
            tb("batchPartialFailure", {
              done: completed,
              total: pendingItems.length,
              recordId: item.transactionNo || item.transactionId,
              message,
            }),
          );
          onRefresh();
          return;
        }
      }

      const summaryKey = decision.approve
        ? "batchApprovedSummary"
        : "batchRejectedSummary";
      const message = tb(summaryKey, {
        done: completed,
        total: pendingItems.length,
        id: decision.batch.batchId,
      });
      setDecision(null);
      setReviewingBatch(null);
      onSuccessToast(message);
      onRefresh();
    } catch (error) {
      setActionError(
        isSavingsTransactionClientError(error)
          ? error.message
          : decision.approve
            ? t("approveError")
            : t("rejectError"),
      );
    } finally {
      decisionPending.current = false;
      setSubmitting(false);
    }
  }, [decision, onRefresh, onSuccessToast, remarks, t, tb]);

  const columns = useMemo<DataTableColumn<GroupCollectionBatchSummary>[]>(
    () => [
      {
        id: "batch",
        header: tb("batch"),
        cell: (row) => (
          <div className="min-w-40">
            <p className="font-semibold text-slate-900">
              {tb("batchTitle", { id: row.batchId })}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {row.transactionType === 2 ? tb("withdrawal") : tb("deposit")}
              {row.transactionDate ? ` · ${formatDateDMY(row.transactionDate)}` : ""}
            </p>
          </div>
        ),
      },
      {
        id: "group",
        header: tb("groupBranch"),
        cell: (row) => (
          <div className="min-w-44">
            <p className="font-medium text-slate-900">
              {row.groupName || `#${row.groupId}`}
              {row.groupCode ? ` · ${row.groupCode}` : ""}
            </p>
            <p className="mt-0.5 text-xs text-muted">
              {resolveBranchLabel(row.branchId)}
            </p>
          </div>
        ),
      },
      {
        id: "members",
        header: tb("members"),
        cell: (row) => (
          <p className="text-sm text-slate-700">
            {tb("countsSummary", {
              total: row.memberCount,
              pending: row.pendingCount,
              posted: row.postedCount,
              rejected: row.rejectedCount,
            })}
          </p>
        ),
      },
      {
        id: "amount",
        header: tb("totalAmount"),
        align: "end",
        cell: (row) => (
          <span className="font-semibold tabular-nums text-slate-900">
            {money(row.totalAmount)}
          </span>
        ),
      },
      {
        id: "status",
        header: tb("status"),
        cell: (row) => (
          <Badge tone="warning" caps={false}>
            {tb("pendingBadge", { count: row.pendingCount })}
          </Badge>
        ),
      },
    ],
    [money, resolveBranchLabel, tb],
  );

  const transTypeOptions = useMemo(
    () => [
      { value: "", label: tb("allTransactionTypes") },
      { value: "1", label: tb("deposit") },
      { value: "2", label: tb("withdrawal") },
    ],
    [tb],
  );

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                {tb("pendingBatches")}
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">
                {format.number(total)}
              </p>
            </div>
            <span className="rounded-xl bg-amber-50 p-2.5 text-amber-700">
              <Layers className="h-5 w-5" />
            </span>
          </div>
        </div>
        <div className="rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                {tb("batchAmount")}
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
                {tb("pendingTransactions")}
              </p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">
                {format.number(totalPendingTransactions)}
              </p>
            </div>
            <span className="rounded-xl bg-slate-100 p-2.5 text-slate-600">
              <Clock3 className="h-5 w-5" />
            </span>
          </div>
        </div>
      </div>

      <FilterPanel
        onReset={() => {
          setSearch("");
          setAppliedSearch("");
          setTransTypeCd("");
          setBranchFilter("");
          setPage(1);
        }}
      >
        <TextField
          label={t("search")}
          value={search}
          maxLength={100}
          placeholder={tb("searchPlaceholder")}
          onChange={setSearch}
        />
        <SelectField
          label={tb("transactionType")}
          value={transTypeCd}
          options={transTypeOptions}
          onChange={(value) => {
            setTransTypeCd((value as "" | "1" | "2") || "");
            setPage(1);
          }}
        />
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
        title={tb("queueTitle")}
        data={pagedBatches}
        columns={columns}
        getRowKey={(row) => String(row.batchId)}
        loading={loading}
        error={loadError != null}
        errorMessage={loadError ?? undefined}
        onRetry={onRefresh}
        emptyTitle={tb("emptyTitle")}
        emptyMessage={tb("emptyDescription")}
        minWidth="980px"
        pagination={{
          page: currentPage,
          pageSize: perPage,
          total,
          totalPages: lastPage,
          pageSizeOptions: [20, 50, 100],
          onPageChange: setPage,
          onPageSizeChange: (size) => {
            setPerPage(size);
            setPage(1);
          },
        }}
        rowActions={{
          header: t("decision"),
          className: "w-72",
          render: (row) => (
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={Eye}
                onClick={() => setReviewingBatch(row)}
              >
                {tb("review")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="success"
                icon={CheckCircle2}
                disabled={loading}
                onClick={() => openBatchDecision(row, true)}
              >
                {t("approve")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="danger"
                icon={XCircle}
                disabled={loading}
                onClick={() => openBatchDecision(row, false)}
              >
                {t("reject")}
              </Button>
            </div>
          ),
        }}
      />

      {reviewingBatch ? (
        <DepositBatchApprovalModal
          batchSummary={reviewingBatch}
          branchName={resolveBranchLabel(reviewingBatch.branchId)}
          onClose={() => setReviewingBatch(null)}
          onChanged={(message) => {
            onSuccessToast(message);
            onRefresh();
          }}
          onRequestBatchDecision={(approve) => openBatchDecision(reviewingBatch, approve)}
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
        onConfirm={() => void confirmBatchDecision()}
        actionType={decision?.approve ? "approve" : "reject"}
        title={decision?.approve ? tb("approveBatchTitle") : tb("rejectBatchTitle")}
        description={
          decision?.approve
            ? tb("approveBatchDescription")
            : tb("rejectBatchDescription")
        }
        itemName={
          decision
            ? `${tb("batchTitle", { id: decision.batch.batchId })} · ${decision.batch.groupName || `#${decision.batch.groupId}`} · ${money(decision.batch.totalAmount)}`
            : undefined
        }
        itemType={tb("groupTab")}
        confirmLabel={
          decision?.approve ? tb("approveBatchConfirm") : tb("rejectBatchConfirm")
        }
        loading={submitting}
        disableBackdropClick={submitting}
      >
        <div className="space-y-4">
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
  );
}
