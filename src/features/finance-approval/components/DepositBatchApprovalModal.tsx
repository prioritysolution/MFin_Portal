"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { FormField } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { Textarea } from "@/components/ui/Textarea";
import {
  fetchGroupCollectionBatch,
  fetchGroupCollectionMembers,
  isSavingsTransactionClientError,
} from "@/features/deposits/savings-transaction/services/savings-transaction-client";
import type {
  GroupCollectionBatch,
  GroupCollectionBatchSummary,
  GroupCollectionMember,
} from "@/features/deposits/savings-transaction/types/savings-group-collection.types";
import { formatDateDMY } from "@/lib/date-format";
import {
  isFinanceApprovalClientError,
  submitFinanceApprovalAction,
} from "../services/finance-approval-client";

type BatchItem = GroupCollectionBatch["items"][number];

type Props = {
  batchSummary: GroupCollectionBatchSummary;
  branchName: string;
  onClose: () => void;
  onChanged: (message: string) => void;
  onRequestBatchDecision: (approve: boolean) => void;
};

function statusTone(status: number): BadgeTone {
  if (status === 1) return "success";
  if (status === 2) return "warning";
  return "danger";
}

export function DepositBatchApprovalModal({
  batchSummary,
  branchName,
  onClose,
  onChanged,
  onRequestBatchDecision,
}: Props) {
  const t = useTranslations("financeApproval");
  const tb = useTranslations("financeApproval.depositBatches");
  const format = useFormatter();

  const [batch, setBatch] = useState<GroupCollectionBatch | null>(null);
  const [members, setMembers] = useState<GroupCollectionMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [itemDecision, setItemDecision] = useState<{ item: BatchItem; approve: boolean } | null>(
    null,
  );
  const [remarks, setRemarks] = useState("");
  const [remarksError, setRemarksError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const money = useCallback(
    (value: number) => format.number(value, { style: "currency", currency: "INR" }),
    [format],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);

    void Promise.all([
      fetchGroupCollectionBatch(batchSummary.batchId, controller.signal),
      fetchGroupCollectionMembers(batchSummary.groupId, controller.signal).catch(
        () => [] as GroupCollectionMember[],
      ),
    ])
      .then(([loadedBatch, loadedMembers]) => {
        if (controller.signal.aborted) return;
        setBatch(loadedBatch);
        setMembers(loadedMembers);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setBatch(null);
        setLoadError(
          isSavingsTransactionClientError(error) ? error.message : tb("loadItemsError"),
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [batchSummary.batchId, batchSummary.groupId, reloadKey, tb]);

  const memberById = useMemo(
    () => new Map(members.map((member) => [member.memberId, member])),
    [members],
  );

  const items = batch?.items ?? [];
  const pendingItemsCount = items.filter((item) => item.status === 2).length;
  const effectivePendingCount = batch ? pendingItemsCount : batchSummary.pendingCount;

  const confirmItemDecision = async () => {
    if (!itemDecision || submitting) return;
    if (!itemDecision.approve && !remarks.trim()) {
      setRemarksError(t("remarksRequired"));
      return;
    }

    setSubmitting(true);
    setRemarksError(null);
    setActionError(null);
    try {
      const result = await submitFinanceApprovalAction(
        {
          itemType: "savings_transaction",
          recordId: itemDecision.item.transactionId,
          approve: itemDecision.approve,
          remarks: remarks.trim() || undefined,
        },
        "deposit",
      );
      setItemDecision(null);
      setRemarks("");
      setReloadKey((value) => value + 1);
      onChanged(result.message);
    } catch (error) {
      setActionError(
        isFinanceApprovalClientError(error)
          ? error.message
          : itemDecision.approve
            ? t("approveError")
            : t("rejectError"),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const columns: DataTableColumn<BatchItem>[] = [
    {
      id: "member",
      header: tb("member"),
      cell: (item) => {
        const member = memberById.get(item.memberId);
        return (
          <div className="min-w-36">
            <p className="font-medium text-slate-900">
              {member ? member.name : `#${item.memberId}`}
            </p>
            {member?.memberNo ? (
              <p className="mt-0.5 text-xs text-muted">{member.memberNo}</p>
            ) : null}
          </div>
        );
      },
    },
    {
      id: "account",
      header: tb("account"),
      cell: (item) => {
        const accountNo = memberById
          .get(item.memberId)
          ?.accounts.find((account) => account.accountId === item.accountId)?.accountNo;
        return (
          <span className="tabular-nums text-slate-800">
            {accountNo ?? `#${item.accountId}`}
          </span>
        );
      },
    },
    {
      id: "transaction",
      header: tb("transaction"),
      cell: (item) => (
        <span className="font-medium text-slate-900">
          {item.transactionNo || `#${item.transactionId}`}
        </span>
      ),
    },
    {
      id: "amount",
      header: t("amount"),
      align: "end",
      cell: (item) => (
        <span className="font-semibold tabular-nums text-slate-900">{money(item.amount)}</span>
      ),
    },
    {
      id: "status",
      header: t("status"),
      cell: (item) => (
        <Badge tone={statusTone(item.status)} caps={false}>
          {item.status === 1
            ? tb("postedStatus")
            : item.status === 2
              ? tb("pendingStatus")
              : tb("rejectedStatus")}
        </Badge>
      ),
    },
  ];

  const title = tb("modalTitle", {
    id: batchSummary.batchId,
    group: batchSummary.groupName || `#${batchSummary.groupId}`,
  });

  return (
    <>
      <Modal
        open
        onClose={onClose}
        title={title}
        subtitle={tb("modalSubtitle")}
        size="xl"
        confirmOnClose={false}
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {effectivePendingCount > 0 ? (
              <>
                <Button
                  type="button"
                  variant="danger"
                  icon={XCircle}
                  disabled={loading}
                  onClick={() => onRequestBatchDecision(false)}
                >
                  {tb("rejectBatch")}
                </Button>
                <Button
                  type="button"
                  variant="success"
                  icon={CheckCircle2}
                  disabled={loading}
                  onClick={() => onRequestBatchDecision(true)}
                >
                  {tb("approveBatch")}
                </Button>
              </>
            ) : null}
            <Button type="button" variant="secondary" onClick={onClose}>
              {tb("close")}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-background/70 p-3 text-sm sm:grid-cols-4">
            <div>
              <p className="text-xs text-muted">{tb("groupBranch")}</p>
              <p className="font-medium text-slate-900">
                {batchSummary.groupName || `#${batchSummary.groupId}`}
                {batchSummary.groupCode ? ` · ${batchSummary.groupCode}` : ""}
              </p>
              <p className="text-xs text-muted">{branchName}</p>
            </div>
            <div>
              <p className="text-xs text-muted">{tb("transactionType")}</p>
              <p className="font-medium text-slate-900">
                {batchSummary.transactionType === 2 ? tb("withdrawal") : tb("deposit")}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted">{tb("batch")}</p>
              <p className="font-medium text-slate-900">
                {formatDateDMY(batchSummary.transactionDate)}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted">{tb("totalAmount")}</p>
              <p className="font-semibold tabular-nums text-slate-900">
                {money(batchSummary.totalAmount)}
              </p>
            </div>
          </div>

          <DataTable
            data={items}
            columns={columns}
            getRowKey={(item) => String(item.transactionId)}
            loading={loading}
            error={loadError != null}
            errorMessage={loadError ?? undefined}
            onRetry={() => setReloadKey((value) => value + 1)}
            emptyTitle={tb("noItems")}
            minWidth="720px"
            maxVisibleRows={8}
            actions={
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={RefreshCw}
                disabled={loading}
                onClick={() => setReloadKey((value) => value + 1)}
              >
                {t("refresh")}
              </Button>
            }
            rowActions={{
              header: t("decision"),
              className: "w-44",
              render: (item) =>
                item.status === 2 ? (
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="success"
                      icon={CheckCircle2}
                      onClick={() => {
                        setItemDecision({ item, approve: true });
                        setRemarks("");
                        setRemarksError(null);
                        setActionError(null);
                      }}
                    >
                      {t("approve")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="danger"
                      icon={XCircle}
                      onClick={() => {
                        setItemDecision({ item, approve: false });
                        setRemarks("");
                        setRemarksError(null);
                        setActionError(null);
                      }}
                    >
                      {t("reject")}
                    </Button>
                  </div>
                ) : (
                  <span className="block text-end text-xs text-muted">—</span>
                ),
            }}
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={itemDecision != null}
        onClose={() => {
          if (!submitting) {
            setItemDecision(null);
            setActionError(null);
          }
        }}
        onConfirm={() => void confirmItemDecision()}
        actionType={itemDecision?.approve ? "approve" : "reject"}
        title={itemDecision?.approve ? t("approveTitle") : t("rejectTitle")}
        description={
          itemDecision?.approve ? t("approveDescription") : t("rejectDescription")
        }
        itemName={
          itemDecision
            ? `${itemDecision.item.transactionNo || `#${itemDecision.item.transactionId}`} · ${money(itemDecision.item.amount)}`
            : undefined
        }
        itemType={t("savingsTransaction")}
        confirmLabel={itemDecision?.approve ? t("approveConfirm") : t("rejectConfirm")}
        loading={submitting}
        disableBackdropClick={submitting}
      >
        <div className="space-y-4">
          {actionError ? <Alert tone="error">{actionError}</Alert> : null}
          <FormField
            label={itemDecision?.approve ? t("remarks") : t("rejectionReason")}
            required={!itemDecision?.approve}
            error={remarksError ?? undefined}
          >
            <Textarea
              value={remarks}
              maxLength={500}
              rows={3}
              disabled={submitting}
              placeholder={
                itemDecision?.approve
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
