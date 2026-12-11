"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Check, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/shared/EmptyState";
import type { SearchItemRenderer, SearchResultItem } from "./types";

type SearchResultListProps<T> = {
  id: string;
  ariaLabel: string;
  items: SearchResultItem<T>[];
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  activeIndex?: number;
  onActiveIndexChange?: (index: number) => void;
  selectedIds?: ReadonlySet<string | number>;
  onSelect: (item: SearchResultItem<T>) => void;
  emptyTitle?: string;
  emptyMessage?: string;
  emptyIcon?: ReactNode;
  compact?: boolean;
  skeletonCount?: number;
  className?: string;
  renderItem?: SearchItemRenderer<T>;
};

export function SearchResultList<T>({
  id,
  ariaLabel,
  items,
  loading = false,
  error = null,
  onRetry,
  activeIndex = 0,
  onActiveIndexChange,
  selectedIds,
  onSelect,
  emptyTitle,
  emptyMessage,
  emptyIcon,
  compact = false,
  skeletonCount = 4,
  className = "",
  renderItem,
}: SearchResultListProps<T>) {
  const tCommon = useTranslations("common");
  const tUi = useTranslations("ui");
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (activeIndex < 0 || activeIndex >= items.length) return;
    itemRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, items.length]);

  if (error) {
    return (
      <div
        className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm text-danger ${className}`.trim()}
        role="alert"
      >
        <span>{error}</span>
        {onRetry ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            icon={RefreshCw}
            onClick={onRetry}
          >
            {tCommon("retry")}
          </Button>
        ) : null}
      </div>
    );
  }

  if (loading && items.length === 0) {
    return (
      <div
        className={`space-y-2 p-3 ${className}`.trim()}
        role="status"
        aria-label={tUi("loading")}
      >
        {Array.from({ length: skeletonCount }).map((_, idx) => (
          <Skeleton key={idx} className={compact ? "h-11 w-full" : "h-14 w-full"} />
        ))}
      </div>
    );
  }

  if (!loading && items.length === 0) {
    if (compact) {
      return (
        <p className={`px-4 py-3 text-sm text-muted ${className}`.trim()} role="status">
          {emptyMessage ?? tUi("emptyMessage")}
        </p>
      );
    }
    return (
      <EmptyState
        className={`rounded-xl border border-dashed border-border ${className}`.trim()}
        icon={emptyIcon}
        title={emptyTitle ?? tUi("emptyTitle")}
        message={emptyMessage ?? tUi("emptyMessage")}
      />
    );
  }

  return (
    <ul
      id={id}
      role="listbox"
      aria-label={ariaLabel}
      aria-busy={loading || undefined}
      className={`${compact ? "max-h-80 overflow-y-auto py-1" : "space-y-2"} scrollbar-thin ${className}`.trim()}
    >
      {items.map((item, index) => {
        const isActive = index === activeIndex;
        const isSelected = Boolean(selectedIds?.has(item.id));
        const isDisabled = Boolean(item.disabled);
        const optionId = `${id}-opt-${String(item.id)}`;

        return (
          <li key={item.id} className={compact ? undefined : "list-none"}>
            <button
              ref={(node) => {
                itemRefs.current[index] = node;
              }}
              id={optionId}
              type="button"
              role="option"
              aria-selected={isSelected}
              aria-disabled={isDisabled || undefined}
              disabled={isDisabled}
              onMouseDown={(event) => {
                if (compact) event.preventDefault();
              }}
              onMouseEnter={() => onActiveIndexChange?.(index)}
              onClick={() => {
                if (!isDisabled) onSelect(item);
              }}
              className={
                compact
                  ? `flex w-full items-center gap-3 px-4 py-2.5 text-start transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                      isSelected
                        ? "bg-brand-soft font-semibold text-brand-ink"
                        : isActive
                          ? "bg-brand-soft/60 text-foreground"
                          : "text-foreground hover:bg-surface-muted"
                    }`
                  : `flex w-full items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-start transition-colors disabled:cursor-not-allowed disabled:opacity-55 ${
                      isSelected
                        ? "border-brand/50 bg-brand-soft/70"
                        : isActive
                          ? "border-border-strong bg-surface-muted/70"
                          : "border-border bg-surface hover:bg-surface-muted/60"
                    }`
              }
            >
              {renderItem ? (
                renderItem(item, { active: isActive, selected: isSelected, disabled: isDisabled })
              ) : (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {item.label}
                      </span>
                      {item.code ? (
                        <span className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-muted">
                          {item.code}
                        </span>
                      ) : null}
                    </span>
                    {item.subtitle ? (
                      <span className="mt-0.5 block truncate text-xs text-muted">
                        {item.subtitle}
                      </span>
                    ) : null}
                    {item.meta ? (
                      <span className="mt-0.5 block truncate text-xs text-muted-soft">
                        {item.meta}
                      </span>
                    ) : null}
                    {item.disabledReason ? (
                      <span className="mt-1 block text-xs text-amber-700">
                        {item.disabledReason}
                      </span>
                    ) : null}
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {item.badge ? (
                      <Badge tone={item.badge.tone ?? "neutral"} caps={false}>
                        {item.badge.label}
                      </Badge>
                    ) : null}
                    {isSelected ? (
                      <Check className="h-4 w-4 text-brand-ink" aria-hidden="true" />
                    ) : null}
                  </span>
                </>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
