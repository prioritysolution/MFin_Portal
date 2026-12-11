"use client";

import { memo, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Check, Eye, EyeOff, Pencil, Power, PowerOff, RotateCcw, X } from "lucide-react";
import { DataTable } from "@/components/shared/DataTable/DataTable";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { MemberKycDocument } from "@/features/onboarding/member-kyc/types/member-kyc.types";
import {
  canVerifyKycDocument,
  daysUntil,
  isRowMemberLocked,
  type TabId,
} from "../utils/customer-kyc-utils";

type CustomerKycTableProps = {
  tab: TabId;
  rows: MemberKycDocument[];
  loading: boolean;
  error: boolean;
  page: number;
  pageSize: number;
  total: number;
  lastPage: number;
  selected: string[];
  revealed: number | null;
  ownUserId: string;
  toolbar: ReactNode;
  formatDate: (value: string | null) => string;
  formatExactDateTime: (value: string | null) => string | undefined;
  formatRelativeTime: (value: string | null) => string;
  onRetry: () => void;
  onClearFilters: () => void;
  onPageChange: (next: number) => void;
  onPageSizeChange: (size: number) => void;
  onSelectionChange: (keys: string[]) => void;
  onSelectMember: (memberId: number) => void;
  onToggleReveal: (kycId: number) => void;
  onReview: (row: MemberKycDocument) => void;
  onEdit: (row: MemberKycDocument) => void;
  onStartDecision: (ids: number[], status: 0 | 1 | 2) => void;
  onToggleStatus: (row: MemberKycDocument) => void;
};

