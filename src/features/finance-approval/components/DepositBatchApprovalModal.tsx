"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, RefreshCw, XCircle } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { fetchGroupCollectionMembers } from "@/features/deposits/savings-transaction/services/savings-transaction-client";
import type {
  GroupCollectionBatch,
  GroupCollectionBatchSummary,
  GroupCollectionMember,
} from "@/features/deposits/savings-transaction/types/savings-group-collection.types";
import { formatDateDMY } from "@/lib/date-format";
import { STATUS_PENDING, STATUS_POSTED } from "@/features/deposits/savings-transaction/savings-transaction.constants";
import {
  fetchDepositBatchDetails,
  isFinanceApprovalClientError,
} from "../services/finance-approval-client";

type BatchItem = GroupCollectionBatch["items"][number];

type Props = {
  writesEnabled: boolean;
  batchSummary: GroupCollectionBatchSummary;
  branchName: string;
  onClose: () => void;
  onRequestBatchDecision: (approve: boolean) => void;
};

function statusTone(status: number): BadgeTone {
  if (status === STATUS_POSTED) return "success";
  if (status === STATUS_PENDING) return "warning";
  return "danger";
}

export function DepositBatchApprovalModal({
  writesEnabled,
  batchSummary,
  branchName,
  onClose,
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

  const money = useCallback(
    (value: number) => format.number(value, { style: "currency", currency: "INR" }),
    [format],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);

    void Promise.all([
      fetchDepositBatchDetails(batchSummary.batchId, controller.signal),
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
          isFinanceApprovalClientError(error) ? error.message : tb("loadItemsError"),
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
  const effectivePendingCount = batch
    ? batch.pendingCount
    : batchSummary.pendingCount;

  const columns: DataTableColumn<BatchItem>[] = [
    {
      id: "member",
      header: tb("member"),
      cell: (item) => {
        const member = memberById.get(item.memberId);
        return (
          <div className="min-w-36">
            <p className="font-medium text-slate-900">
              {item.memberName || member?.name || `#${item.memberId}`}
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
        const accountNo =
          item.accountNo ||
          memberById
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
        <div className="min-w-0">
          <span className="font-medium text-slate-900">
            {item.transactionNo || `#${item.transactionId}`}
          </span>
          {item.utrNo && item.utrNo !== batch?.utrNo ? (
            <p className="mt-0.5 truncate font-mono text-[11px] text-slate-600">
              {t("utrLabel", { utr: item.utrNo })}
            </p>
          ) : null}
        </div>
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
          {item.status === STATUS_POSTED
            ? tb("postedStatus")
            : item.status === STATUS_PENDING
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
                disabled={!writesEnabled || loading || loadError != null}
                onClick={() => onRequestBatchDecision(false)}
              >
                {tb("rejectBatch")}
              </Button>
              <Button
                type="button"
                variant="success"
                icon={CheckCircle2}
                disabled={!writesEnabled || loading || loadError != null}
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
            {batch?.utrNo ? (
              <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                {t("utrLabel", { utr: batch.utrNo })}
              </p>
            ) : null}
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
        />
      </div>
    </Modal>
  );
}
