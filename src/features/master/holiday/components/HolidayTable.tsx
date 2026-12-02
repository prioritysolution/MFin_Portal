"use client";

import { useMemo, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { formatDateDMY } from "@/lib/date-format";
import { CalendarPlus, Pencil, Trash2 } from "lucide-react";
import { DataTable } from "@/components/shared/DataTable";
import type { DataTableColumn } from "@/components/shared/DataTable";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { getHolidayNextYearTarget } from "@/features/master/holiday/mappers/holiday.mapper";
import type {
  Holiday,
  PaginationMeta,
} from "@/features/master/holiday/types/holiday.types";
import {
  HOLIDAY_TYPE_FESTIVAL,
  HOLIDAY_TYPE_NATIONAL,
} from "@/features/master/holiday/types/holiday.types";

type HolidayTableProps = {
  items: Holiday[];
  meta: PaginationMeta | null;
  typeLabels: Record<number, string>;
  page: number;
  pageSize: number;
  loading: boolean;
  error: boolean;
  errorMessage?: string;
  onRetry: () => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onEdit: (row: Holiday) => void;
  onCopyNextYear?: (row: Holiday) => void;
  copyBusyId?: number | null;
  onDelete?: (row: Holiday) => void;
  deleteBusyId?: number | null;
  headerActions?: ReactNode;
};

function typeTone(holiType: number): BadgeTone {
  if (holiType === HOLIDAY_TYPE_NATIONAL) return "info";
  if (holiType === HOLIDAY_TYPE_FESTIVAL) return "amber";
  if (holiType === 3) return "success";
  return "neutral";
}

export function HolidayTable({
  items,
  meta,
  typeLabels,
  page,
  pageSize,
  loading,
  error,
  errorMessage,
  onRetry,
  onPageChange,
  onPageSizeChange,
  onEdit,
  onCopyNextYear,
  copyBusyId,
  onDelete,
  deleteBusyId,
  headerActions,
}: HolidayTableProps) {
  const t = useTranslations("master.holiday");

  function copyTooltip(row: Holiday): string | undefined {
    const target = getHolidayNextYearTarget(row);
    if (target.eligible) {
      return t("copyNextYear", { year: String(target.nextYear) });
    }
    if (target.reason === "missingDate") return t("copyUnavailableMissingDate");
    if (target.reason === "maxYear") return t("copyUnavailableMaxYear");
    if (target.reason === "leapDay") return t("copyUnavailableLeapDay");
    return undefined;
  }

  function typeLabel(row: Holiday): string | null {
    if (row.holiType == null) return null;
    if (row.holiTypeDesc) return row.holiTypeDesc;
    const dynamicLabel = typeLabels[row.holiType];
    if (dynamicLabel) return dynamicLabel;
    if (row.holiType === HOLIDAY_TYPE_NATIONAL) return t("types.national");
    if (row.holiType === HOLIDAY_TYPE_FESTIVAL) return t("types.festival");
    return String(row.holiType);
  }

  const columns = useMemo<DataTableColumn<Holiday>[]>(
    () => [
      {
        id: "holidayDate",
        header: t("columns.holidayDate"),
        cell: (row) => (
          <span className="font-mono text-xs text-slate-700">
            {formatDateDMY(row.holidayDate)}
          </span>
        ),
      },
      {
        id: "purpose",
        header: t("columns.purpose"),
        cell: (row) => (
          <span className="font-medium text-slate-800">{row.purpose}</span>
        ),
      },
      {
        id: "year",
        header: t("columns.year"),
        cell: (row) => (
          <span className="font-mono text-xs text-slate-700">
            {row.year != null ? String(row.year) : "—"}
          </span>
        ),
      },
      {
        id: "holiType",
        header: t("columns.type"),
        cell: (row) => {
          const label = typeLabel(row);
          if (row.holiType == null || !label) {
            return <span className="text-muted-soft">—</span>;
          }
          return (
            <Badge tone={typeTone(row.holiType)} caps>
              {label}
            </Badge>
          );
        },
      },
    ],
    // typeLabel uses t and typeLabels
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, typeLabels],
  );

  return (
    <DataTable<Holiday>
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
      minWidth="880px"
      caption={t("tableCaption")}
      rowActions={{
        header: t("columns.actions"),
        render: (row) => {
          const copyTarget =
            onCopyNextYear && row.holiType === HOLIDAY_TYPE_NATIONAL
              ? getHolidayNextYearTarget(row)
              : null;
          return (
            <div className="flex items-center gap-1.5">
              {copyTarget ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon={CalendarPlus}
                  disabled={!copyTarget.eligible || copyBusyId === row.id}
                  tooltip={copyTooltip(row)}
                  aria-label={copyTooltip(row)}
                  onClick={() => onCopyNextYear?.(row)}
                />
              ) : null}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={Pencil}
                tooltip={t("edit")}
                aria-label={t("edit")}
                onClick={() => onEdit(row)}
              />
              {onDelete ? (
                <Button
                  type="button"
                  variant="danger"
                  size="sm"
                  icon={Trash2}
                  disabled={deleteBusyId === row.id}
                  tooltip={t("delete")}
                  aria-label={t("delete")}
                  onClick={() => onDelete(row)}
                />
              ) : null}
            </div>
          );
        },
      }}
      pagination={{
        page,
        pageSize,
        total: meta?.total ?? items.length,
        totalPages: meta?.lastPage,
        pageSizeOptions: [20, 50, 100, 200],
        onPageChange,
        onPageSizeChange,
      }}
    />
  );
}
