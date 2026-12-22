"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Check, ChevronLeft, ChevronRight, Search, Users, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { SelectField, TextField } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { EmptyState } from "@/components/shared/EmptyState";
import {
  DEFAULT_SEARCH_DEBOUNCE_MS,
  isAbortError,
  useAbortableRequest,
  useDebouncedValue,
} from "@/hooks";
import {
  defaultIsExactLookupQuery,
  meetsSearchThreshold,
  type SearchFilterDef,
  type SearchItemRenderer,
  type SearchPageResult,
  type SearchResultItem,
} from "./types";

export type SearchPickerModalProps<T> = {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  size?: "sm" | "md" | "lg" | "xl";
  selectionMode?: "single" | "multiple";
  selectedIds?: ReadonlyArray<string | number>;
  maxSelect?: number;
  excludeIds?: ReadonlyArray<string | number>;
  fetchPage: (
    params: { keyword: string; page: number; perPage: number },
    signal: AbortSignal,
  ) => Promise<SearchPageResult<T>>;
  onSelectSingle?: (item: SearchResultItem<T>) => void;
  onSelectMultiple?: (items: SearchResultItem<T>[]) => void;
  filterKey?: string;
  filters?: SearchFilterDef[];
  headerContent?: ReactNode;
  initialKeyword?: string;
  searchLabel?: string;
  searchPlaceholder?: string;
  minChars?: number;
  debounceMs?: number;
  perPage?: number;
  isExactLookupQuery?: (term: string) => boolean;
  autoLoadOnOpen?: boolean;
  allowEmptySubmit?: boolean;
  reloadTrigger?: number;
  promptTitle?: string;
  promptMessage?: string;
  emptyTitle?: string;
  emptyMessage?: string;
  emptyIcon?: ReactNode;
  loadErrorMessage?: string;
  confirmLabel?: string;
  closeLabel?: string;
  renderRowExtra?: SearchItemRenderer<T>;
};

