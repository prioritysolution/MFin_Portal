"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Banknote,
  CheckCircle2,
  Clock3,
  Landmark,
  RefreshCw,
  ShieldCheck,
  UsersRound,
  XCircle,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { PageHeader } from "@/components/shared/PageHeader";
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
import type {
  FinanceApprovalItem,
  FinanceApprovalItemType,
} from "../types/finance-approval.types";

type Props = {
  isHead: boolean;
  branchId: number | null;
  branchName: string;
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
};

function clientMessage(error: unknown, fallback: string): string {
  if (isFinanceApprovalClientError(error)) return error.message;
  if (error instanceof Error) return error.message;
  return fallback;
}

function moneyValue(value: number | null): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function FinanceApprovalView({ isHead, branchId, branchName }: Props) {
  const format = useFormatter();
  const t = useTranslations("financeApproval");
  const [rows, setRows] = useState<FinanceApprovalItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [itemType, setItemType] = useState<FinanceApprovalItemType | "">("");
  const [branchFilter, setBranchFilter] = useState("");
  const [branchOptions, setBranchOptions] = useState<
    Array<{ value: string; label: string }>
  >([]);
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(50);
  const [total, setTotal] = useState(0);
  const [lastPage, setLastPage] = useState(1);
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

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchFinanceApprovals({
        itemType: itemType || undefined,
        branchId: isHead
          ? branchFilter
            ? Number(branchFilter)
            : undefined
          : branchId ?? undefined,
        keyword: appliedSearch || undefined,
        page,
        perPage,
      });
      setRows(result.items);
      setTotal(result.meta.total);
      setLastPage(result.meta.lastPage);
    } catch (error) {
      setLoadError(clientMessage(error, t("loadError")));
    } finally {
      setLoading(false);
    }
  }, [appliedSearch, branchFilter, branchId, isHead, itemType, page, perPage, t]);

  useEffect(() => {
    void load();
  }, [load]);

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
    if (!decision) return;
    if (!decision.approve && !remarks.trim()) {
      setRemarksError(t("remarksRequired"));
      return;
    }

    setSubmitting(true);
    setRemarksError(null);
    setActionError(null);
    try {
      const result = await submitFinanceApprovalAction({
        itemType: decision.item.itemType,
        recordId: decision.item.recordId,
        approve: decision.approve,
        remarks: remarks.trim() || undefined,
      });
      setDecision(null);
      setToastMessage(result.message);
      await load();
    } catch (error) {
      setActionError(
        clientMessage(
          error,
          decision.approve ? t("approveError") : t("rejectError"),
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }, [decision, load, remarks, setToastMessage, t]);

  const money = useCallback(
    (value: number | null) =>
      value == null ? "—" : format.number(value, { style: "currency", currency: "INR" }),
    [format],
  );

  const typeLabel = useCallback(
    (type: FinanceApprovalItemType) => {
      if (type === "deposit_account") return t("depositAccount");
      if (type === "share_subscription") return t("shareSubscription");
      if (type === "savings_transaction") return t("savingsTransaction");
      return t("tdSettlement");
    },
    [t],
  );

  const typeOptions = useMemo(
    () => [
      { value: "", label: t("allTypes") },
      { value: "deposit_account", label: t("depositAccounts") },
      { value: "share_subscription", label: t("shareSubscriptions") },
      { value: "savings_transaction", label: t("savingsTransactions") },
      { value: "td_settlement", label: t("tdSettlements") },
    ],
    [t],
  );

  const columns = useMemo<DataTableColumn<FinanceApprovalItem>[]>(
    () => [
      {
        id: "reference",
        header: t("reference"),
        cell: (row) => (
          <div className="min-w-44">
            <p className="font-semibold text-slate-900">{row.referenceNo || `#${row.recordId}`}</p>
            <p className="mt-0.5 text-xs text-muted">{row.title || t("title")}</p>
          </div>
        ),
      },
      {
        id: "type",
        header: t("type"),
        cell: (row) => {
          const presentation = typePresentation[row.itemType];
          const Icon = presentation.icon;
          return (
            <Badge tone={presentation.tone} caps={false}>
              <span className="inline-flex items-center gap-1.5">
                <Icon className="h-3.5 w-3.5" />
                {typeLabel(row.itemType)}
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
    ],
    [money, t, typeLabel],
  );

  const visibleAmount = rows.reduce((sum, row) => sum + moneyValue(row.amount), 0);
  const restrictedCount = rows.filter((row) => !row.canApprove).length;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Button
            type="button"
            variant="secondary"
            icon={RefreshCw}
            loading={loading}
            onClick={() => void load()}
          >
            {t("refresh")}
          </Button>
        }
      />
      <PageToast message={toastMessage} />
      <PageToast message={errorMessage} tone="error" />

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
          placeholder={t("searchPlaceholder")}
          onChange={setSearch}
        />
        <SelectField
          label={t("type")}
          value={itemType}
          options={typeOptions}
          onChange={(value) => {
            setItemType(value as FinanceApprovalItemType | "");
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
        title={t("queueTitle")}
        description={t("queueDescription")}
        data={rows}
        columns={columns}
        getRowKey={(row) => `${row.itemType}:${row.recordId}`}
        loading={loading}
        error={loadError != null}
        errorMessage={loadError ?? undefined}
        onRetry={() => void load()}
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
              <Button
                type="button"
                size="sm"
                variant="success"
                icon={CheckCircle2}
                disabled={!row.canApprove}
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
                  disabled={!row.canApprove}
                  tooltip={row.canApprove ? undefined : t("cannotReject")}
                  onClick={() => openDecision(row, false)}
                >
                  {t("reject")}
                </Button>
              ) : null}
            </div>
          ),
        }}
      />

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
        title={decision?.approve ? t("approveTitle") : t("rejectTitle")}
        description={
          decision?.approve
            ? t("approveDescription")
            : t("rejectDescription")
        }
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
    </div>
  );
}
