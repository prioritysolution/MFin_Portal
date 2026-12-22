"use client";

import { useMemo, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Ban, CircleCheck, Pencil } from "lucide-react";
import { DataTable } from "@/components/shared/DataTable";
import type { DataTableColumn } from "@/components/shared/DataTable";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type {
  MakerCheckerRule,
  PaginationMeta,
} from "@/features/master/maker-checker/types/maker-checker.types";

type MakerCheckerTableProps = {
  items: MakerCheckerRule[];
  meta: PaginationMeta | null;
  page: number;
  pageSize: number;
  loading: boolean;
  error: boolean;
  errorMessage?: string;
  statusBusyId?: number | null;
  roleNameById: Record<string, string>;
  voucherNameByCode: Record<string, string>;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onEdit: (row: MakerCheckerRule) => void;
  onToggleStatus: (row: MakerCheckerRule) => void;
  headerActions?: ReactNode;
};

export function MakerCheckerTable({
  items,
  meta,
  page,
  pageSize,
  loading,
  error,
  errorMessage,
  roleNameById,
  voucherNameByCode,
  onRetry,
  onPageChange,
  onPageSizeChange,
  onEdit,
  onToggleStatus,
  statusBusyId = null,
  headerActions,
}: MakerCheckerTableProps) {
  const t = useTranslations("master.makerChecker");

  const columns = useMemo<DataTableColumn<MakerCheckerRule>[]>(
    () => [
      {
        id: "id",
        header: t("columns.id"),
        cell: (row) => (
          <span className="font-mono text-slate-700">{row.id}</span>
        ),
      },
      {
        id: "voucherType",
        header: t("columns.voucherType"),
        cell: (row) => (
          <span className="font-medium text-slate-800">{row.voucherTypeDesc || voucherNameByCode[String(row.voucherType)] || row.voucherType}</span>
        ),
      },
      {
        id: "voucherMode",
        header: t("contract.mode"),
        cell: (row) => row.voucherModeDesc || (row.voucherMode == null ? t("contract.allModes") : String(row.voucherMode)),
      },
      {
        id: "transSource",
        header: t("contract.source"),
        cell: (row) => row.transSourceDesc || (row.transSource == null ? t("contract.allSources") : String(row.transSource)),
      },
      {
        id: "approvalPolicy",
        header: t("contract.policy"),
        cell: (row) => row.approvalPolicyDesc || String(row.approvalPolicy),
      },
      {
        id: "thresholdAmount",
        header: t("contract.threshold"),
        cell: (row) => (
          <span className="tabular-nums text-slate-800">
            {row.approvalPolicy === 3 ? `₹${row.thresholdAmount}` : "—"}
          </span>
        ),
      },
      {
        id: "checkerRoleId",
        header: t("columns.checkerRole"),
        cell: (row) => {
          const name = row.checkerRoleName || (row.checkerRoleId == null ? undefined : roleNameById[String(row.checkerRoleId)]);
          return (
            <span className="text-sm text-slate-800">
              {name
                ? `${name} (${row.checkerRoleId})`
                : row.checkerRoleId ?? "—"}
            </span>
          );
        },
      },
      {
        id: "isActive",
        header: t("columns.status"),
        cell: (row) => (
          <Badge tone={row.isActive ? "success" : "neutral"} caps>
            {row.isActive ? t("statusActive") : t("statusInactive")}
          </Badge>
        ),
      },
      {
        id: "createdAt",
        header: t("columns.createdAt"),
        cell: (row) => (
          <span className="text-sm text-muted">{row.createdAt}</span>
        ),
      },
    ],
    [roleNameById, voucherNameByCode, t],
  );

  return (
    <DataTable<MakerCheckerRule>
      title={t("title")}
      description={t("description")}
      actions={headerActions}
      data={items}
      columns={columns}
      getRowKey={(row) => String(row.id)}
      loading={loading}
      error={error}
      errorTitle={t("loadErrorTitle")}
      errorMessage={errorMessage}
      onRetry={onRetry}
      emptyTitle={t("emptyTitle")}
      emptyMessage={t("emptyMessage")}
      minWidth="960px"
      caption={t("tableCaption")}
      rowActions={{
        header: t("columns.actions"),
        render: (row) => (
          <div className="inline-flex items-center gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={Pencil}
              tooltip={t("edit")}
              onClick={() => onEdit(row)}
            />
            <Button
              type="button"
              variant={row.isActive ? "warning" : "success"}
              size="sm"
              icon={row.isActive ? Ban : CircleCheck}
              tooltip={row.isActive ? t("deactivate") : t("activate")}
              disabled={statusBusyId === row.id}
              onClick={() => onToggleStatus(row)}
            />
          </div>
        ),
      }}
      pagination={{
        page,
        pageSize,
        total: meta?.total ?? items.length,
        totalPages: meta?.lastPage,
        pageSizeOptions: [10, 20, 50],
        onPageChange,
        onPageSizeChange,
      }}
    />
  );
}