export function SearchPickerModal<T>({
  open,
  onClose,
  title,
  subtitle,
  size = "lg",
  selectionMode = "single",
  selectedIds,
  maxSelect,
  excludeIds,
  fetchPage,
  onSelectSingle,
  onSelectMultiple,
  filterKey = "",
  filters,
  headerContent,
  initialKeyword = "",
  searchLabel,
  searchPlaceholder,
  minChars = 2,
  debounceMs = DEFAULT_SEARCH_DEBOUNCE_MS,
  perPage = 20,
  isExactLookupQuery = defaultIsExactLookupQuery,
  autoLoadOnOpen = false,
  allowEmptySubmit = true,
  reloadTrigger = 0,
  promptTitle,
  promptMessage,
  emptyTitle,
  emptyMessage,
  emptyIcon,
  loadErrorMessage,
  confirmLabel,
  closeLabel,
  renderRowExtra,
}: SearchPickerModalProps<T>) {
  const tCommon = useTranslations("common");
  const tUi = useTranslations("ui");
  const tColumns = useTranslations("deposits.savingsTransaction.picker.columns");
  const listId = useId();

  const [draft, setDraft] = useState(initialKeyword.trim());
  const [page, setPage] = useState(1);
  const [explicitKeyword, setExplicitKeyword] = useState<string | null>(null);
  const [seenOpen, setSeenOpen] = useState(open);
  const [seenFilterKey, setSeenFilterKey] = useState(filterKey);
  const [resultState, setResultState] = useState<{
    key: string;
    items: SearchResultItem<T>[];
    total: number;
    lastPage: number;
    error: string | null;
  }>({ key: "", items: [], total: 0, lastPage: 1, error: null });
  const [retry, setRetry] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [multiPicked, setMultiPicked] = useState<Map<string | number, SearchResultItem<T>>>(
    () => new Map(),
  );

  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) {
      const initial = initialKeyword.trim();
      setDraft(initial);
      setPage(1);
      setExplicitKeyword(null);
      setActiveIndex(0);
      setMultiPicked(new Map());
    }
  }

  if (filterKey !== seenFilterKey) {
    setSeenFilterKey(filterKey);
    setPage(1);
  }

  const { abort, run } = useAbortableRequest();
  const fetchPageRef = useRef(fetchPage);
  useEffect(() => {
    fetchPageRef.current = fetchPage;
  }, [fetchPage]);

  const debouncedDraft = useDebouncedValue(draft.trim(), debounceMs);
  const effectiveKeyword =
    explicitKeyword !== null && explicitKeyword === draft.trim()
      ? explicitKeyword
      : debouncedDraft;

  const [seenKeyword, setSeenKeyword] = useState(effectiveKeyword);
  if (effectiveKeyword !== seenKeyword) {
    setSeenKeyword(effectiveKeyword);
    setPage(1);
  }

  const hasActiveFilter = useMemo(
    () => Boolean(filters?.some((filter) => filter.value !== "")),
    [filters],
  );

  const canQuery = useMemo(() => {
    if (!open) return false;
    if (effectiveKeyword) {
      return meetsSearchThreshold(effectiveKeyword, minChars, isExactLookupQuery);
    }
    if (autoLoadOnOpen || hasActiveFilter) return true;
    return explicitKeyword === "" && allowEmptySubmit;
  }, [
    allowEmptySubmit,
    autoLoadOnOpen,
    effectiveKeyword,
    explicitKeyword,
    hasActiveFilter,
    isExactLookupQuery,
    minChars,
    open,
  ]);

  const requestKey = canQuery
    ? `${effectiveKeyword}#${page}#${perPage}#${filterKey}#${reloadTrigger}#${retry}`
    : "";

  useEffect(() => {
    if (!requestKey) {
      abort();
      return;
    }

    let active = true;
    void run((signal) =>
      fetchPageRef.current(
        {
          keyword: effectiveKeyword,
          page,
          perPage,
        },
        signal,
      ),
    )
      .then((outcome) => {
        if (!active || outcome.status === "aborted") return;
        setResultState({
          key: requestKey,
          items: outcome.data.items,
          total: outcome.data.total,
          lastPage: Math.max(1, outcome.data.lastPage),
          error: null,
        });
        setActiveIndex(0);
      })
      .catch((caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        setResultState({
          key: requestKey,
          items: [],
          total: 0,
          lastPage: 1,
          error:
            caught instanceof Error
              ? caught.message
              : typeof caught === "object" &&
                  caught !== null &&
                  "message" in caught &&
                  typeof (caught as { message?: unknown }).message === "string"
                ? (caught as { message: string }).message
                : loadErrorMessage ?? tUi("errorMessage"),
        });
      });

    return () => {
      active = false;
      abort();
    };
  }, [abort, effectiveKeyword, loadErrorMessage, page, perPage, requestKey, run, tUi]);

  const loading = Boolean(requestKey) && resultState.key !== requestKey;
  const hasLoaded = Boolean(requestKey) && resultState.key === requestKey;
  const error = hasLoaded ? resultState.error : null;

  const excludedSet = useMemo(
    () => new Set((excludeIds ?? []).map(String)),
    [excludeIds],
  );
  const items = useMemo(() => {
    if (!requestKey) return [];
    if (excludedSet.size === 0) return resultState.items;
    return resultState.items.filter((item) => !excludedSet.has(String(item.id)));
  }, [excludedSet, requestKey, resultState.items]);

  const total = requestKey ? resultState.total : 0;
  const lastPage = requestKey ? resultState.lastPage : 1;

  const selectedSet = useMemo(
    () => new Set((selectedIds ?? []).map(String)),
    [selectedIds],
  );

  const toggleMulti = useCallback(
    (item: SearchResultItem<T>) => {
      if (item.disabled) return;
      setMultiPicked((prev) => {
        const next = new Map(prev);
        if (next.has(item.id)) {
          next.delete(item.id);
          return next;
        }
        if (maxSelect != null && next.size >= maxSelect) {
          return prev;
        }
        next.set(item.id, item);
        return next;
      });
    },
    [maxSelect],
  );

  function submitSearch(event?: FormEvent) {
    event?.preventDefault();
    event?.stopPropagation();
    const nextKeyword = draft.trim();
    if (
      nextKeyword !== "" &&
      !meetsSearchThreshold(nextKeyword, minChars, isExactLookupQuery)
    ) {
      return;
    }
    setPage(1);
    setExplicitKeyword(nextKeyword);
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (items.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % items.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
    }
  }

  const from = total === 0 ? 0 : (page - 1) * perPage + 1;
  const to = Math.min(total, (page - 1) * perPage + items.length);

  return (
    <Modal
      open={open}
      onClose={onClose}
      confirmOnClose={false}
      confirmOnSave={false}
      title={title}
      subtitle={subtitle}
      size={size}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            {closeLabel ?? tCommon("close")}
          </Button>
          {selectionMode === "multiple" ? (
            <Button
              type="button"
              icon={Check}
              disabled={multiPicked.size === 0}
              onClick={() => {
                onSelectMultiple?.(Array.from(multiPicked.values()));
                onClose();
              }}
            >
              {confirmLabel ?? `${tCommon("confirm")} (${multiPicked.size})`}
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        {headerContent}

        <form
          autoComplete="off"
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={submitSearch}
        >
          <div className="min-w-0 flex-1">
            <TextField
              label={searchLabel ?? tUi("searchFilter")}
              value={draft}
              onChange={(next) => {
                setDraft(next);
                setExplicitKeyword(null);
              }}
              onKeyDown={onInputKeyDown}
              placeholder={searchPlaceholder ?? tUi("selectSearch")}
              autoFocus
              trailing={
                draft ? (
                  <button
                    type="button"
                    aria-label={tUi("selectClear")}
                    onClick={() => {
                      setDraft("");
                      setExplicitKeyword(autoLoadOnOpen ? "" : null);
                      setPage(1);
                    }}
                    className="rounded-md p-1 text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : undefined
              }
            />
          </div>
          <Button
            type="submit"
            icon={Search}
            loading={loading}
            className="w-full sm:w-auto"
          >
            {tCommon("search")}
          </Button>
        </form>

        {filters && filters.length > 0 ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {filters.map((filter) => (
              <SelectField
                key={filter.key}
                label={filter.label}
                value={filter.value}
                options={filter.options}
                placeholder={filter.placeholder}
                disabled={filter.disabled}
                searchable={filter.searchable}
                clearable={filter.clearable}
                onChange={filter.onChange}
              />
            ))}
          </div>
        ) : null}

        {draft.trim().length > 0 &&
        !meetsSearchThreshold(draft, minChars, isExactLookupQuery) ? (
          <p className="text-xs text-muted">
            {tUi("searchMinChars", { count: minChars })}
          </p>
        ) : null}

        {error ? (
          <Alert tone="error">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{error}</span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setRetry((c) => c + 1)}
              >
                {tCommon("retry")}
              </Button>
            </div>
          </Alert>
        ) : null}

        {!canQuery && !hasLoaded && !loading ? (
          <EmptyState
            className="rounded-xl border border-dashed border-border"
            icon={emptyIcon ?? <Search className="h-5 w-5" aria-hidden="true" />}
            title={promptTitle ?? tUi("searchPromptTitle")}
            message={promptMessage ?? tUi("searchPromptMessage", { count: minChars })}
          />
        ) : loading && items.length === 0 ? (
          <div className="space-y-2" role="status" aria-label={tUi("loading")}>
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : !error && items.length === 0 ? (
          <EmptyState
            className="rounded-xl border border-dashed border-border"
            icon={emptyIcon ?? <Users className="h-5 w-5" aria-hidden="true" />}
            title={emptyTitle ?? tUi("emptyTitle")}
            message={emptyMessage ?? tUi("emptyMessage")}
          />
        ) : items.length > 0 && selectionMode === "single" && !renderRowExtra ? (
          <div className="max-h-[28rem] overflow-auto rounded-xl border border-border">
            <table className="w-full min-w-[32rem] text-start text-sm" aria-label={title} aria-busy={loading || undefined}>
              <thead className="sticky top-0 z-10 bg-surface-muted text-xs uppercase text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2 text-start">{tColumns("code")}</th>
                  <th scope="col" className="px-3 py-2 text-start">{tColumns("name")}</th>
                  {items.some((item) => item.group) ? <th scope="col" className="px-3 py-2 text-start">{tColumns("group")}</th> : null}
                  <th scope="col" className="px-3 py-2 text-end">{tColumns("action")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => {
                  const selected = selectedSet.has(String(item.id));
                  return <tr key={item.id} className="border-t border-border hover:bg-surface-muted/50">
                    <td className="px-3 py-2 font-mono text-xs text-muted">{item.code || "—"}</td>
                    <td className="px-3 py-2">
                      <div className="font-semibold text-foreground">{item.label}</div>
                      {item.subtitle ? <div className="text-xs text-muted">{item.subtitle}</div> : null}
                      {item.meta ? <div className="text-xs text-muted">{item.meta}</div> : null}
                      {item.badge ? <Badge tone={item.badge.tone ?? "neutral"} caps={false}>{item.badge.label}</Badge> : null}
                      {item.disabledReason ? <div className="text-xs text-amber-700">{item.disabledReason}</div> : null}
                    </td>
                    {items.some((row) => row.group) ? <td className="px-3 py-2 text-xs text-muted">{item.group || "—"}</td> : null}
                    <td className="px-3 py-2 text-end"><Button type="button" size="sm" variant={selected ? "success" : "primary"} icon={Check} disabled={item.disabled || loading} aria-label={`${selected ? tUi("searchSelected") : tUi("searchSelect")} ${item.label}${item.code ? ` (${item.code})` : ""}`} onClick={() => onSelectSingle?.(item)}>{selected ? tUi("searchSelected") : tUi("searchSelect")}</Button></td>
                  </tr>;
                })}
              </tbody>
            </table>
          </div>
        ) : items.length > 0 ? (
          <ul
            id={listId}
            role="listbox"
            aria-label={title}
            aria-multiselectable={selectionMode === "multiple" || undefined}
            className={`space-y-2 ${loading ? "opacity-60" : ""}`}
          >
            {items.map((item, idx) => {
              const isSelected =
                selectionMode === "multiple"
                  ? multiPicked.has(item.id)
                  : selectedSet.has(String(item.id));
              const isActive = idx === activeIndex;
              const isDisabled = Boolean(
                item.disabled ||
                  (selectionMode === "multiple" &&
                    !isSelected &&
                    maxSelect != null &&
                    multiPicked.size >= maxSelect),
              );

              return (
                <li
                  key={item.id}
                  role="option"
                  aria-selected={isSelected}
                  className={`flex flex-col gap-3 rounded-xl border px-3.5 py-2.5 transition sm:flex-row sm:items-center sm:justify-between ${
                    isSelected
                      ? "border-brand/50 bg-brand-soft/60"
                      : isActive
                        ? "border-border-strong bg-surface-muted/60"
                        : "border-border bg-surface hover:bg-surface-muted/50"
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {selectionMode === "multiple" ? (
                      <div className="pt-0.5">
                        <Checkbox
                          label=""
                          aria-label={item.label}
                          checked={isSelected}
                          disabled={isDisabled}
                          onChange={() => toggleMulti(item)}
                        />
                      </div>
                    ) : null}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-foreground">
                          {item.label}
                        </span>
                        {item.code ? (
                          <span className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-xs text-muted">
                            {item.code}
                          </span>
                        ) : null}
                        {item.badge ? (
                          <Badge tone={item.badge.tone ?? "neutral"} caps={false}>
                            {item.badge.label}
                          </Badge>
                        ) : null}
                      </div>
                      {item.subtitle ? (
                        <p className="mt-0.5 truncate text-xs text-muted">
                          {item.subtitle}
                        </p>
                      ) : null}
                      {item.meta ? (
                        <p className="mt-0.5 truncate text-xs text-muted-soft">
                          {item.meta}
                        </p>
                      ) : null}
                      {item.group ? <p className="mt-0.5 truncate text-xs text-muted-soft">{item.group}</p> : null}
                      {item.disabledReason ? (
                        <p className="mt-1 text-xs text-amber-700">
                          {item.disabledReason}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2 self-end sm:self-center">
                    {renderRowExtra?.(item, {
                      active: isActive,
                      selected: isSelected,
                      disabled: isDisabled,
                    })}
                    {selectionMode === "single" ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={isSelected ? "success" : "secondary"}
                        icon={Check}
                        disabled={isDisabled}
                        aria-label={`${isSelected ? tUi("searchSelected") : tUi("searchSelect")} ${item.label}${item.code ? ` (${item.code})` : ""}`}
                        onClick={() => onSelectSingle?.(item)}
                      >
                        {isSelected ? tUi("searchSelected") : tUi("searchSelect")}
                      </Button>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}

        {total > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>{tUi("showingRecords", { from, to, total })}</span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={ChevronLeft}
                disabled={loading || page <= 1}
                onClick={() => setPage((curr) => Math.max(1, curr - 1))}
              >
                {tCommon("previous")}
              </Button>
              <span className="tabular-nums">
                {tUi("pageOf", { page, totalPages: lastPage })}
              </span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={ChevronRight}
                disabled={loading || page >= lastPage}
                onClick={() => setPage((curr) => curr + 1)}
              >
                {tCommon("next")}
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