export const CustomerKycTable = memo(function CustomerKycTable({
  tab,
  rows,
  loading,
  error,
  page,
  pageSize,
  total,
  lastPage,
  selected,
  revealed,
  ownUserId,
  toolbar,
  formatDate,
  formatExactDateTime,
  formatRelativeTime,
  onRetry,
  onClearFilters,
  onPageChange,
  onPageSizeChange,
  onSelectionChange,
  onSelectMember,
  onToggleReveal,
  onReview,
  onEdit,
  onStartDecision,
  onToggleStatus,
}: CustomerKycTableProps) {
  const t = useTranslations("onboarding.customerKyc");

  return (
    <>
      <DataTable
        toolbar={toolbar}
        data={rows}
        loading={loading}
        error={error}
        onRetry={onRetry}
        emptyTitle={tab === "pending" ? t("emptyPending") : t("emptyFiltered")}
        emptyMessage={t("emptyHint")}
        emptyAction={
          <Button type="button" variant="secondary" onClick={onClearFilters}>
            {t("clearFilters")}
          </Button>
        }
        getRowKey={(row) => String(row.memberKycId)}
        getRowClassName={(row) => (row.isActive ? undefined : "opacity-60")}
        minWidth="960px"
        pagination={{
          page,
          pageSize,
          total,
          totalPages: lastPage,
          onPageChange,
          onPageSizeChange,
        }}
        selection={
          tab === "pending"
            ? {
                getRowKey: (row) => String(row.memberKycId),
                selectedKeys: selected,
                onSelectionChange,
              }
            : undefined
        }
        columns={[
          {
            id: "member",
            header: t("member"),
            cell: (row) => (
              <button
                type="button"
                className="text-start"
                onClick={() => onSelectMember(row.memberId)}
              >
                <span className="flex flex-wrap items-center gap-1.5 font-medium text-slate-900">
                  <span>{row.memberName}</span>
                  {row.memberStatusCd != null && row.memberStatusCd !== 1 ? (
                    <Badge tone="neutral">{row.memberStatusDesc || t("inactive")}</Badge>
                  ) : null}
                </span>
                <span className="block font-mono text-xs text-muted">{row.refCode}</span>
                <span className="block text-xs text-muted">{row.branchName}</span>
              </button>
            ),
          },
          {
            id: "document",
            header: t("document"),
            cell: (row) => (
              <div>
                <div className="font-medium">{row.docTypeDesc}</div>
                <div className="text-xs text-muted">
                  {row.photoPath ? t("frontReady") : t("frontMissing")} ·{" "}
                  {row.backPhotoPath ? t("backReady") : t("backMissing")}
                </div>
              </div>
            ),
          },
          {
            id: "number",
            header: t("number"),
            cell: (row) => (
              <span className="inline-flex items-center gap-1 font-mono">
                {revealed === row.memberKycId ? row.kycNo : row.kycNoMasked || row.kycNo}
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  icon={revealed === row.memberKycId ? EyeOff : Eye}
                  aria-label={revealed === row.memberKycId ? t("hideNumber") : t("showNumber")}
                  onClick={() => onToggleReveal(row.memberKycId)}
                />
              </span>
            ),
          },
          {
            id: "validity",
            header: t("validity"),
            cell: (row) => {
              const soon = daysUntil(row.expiryDate);
              return (
                <div>
                  <div>
                    {t("expires")} {formatDate(row.expiryDate)}
                  </div>
                  {row.isExpired ? <Badge tone="danger">{t("expired")}</Badge> : null}
                  {!row.isExpired && soon != null && soon >= 0 && soon <= 60 ? (
                    <Badge tone="amber">{t("expiresSoon")}</Badge>
                  ) : null}
                </div>
              );
            },
          },
          {
            id: "added",
            header: t("added"),
            cell: (row) => (
              <span title={formatExactDateTime(row.createdAt)}>
                <span>{formatRelativeTime(row.createdAt)}</span>
                <span className="block text-xs text-muted">{row.createdByName}</span>
              </span>
            ),
          },
          {
            id: "status",
            header: t("status"),
            cell: (row) => (
              <div
                title={
                  row.verifyRemarks ||
                  (row.verifiedByName
                    ? `${row.verifiedByName} · ${formatDate(row.verifiedAt)}`
                    : undefined)
                }
              >
                <Badge
                  tone={
                    !row.isActive
                      ? "neutral"
                      : row.verifyStatus === 1
                        ? "success"
                        : row.verifyStatus === 2
                          ? "danger"
                          : "amber"
                  }
                >
                  {!row.isActive
                    ? t("inactive")
                    : row.verifyStatus === 1
                      ? t("verified")
                      : row.verifyStatus === 2
                        ? t("rejected")
                        : t("pending")}
                </Badge>
                {row.verifyRemarks ? (
                  <p className="mt-1 max-w-[180px] truncate text-xs text-muted">
                    {row.verifyRemarks}
                  </p>
                ) : null}
              </div>
            ),
          },
        ]}
        rowActions={{
          header: t("actions"),
          render: (row) => {
            const memberLocked = isRowMemberLocked(row);
            const verifyAllowed = canVerifyKycDocument(row, ownUserId);
            return (
              <div className="flex justify-end gap-1">
                <Button type="button" size="sm" variant="secondary" onClick={() => onReview(row)}>
                  {t("review")}
                </Button>
                {verifyAllowed ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="success"
                    icon={Check}
                    aria-label={t("verify")}
                    onClick={() => onStartDecision([row.memberKycId], 1)}
                  />
                ) : null}
                {row.isActive && row.verifyStatus === 0 && !memberLocked ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    icon={X}
                    aria-label={t("reject")}
                    onClick={() => onStartDecision([row.memberKycId], 2)}
                  />
                ) : null}
                {row.isActive && row.verifyStatus !== 1 && !memberLocked ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    icon={Pencil}
                    aria-label={row.verifyStatus === 2 ? t("resubmit") : t("edit")}
                    onClick={() => onEdit(row)}
                  />
                ) : null}
                {row.isActive && row.verifyStatus !== 0 && !memberLocked ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    icon={RotateCcw}
                    aria-label={t("reopen")}
                    onClick={() => onStartDecision([row.memberKycId], 0)}
                  />
                ) : null}
                {!memberLocked ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    icon={row.isActive ? PowerOff : Power}
                    aria-label={row.isActive ? t("deactivate") : t("activate")}
                    onClick={() => onToggleStatus(row)}
                  />
                ) : null}
              </div>
            );
          },
        }}
      />
      {selected.length > 0 ? (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-white p-3">
          <span className="text-sm">{t("selected", { count: selected.length })}</span>
          <Button
            type="button"
            size="sm"
            variant="success"
            onClick={() => onStartDecision(selected.map(Number), 1)}
          >
            {t("verifySelected")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="danger"
            icon={X}
            onClick={() => onStartDecision(selected.map(Number), 2)}
          >
            {t("rejectSelected")}
          </Button>
        </div>
      ) : null}
    </>
  );
});
