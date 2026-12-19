"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { DataTableAlign, DataTableProps } from "./types";
import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { DataTableSkeleton } from "@/components/shared/skeletons/DataTableSkeleton";
import { DataTablePagination } from "./DataTablePagination";

function TableHeading({
  title,
  description,
  actions,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}) {
  if (!title && !description && !actions) return null;
  return (
    <div className="mb-4 flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        {title ? (
          <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        ) : null}
        {description ? (
          <p className="mt-1 text-sm text-muted">{description}</p>
        ) : null}
      </div>
      {actions ? (
        <div className="flex shrink-0 justify-end">{actions}</div>
      ) : null}
    </div>
  );
}

const alignClass: Record<DataTableAlign, string> = {
  start: "text-start",
  center: "text-center",
  end: "text-end",
};

const standardRowHeight = "4.125rem";
const columnHeaderHeight = "2.25rem";

function defaultRowKey<T>(_row: T, index: number) {
  return String(index);
}

export function DataTable<T>({
  data: rawData = [],
  columns,
  getRowKey = defaultRowKey,
  getRowGroup,
  loading = false,
  error = false,
  errorTitle,
  errorMessage,
  onRetry,
  emptyTitle,
  emptyMessage,
  emptyAction,
  pagination,
  selection,
  rowActions,
  className = "",
  minWidth = "640px",
  tableLayout = "auto",
  minHeight,
  maxHeight,
  maxVisibleRows,
  caption,
  onRowClick,
  getRowClassName,
  title,
  description,
  actions,
  toolbar,
  virtualized = false,
  virtualResetKey,
  onReachEnd,
  onVisibleRowChange,
  reportStyle = false,
  scrollRequest,
}: DataTableProps<T>) {
  const data = Array.isArray(rawData) ? rawData : [];
  const groups = useMemo(() => {
    if (!getRowGroup) return null;
    const rows: { index: number; heading?: ReactNode }[] = [];
    const rowPositions: number[] = [];
    let previousKey: string | undefined;
    data.forEach((row, index) => {
      const { key, heading } = getRowGroup(row);
      if (key !== previousKey) rows.push({ index, heading });
      previousKey = key;
      rowPositions.push(rows.length);
      rows.push({ index });
    });
    return { rows, rowPositions };
  }, [data, getRowGroup]);
  const displayLength = groups?.rows.length ?? data.length;
  const [scrollTop, setScrollTop] = useState(0);
  const rowHeight = reportStyle ? 56 : 72;
  const scrollRef = useRef<HTMLDivElement>(null);
  const handledScrollRequest = useRef<typeof scrollRequest>(null);
  const reachEndRef = useRef(onReachEnd);
  const hasReachEnd = Boolean(onReachEnd);
  useEffect(() => { reachEndRef.current = onReachEnd; }, [onReachEnd]);
  useEffect(() => { setScrollTop(0); }, [virtualResetKey]);
  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !scrollRequest || handledScrollRequest.current === scrollRequest) return;
    handledScrollRequest.current = scrollRequest;
    const index = groups?.rowPositions[scrollRequest.index] ?? scrollRequest.index;
    const position = groups?.rows[index - 1]?.heading != null ? index - 1 : index;
    element.scrollTo({ top: position * rowHeight });
  }, [scrollRequest, rowHeight, groups]);
  useEffect(() => {
    if (!hasReachEnd || loading || error || data.length === 0) return;
    const element = scrollRef.current;
    if (!element) return;
    const check = () => {
      if (element.scrollHeight - element.scrollTop - element.clientHeight < 220) reachEndRef.current?.();
    };
    const frame = window.requestAnimationFrame(check);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(check);
    observer?.observe(element);
    return () => { window.cancelAnimationFrame(frame); observer?.disconnect(); };
  }, [data.length, loading, error, virtualResetKey, hasReachEnd]);
  const start = virtualized ? Math.max(0, Math.min(displayLength, Math.floor(scrollTop / rowHeight) - 4)) : 0;
  const end = virtualized ? Math.min(displayLength, start + 28) : displayLength;
  const t = useTranslations("ui");
  const tCommon = useTranslations("common");

  const selectionKeys = selection ? new Set(selection.selectedKeys) : null;

  const allVisibleKeys =
    selection != null
      ? data.map((row, index) => selection.getRowKey(row, index))
      : [];
  const allSelected =
    selection != null &&
    allVisibleKeys.length > 0 &&
    allVisibleKeys.every((key) => selectionKeys!.has(key));
  const someSelected =
    selection != null &&
    allVisibleKeys.some((key) => selectionKeys!.has(key)) &&
    !allSelected;

  function toggleAll(checked: boolean) {
    if (!selection) return;
    if (checked) {
      const next = new Set(selection.selectedKeys);
      for (const key of allVisibleKeys) next.add(key);
      selection.onSelectionChange([...next]);
      return;
    }
    const remove = new Set(allVisibleKeys);
    selection.onSelectionChange(
      selection.selectedKeys.filter((key) => !remove.has(key)),
    );
  }

  function toggleRow(key: string, checked: boolean) {
    if (!selection) return;
    if (checked) {
      if (selectionKeys!.has(key)) return;
      selection.onSelectionChange([...selection.selectedKeys, key]);
      return;
    }
    selection.onSelectionChange(
      selection.selectedKeys.filter((item) => item !== key),
    );
  }

  const heading = (
    <>
      <TableHeading title={title} description={description} actions={actions} />
      {toolbar ? (
        <div className="mb-4 border-b border-border pb-4">{toolbar}</div>
      ) : null}
    </>
  );
  const hasHeading = Boolean(title || description || actions || toolbar);
  const hasCustomMinHeight = Boolean(minHeight || className.includes("min-h-"));
  const defaultMinHeightClass = hasCustomMinHeight ? "" : "min-h-[440px]";
  const cardClass =
    `rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)] sm:p-5 ${className}`.trim();
  const awaitingFirstRows = loading && data.length === 0;
  const visibleRows = maxVisibleRows ?? (pagination ? 8 : undefined);
  const fixedRowsHeight = visibleRows == null
    ? undefined
    : `min(50dvh, calc(${columnHeaderHeight} + ${visibleRows} * ${standardRowHeight})${maxHeight ? `, ${maxHeight}` : ""})`;
  const rowPadding = reportStyle ? "py-2" : fixedRowsHeight ? "py-3" : "py-3.5";
  const columnCount =
    columns.length + (rowActions ? 1 : 0) + (selection ? 1 : 0);

  const scrollMaxHeight = maxHeight ?? "50dvh";

  // Only show full skeleton on initial load when there is NO data yet.
  // When data is already present, keep the table visible and show a sleek background progress bar.
  if (awaitingFirstRows && !fixedRowsHeight) {
    if (!hasHeading) {
      return (
        <DataTableSkeleton columns={columnCount} className={className} />
      );
    }
    return (
      <section
        className={`relative flex flex-col ${defaultMinHeightClass} ${cardClass}`}
        style={minHeight ? { minHeight } : undefined}
        aria-busy="true"
      >
        <div
          className="relative -mx-4 -mt-2 mb-3 h-0.5 overflow-hidden bg-slate-100 sm:-mx-5"
          aria-hidden="true"
        >
          <div className="animate-table-progress h-full w-1/3 rounded-full bg-brand" />
        </div>
        {heading}
        <DataTableSkeleton bare columns={columnCount} />
      </section>
    );
  }

  // Only show full ErrorState when there is NO data to show.
  if (error && data.length === 0 && !fixedRowsHeight) {
    return (
      <section
        className={`flex flex-col justify-between ${defaultMinHeightClass} ${cardClass}`}
        style={minHeight ? { minHeight } : undefined}
      >
        {heading}
        <div className="flex flex-1 items-center justify-center py-8">
          <ErrorState
            title={errorTitle}
            message={errorMessage}
            onRetry={onRetry}
          />
        </div>
      </section>
    );
  }

  if (data.length === 0 && !fixedRowsHeight) {
    return (
      <section
        className={`flex flex-col justify-between ${defaultMinHeightClass} ${cardClass}`}
        style={minHeight ? { minHeight } : undefined}
      >
        {heading}
        <div className="flex flex-1 items-center justify-center py-8">
          <EmptyState
            title={emptyTitle}
            message={emptyMessage}
            action={emptyAction}
          />
        </div>
        {pagination ? (
          <DataTablePagination {...pagination} className="mt-3" />
        ) : null}
      </section>
    );
  }

  return (
    <section className={`relative flex flex-col justify-between ${cardClass}`} aria-busy={loading || undefined}>
      {/* Background reload indicator: subtle progress bar so the table never disappears or flashes */}
      <div
        className={`relative -mx-4 -mt-2 mb-3 h-0.5 overflow-hidden bg-slate-100 sm:-mx-5 transition-opacity duration-200 ${
          loading ? "opacity-100" : "opacity-0 pointer-events-none"
        }`}
        aria-hidden="true"
      >
        <div className="animate-table-progress h-full w-1/3 rounded-full bg-brand" />
      </div>

      {heading}

      {/* Non-intrusive inline error alert if background refetch fails while data is visible */}
      {error && data.length > 0 ? (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800">
          <span>{errorMessage || errorTitle || t("errorTitle")}</span>
          {onRetry ? (
            <button
              type="button"
              onClick={onRetry}
              className="font-semibold underline hover:text-rose-950"
            >
              {tCommon("retry")}
            </button>
          ) : null}
        </div>
      ) : null}

      <div
        key={virtualResetKey}
        ref={scrollRef}
        className={`table-scroll scrollbar-thin min-h-0 overflow-y-auto ${fixedRowsHeight ? "shrink-0" : "flex-1"}`}
        style={{ maxHeight: fixedRowsHeight ?? scrollMaxHeight }}
        role="region"
        aria-label={caption || (typeof title === "string" ? title : t("tableRegion"))}
        tabIndex={0}
        onScroll={(event) => {
          const element = event.currentTarget;
          if (virtualized) setScrollTop(element.scrollTop);
          if (virtualized && data.length) {
            const atEnd = element.scrollHeight - element.scrollTop - element.clientHeight <= 2;
            const position = Math.min(displayLength - 1, Math.max(0, Math.floor(element.scrollTop / rowHeight)));
            onVisibleRowChange?.(atEnd ? data.length - 1 : groups?.rows[position]?.index ?? position);
          }
          if (element.scrollHeight - element.scrollTop - element.clientHeight < 220) onReachEnd?.();
        }}
      >
        {awaitingFirstRows ? (
          <DataTableSkeleton
            bare
            columns={columnCount}
            rows={visibleRows ?? 6}
            showPagination={false}
          />
        ) : null}
        {data.length === 0 && !loading ? (
          <div className="grid h-full place-items-center py-8">
            {error ? (
              <ErrorState title={errorTitle} message={errorMessage} onRetry={onRetry} />
            ) : (
              <EmptyState title={emptyTitle} message={emptyMessage} action={emptyAction} />
            )}
          </div>
        ) : null}
        <table
          hidden={data.length === 0}
          aria-rowcount={virtualized ? displayLength + 1 : undefined}
          className={`w-full text-left text-sm ${maxVisibleRows != null ? "whitespace-nowrap" : ""}`}
          style={{ minWidth, tableLayout }}
        >
          {caption ? <caption className="sr-only">{caption}</caption> : null}
          <thead className="sticky top-0 z-10 bg-surface">
            <tr
              className="border-b border-border text-[11px] uppercase tracking-[0.12em] text-muted-soft"
              style={fixedRowsHeight ? { height: columnHeaderHeight } : undefined}
            >
              {selection ? (
                <th scope="col" className="w-10 pb-3 pe-3 ps-1 font-semibold">
                  <input autoComplete="off"
                    type="checkbox"
                    className="h-4 w-4 rounded border-border text-brand focus:ring-brand/30"
                    checked={allSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = someSelected;
                    }}
                    onChange={(event) => toggleAll(event.target.checked)}
                    aria-label={t("selectAllRows")}
                  />
                </th>
              ) : null}
              {columns.map((column) => (
                <th
                  key={column.id}
                  scope="col"
                  className={`pb-3 pe-3 font-semibold ${alignClass[column.align ?? "start"]} ${column.headerClassName ?? ""}`.trim()}
                >
                  {column.header}
                </th>
              ))}
              {rowActions ? (
                <th
                  scope="col"
                  className={`pb-3 font-semibold ${rowActions.className ?? ""}`.trim()}
                >
                  {rowActions.header ?? t("actionsColumn")}
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody
            className={`transition-opacity duration-150 ${
              loading ? "opacity-70" : "opacity-100"
            }`}
          >
            {virtualized && start > 0 && <tr aria-hidden="true"><td colSpan={columnCount} style={{ height: start * rowHeight, padding: 0 }} /></tr>}
            {(groups?.rows.slice(start, end) ?? data.slice(start, end).map((_, index) => ({ index: start + index, heading: undefined }))).map(({ index: rowIndex, heading }, visibleIndex) => {
              const displayIndex = start + visibleIndex;
              const row = data[rowIndex]!;
              const key = getRowKey(row, rowIndex);
              if (heading != null) return (
                <tr key={`group:${key}`} className="border-b border-border bg-surface-muted" style={virtualized ? { height: rowHeight } : undefined} aria-rowindex={virtualized ? displayIndex + 2 : undefined}>
                  <th scope="row" colSpan={columnCount} className="px-3 py-2 text-start text-xs font-semibold text-foreground">{heading}</th>
                </tr>
              );
              const selectionKey = selection
                ? selection.getRowKey(row, rowIndex)
                : key;
              const selected = selectionKeys?.has(selectionKey) ?? false;

              return (
                <tr
                  key={key}
                  style={virtualized ? { height: rowHeight } : fixedRowsHeight ? { height: standardRowHeight } : undefined}
                  aria-rowindex={virtualized ? displayIndex + 2 : undefined}
                  className={`border-b border-border/70 last:border-0 ${
                    onRowClick ? "cursor-pointer hover:bg-surface-muted/60" : reportStyle ? "hover:bg-surface-muted/40" : ""
                  } ${selected ? "bg-brand-soft/30" : ""} ${getRowClassName?.(row, rowIndex) ?? ""}`.trim()}
                  onClick={
                    onRowClick ? () => onRowClick(row, rowIndex) : undefined
                  }
                >
                  {selection ? (
                    <td className={`${rowPadding} pe-3 ps-1`}>
                      <input autoComplete="off"
                        type="checkbox"
                        className="h-4 w-4 rounded border-border text-brand focus:ring-brand/30"
                        checked={selected}
                        onChange={(event) =>
                          toggleRow(selectionKey, event.target.checked)
                        }
                        onClick={(event) => event.stopPropagation()}
                        aria-label={t("selectRow")}
                      />
                    </td>
                  ) : null}
                  {columns.map((column) => {
                    const content = column.cell(row, rowIndex);
                    return <td
                      key={column.id}
                      title={virtualized && (typeof content === "string" || typeof content === "number") ? String(content) : undefined}
                      tabIndex={virtualized && typeof content === "string" && content.length > 40 ? 0 : undefined}
                      className={`${rowPadding} pe-3 text-foreground ${alignClass[column.align ?? "start"]} ${column.className ?? ""}`.trim()}
                    >
                      {virtualized ? <div className="max-h-10 max-w-72 overflow-hidden">{content}</div> : content}
                    </td>;
                  })}
                  {rowActions ? (
                    <td
                      className={`${rowPadding} ${rowActions.className ?? ""}`.trim()}
                      onClick={(event) => event.stopPropagation()}
                    >
                      {rowActions.render(row, rowIndex)}
                    </td>
                  ) : null}
                </tr>
              );
            })}
            {virtualized && end < displayLength && <tr aria-hidden="true"><td colSpan={columnCount} style={{ height: (displayLength - end) * rowHeight, padding: 0 }} /></tr>}
          </tbody>
        </table>
      </div>
      {pagination ? (
        <DataTablePagination {...pagination} className="mt-3" />
      ) : null}
    </section>
  );
}
