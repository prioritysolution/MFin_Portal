"use client";

import { useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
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
  onLoadMore?: () => void;
  onLoadPrevious?: () => void;
  loadingMore?: boolean;
  loadMoreError?: string | null;
  scrollResetKey?: string | number;
  scrollResetToEnd?: boolean;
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
  onLoadMore,
  onLoadPrevious,
  loadingMore = false,
  loadMoreError,
  scrollResetKey,
  scrollResetToEnd = false,
}: SearchResultListProps<T>) {
  const tCommon = useTranslations("common");
  const tUi = useTranslations("ui");
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const listRef = useRef<HTMLUListElement | null>(null);
  const previousScrollTop = useRef(0);
  const resettingScroll = useRef(false);
  const touchStartY = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (scrollResetKey != null && listRef.current) {
      const list = listRef.current;
      resettingScroll.current = true;
      list.scrollTop = scrollResetToEnd ? list.scrollHeight : 0;
      previousScrollTop.current = list.scrollTop;
      const frame = requestAnimationFrame(() => { resettingScroll.current = false; });
      return () => { cancelAnimationFrame(frame); resettingScroll.current = false; };
    }
  }, [scrollResetKey, scrollResetToEnd]);

  useEffect(() => {
    if (activeIndex < 0 || activeIndex >= items.length) return;
    const list = listRef.current;
    const item = itemRefs.current[activeIndex];
    if (!list || !item) return;
    const listBounds = list.getBoundingClientRect();
    const itemBounds = item.getBoundingClientRect();
    if (itemBounds.top < listBounds.top) list.scrollTop -= listBounds.top - itemBounds.top;
    else if (itemBounds.bottom > listBounds.bottom) list.scrollTop += itemBounds.bottom - listBounds.bottom;
  }, [activeIndex]);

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
        <div className={`px-4 py-3 text-sm text-muted ${className}`.trim()}>
          <p role="status">{emptyMessage ?? tUi("emptyMessage")}</p>
          {onLoadMore ? <Button type="button" size="sm" variant="secondary" loading={loadingMore} disabled={loadingMore} onMouseDown={(event) => event.preventDefault()} onClick={onLoadMore}>{loadMoreError ? tCommon("retry") : tCommon("next")}</Button> : null}
        </div>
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
      ref={listRef}
      role="listbox"
      aria-label={ariaLabel}
      aria-busy={loading || loadingMore || undefined}
      onScroll={(event) => {
        const target = event.currentTarget;
        const previous = previousScrollTop.current;
        previousScrollTop.current = target.scrollTop;
        if (resettingScroll.current || loadingMore || loadMoreError) return;
        if (onLoadPrevious && target.scrollTop < previous && target.scrollTop <= 1) onLoadPrevious();
        else if (onLoadMore && target.scrollTop > previous && target.scrollHeight - target.scrollTop - target.clientHeight < 80) onLoadMore();
      }}
      onWheel={(event) => {
        if (onLoadPrevious && !loadingMore && !loadMoreError && event.deltaY < 0 && event.currentTarget.scrollTop <= 1) onLoadPrevious();
      }}
      onTouchStart={(event) => { touchStartY.current = event.touches[0]?.clientY ?? null; }}
      onTouchMove={(event) => {
        const currentY = event.touches[0]?.clientY;
        if (onLoadPrevious && !loadingMore && !loadMoreError && touchStartY.current != null && currentY != null && currentY - touchStartY.current > 15 && event.currentTarget.scrollTop <= 1) {
          touchStartY.current = null;
          onLoadPrevious();
        }
      }}
      className={`${compact ? "max-h-80 overflow-y-auto overscroll-contain py-1" : "space-y-2"} scrollbar-thin ${className}`.trim()}
    >
      {items.map((item, index) => {
        const isActive = index === activeIndex;
        const isSelected = Boolean(selectedIds?.has(item.id));
        const isDisabled = Boolean(item.disabled || loadingMore);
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
                    {item.group ? (
                      <span className="mt-0.5 block truncate text-xs text-muted-soft">
                        {item.group}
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
      {onLoadMore ? <li className="px-4 py-2 text-center" role="presentation">
        {loadMoreError ? <span role="alert" className="block text-xs text-danger">{loadMoreError}</span> : null}
        <Button type="button" size="sm" variant="secondary" loading={loadingMore} disabled={loadingMore} onMouseDown={(event) => event.preventDefault()} onClick={onLoadMore}>{loadMoreError ? tCommon("retry") : tCommon("next")}</Button>
      </li> : null}
    </ul>
  );
}
