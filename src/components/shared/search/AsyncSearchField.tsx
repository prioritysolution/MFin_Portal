"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import { Loader2, Search, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { FormField } from "@/components/ui/Form";
import { controlClass, controlReadOnlyClass } from "@/components/ui/Input";
import {
  DEFAULT_SEARCH_DEBOUNCE_MS,
  isAbortError,
  useAbortableRequest,
  useDebouncedValue,
} from "@/hooks";
import { SearchResultList } from "./SearchResultList";
import {
  defaultIsExactLookupQuery,
  meetsSearchThreshold,
  type ExactLookupOutcome,
  type SearchItemRenderer,
  type SearchResultItem,
  type SearchPageResult,
} from "./types";

export type AsyncSearchFieldProps<T> = {
  label: string;
  hideLabel?: boolean;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  error?: string;
  hint?: string;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  maxLength?: number;
  size?: "md" | "lg";
  /** Controlled input text. Omit for self-managed search input. */
  keyword?: string;
  onKeywordChange?: (value: string) => void;
  /** Currently selected item (used to highlight match and clear state). */
  selectedItem?: SearchResultItem<T> | null;
  onSelect: (item: SearchResultItem<T>) => void;
  onClear?: () => void;
  clearOnSelect?: boolean;
  /** Async keyword search adapter. Must respect the passed AbortSignal. */
  searchItems?: (keyword: string, signal: AbortSignal) => Promise<SearchResultItem<T>[]>;
  searchPage?: (keyword: string, page: number, signal: AbortSignal) => Promise<SearchPageResult<T>>;
  /** Identifies the current search filters so results cannot outlive their scope. */
  searchScopeKey?: string;
  /** Replace results on page changes instead of appending them. */
  replacePageResults?: boolean;
  /** Optional exact ID / code lookup adapter (runs on Enter or when autoExactLookup is enabled). */
  exactLookup?: (keyword: string, signal: AbortSignal) => Promise<ExactLookupOutcome<T>>;
  autoExactLookup?: boolean;
  isExactLookupQuery?: (term: string) => boolean;
  minChars?: number;
  debounceMs?: number;
  allowEmptySearch?: boolean;
  showMinCharsHint?: boolean;
  showDropdown?: boolean;
  excludeIds?: ReadonlyArray<string | number>;
  /** Optional trigger to open the companion SearchPickerModal. */
  onOpenPicker?: () => void;
  pickerButtonLabel?: string;
  emptyMessage?: string;
  minCharsMessage?: string;
  errorMessage?: string;
  exactStatusMessages?: {
    loading?: string;
    notFound?: string;
    ambiguous?: string;
    excluded?: string;
    incomplete?: string;
    error?: string;
  };
  renderItem?: SearchItemRenderer<T>;
  "aria-label"?: string;
};

type ExactStatus =
  | "idle"
  | "loading"
  | "notFound"
  | "ambiguous"
  | "excluded"
  | "incomplete"
  | "error";

export function AsyncSearchField<T>({
  label,
  hideLabel = false,
  required = false,
  disabled = false,
  readOnly = false,
  error,
  hint,
  placeholder,
  className = "",
  inputClassName = "",
  maxLength = 150,
  size = "md",
  keyword: controlledKeyword,
  onKeywordChange,
  selectedItem = null,
  onSelect,
  onClear,
  clearOnSelect = false,
  searchItems,
  searchPage,
  searchScopeKey = "",
  replacePageResults = false,
  exactLookup,
  autoExactLookup = false,
  isExactLookupQuery = defaultIsExactLookupQuery,
  minChars = 2,
  debounceMs = DEFAULT_SEARCH_DEBOUNCE_MS,
  allowEmptySearch = false,
  showMinCharsHint = false,
  showDropdown = true,
  excludeIds,
  onOpenPicker,
  pickerButtonLabel,
  emptyMessage,
  minCharsMessage,
  errorMessage,
  exactStatusMessages,
  renderItem,
  "aria-label": ariaLabel,
}: AsyncSearchFieldProps<T>) {
  const tUi = useTranslations("ui");
  const tCommon = useTranslations("common");
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const blurTimerRef = useRef<number | null>(null);

  const [internalKeyword, setInternalKeyword] = useState("");
  const isControlled = controlledKeyword !== undefined;
  const rawKeyword = isControlled ? controlledKeyword : internalKeyword;
  const term = rawKeyword.trim();
  const debouncedTerm = useDebouncedValue(term, debounceMs);

  const [open, setOpen] = useState(false);
  const [searchResult, setSearchResult] = useState<{
    key: string;
    items: SearchResultItem<T>[];
    error: string | null;
    page?: number;
    lastPage?: number;
  }>({ key: "", items: [], error: null });
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [failedPage, setFailedPage] = useState<number | null>(null);
  const [scrollToEnd, setScrollToEnd] = useState(false);
  const moreControllerRef = useRef<AbortController | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [retryCount, setRetryCount] = useState(0);
  const [exactState, setExactState] = useState<{
    key: string;
    status: ExactStatus;
  }>({ key: "", status: "idle" });

  const { abort: abortSearch, run: runSearch } = useAbortableRequest();
  const { abort: abortExact, run: runExact } = useAbortableRequest();

  const searchItemsRef = useRef(searchItems);
  const searchPageRef = useRef(searchPage);
  const exactLookupRef = useRef(exactLookup);
  const onSelectRef = useRef(onSelect);

  useEffect(() => {
    searchItemsRef.current = searchItems;
    searchPageRef.current = searchPage;
    exactLookupRef.current = exactLookup;
    onSelectRef.current = onSelect;
  }, [exactLookup, onSelect, searchItems, searchPage]);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current != null) window.clearTimeout(blurTimerRef.current);
    };
  }, []);

  const excludedSet = useMemo(
    () => new Set((excludeIds ?? []).map(String)),
    [excludeIds],
  );

  const selectedIds = useMemo(
    () => (selectedItem ? new Set<string | number>([selectedItem.id]) : undefined),
    [selectedItem],
  );

  const setKeyword = useCallback(
    (next: string) => {
      if (!isControlled) setInternalKeyword(next);
      onKeywordChange?.(next);
    },
    [isControlled, onKeywordChange],
  );

  const readyForSearch = useMemo(() => {
    if (!term) return allowEmptySearch;
    return meetsSearchThreshold(term, minChars, isExactLookupQuery);
  }, [allowEmptySearch, isExactLookupQuery, minChars, term]);

  const debouncedReady = useMemo(() => {
    if (!debouncedTerm) return allowEmptySearch;
    return meetsSearchThreshold(debouncedTerm, minChars, isExactLookupQuery);
  }, [allowEmptySearch, debouncedTerm, isExactLookupQuery, minChars]);

  const hasSearchAdapter = Boolean(searchItems || searchPage);
  const searchActive =
    showDropdown &&
    hasSearchAdapter &&
    !disabled &&
    !readOnly &&
    open &&
    debouncedReady &&
    debouncedTerm === term;

  const searchRequestKey = searchActive
    ? JSON.stringify([searchScopeKey, debouncedTerm, retryCount])
    : "";

  // Dropdown keyword search (300ms debounced + AbortController + stale-response guard)
  useEffect(() => {
    moreControllerRef.current?.abort();
    moreControllerRef.current = null;
    setLoadingMore(false);
    setLoadMoreError(null);
    setFailedPage(null);
    setScrollToEnd(false);
    if (!searchRequestKey || (!searchItemsRef.current && !searchPageRef.current)) {
      abortSearch();
      return;
    }

    let active = true;
    void runSearch(async (signal) => searchPageRef.current
      ? searchPageRef.current(debouncedTerm, 1, signal)
      : { items: await searchItemsRef.current!(debouncedTerm, signal), page: 1, lastPage: 1 })
      .then((outcome) => {
        if (!active || outcome.status === "aborted") return;
        setSearchResult({
          key: searchRequestKey,
          items: outcome.data.items,
          page: outcome.data.page,
          lastPage: outcome.data.lastPage,
          error: null,
        });
        setActiveIndex(0);
      })
      .catch((caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        setSearchResult({
          key: searchRequestKey,
          items: [],
          error:
            caught instanceof Error
              ? caught.message
              : typeof caught === "object" &&
                  caught !== null &&
                  "message" in caught &&
                  typeof (caught as { message?: unknown }).message === "string"
                ? (caught as { message: string }).message
                : errorMessage ?? tUi("errorMessage"),
        });
      });

    return () => {
      active = false;
      abortSearch();
      moreControllerRef.current?.abort();
    };
  }, [abortSearch, debouncedTerm, errorMessage, runSearch, searchRequestKey, tUi]);

  const loadPage = useCallback((nextPage: number) => {
    if (!searchPageRef.current || !searchRequestKey || searchResult.key !== searchRequestKey || moreControllerRef.current || nextPage < 1 || nextPage > (searchResult.lastPage ?? 1)) return;
    const controller = new AbortController();
    moreControllerRef.current = controller;
    setLoadingMore(true);
    setLoadMoreError(null);
    void searchPageRef.current(debouncedTerm, nextPage, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setFailedPage(null);
      if (replacePageResults) {
        const backwards = nextPage < (searchResult.page ?? 1);
        setScrollToEnd(backwards);
        setActiveIndex(backwards ? Math.max(0, result.items.length - 1) : 0);
      }
      setSearchResult((previous) => {
        if (previous.key !== searchRequestKey) return previous;
        const existing = new Set(previous.items.map((item) => String(item.id)));
        return { ...previous, items: replacePageResults ? result.items : [...previous.items, ...result.items.filter((item) => !existing.has(String(item.id)))], page: nextPage, lastPage: result.lastPage };
      });
    }).catch((caught: unknown) => {
      if (!controller.signal.aborted && !isAbortError(caught)) { setFailedPage(nextPage); setLoadMoreError(caught instanceof Error ? caught.message : errorMessage ?? tUi("errorMessage")); }
    }).finally(() => {
      if (moreControllerRef.current === controller) { moreControllerRef.current = null; setLoadingMore(false); }
    });
  }, [debouncedTerm, errorMessage, replacePageResults, searchRequestKey, searchResult, tUi]);
  const loadMore = useCallback(() => loadPage(failedPage ?? (searchResult.page ?? 1) + 1), [failedPage, loadPage, searchResult.page]);

  const hasExactAdapter = Boolean(exactLookup);
  const exactActive =
    autoExactLookup &&
    hasExactAdapter &&
    !disabled &&
    !readOnly &&
    selectedItem == null &&
    debouncedTerm !== "" &&
    debouncedTerm === term &&
    meetsSearchThreshold(debouncedTerm, minChars, isExactLookupQuery);

  const exactRequestKey = exactActive ? JSON.stringify(["exact", searchScopeKey, debouncedTerm]) : "";

  // Optional debounced auto-exact lookup (only when no item is currently selected)
  useEffect(() => {
    if (!exactRequestKey || !exactLookupRef.current) return;

    let active = true;
    void runExact((signal) => exactLookupRef.current!(debouncedTerm, signal))
      .then((outcome) => {
        if (!active || outcome.status === "aborted") return;
        const result = outcome.data;
        if (result.status === "matched") {
          if (excludedSet.has(String(result.item.id))) {
            setExactState({ key: exactRequestKey, status: "excluded" });
            return;
          }
          setExactState({ key: exactRequestKey, status: "idle" });
          onSelectRef.current(result.item);
        } else {
          setExactState({ key: exactRequestKey, status: result.status });
        }
      })
      .catch((caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        setExactState({ key: exactRequestKey, status: "error" });
      });

    return () => {
      active = false;
      abortExact();
    };
  }, [abortExact, debouncedTerm, exactRequestKey, excludedSet, runExact]);

  const loading = Boolean(searchRequestKey) && searchResult.key !== searchRequestKey;
  const fetchError =
    searchRequestKey && searchResult.key === searchRequestKey
      ? searchResult.error
      : null;

  const items = useMemo(() => {
    if (!searchRequestKey || searchResult.key !== searchRequestKey) return [];
    if (excludedSet.size === 0) return searchResult.items;
    return searchResult.items.filter(
      (item) =>
        !excludedSet.has(String(item.id)) ||
        (selectedItem != null && String(selectedItem.id) === String(item.id)),
    );
  }, [excludedSet, searchRequestKey, searchResult, selectedItem]);

  const exactStatus: ExactStatus =
    exactState.key === exactRequestKey
      ? exactState.status
      : exactRequestKey
        ? "loading"
        : exactState.key === `manual:${term}`
          ? exactState.status
          : "idle";

  const choose = useCallback(
    (item: SearchResultItem<T>) => {
      abortSearch();
      abortExact();
      setExactState({ key: "", status: "idle" });
      setOpen(false);
      onSelect(item);
      if (clearOnSelect) {
        setKeyword("");
        setSearchResult({ key: "", items: [], error: null });
        inputRef.current?.blur();
      }
    },
    [abortExact, abortSearch, clearOnSelect, onSelect, setKeyword],
  );

  const triggerExactLookupNow = useCallback(async () => {
    if (!exactLookupRef.current || !term || disabled || readOnly) return;
    const manualKey = `manual:${term}`;
    setExactState({ key: manualKey, status: "loading" });
    try {
      const outcome = await runExact((signal) =>
        exactLookupRef.current!(term, signal),
      );
      if (outcome.status === "aborted") return;
      const result = outcome.data;
      if (result.status === "matched") {
        if (
          excludedSet.has(String(result.item.id)) &&
          (!selectedItem || String(selectedItem.id) !== String(result.item.id))
        ) {
          setExactState({ key: manualKey, status: "excluded" });
          return;
        }
        choose(result.item);
      } else {
        setExactState({ key: manualKey, status: result.status });
      }
    } catch (caught: unknown) {
      if (!isAbortError(caught)) {
        setExactState({ key: manualKey, status: "error" });
      }
    }
  }, [choose, disabled, excludedSet, readOnly, runExact, selectedItem, term]);

  function handleClear() {
    abortSearch();
    abortExact();
    setExactState({ key: "", status: "idle" });
    setSearchResult({ key: "", items: [], error: null });
    setKeyword("");
    onClear?.();
    inputRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      return;
    }

    if (loadingMore && event.key === "Enter") { event.preventDefault(); return; }

    if (showPanel && items.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((prev) => (prev + 1) % items.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((prev) => (prev - 1 + items.length) % items.length);
        return;
      }
      if (event.key === "Home") {
        event.preventDefault();
        setActiveIndex(0);
        return;
      }
      if (event.key === "End") {
        event.preventDefault();
        setActiveIndex(items.length - 1);
        return;
      }
      if (event.key === "Enter") {
        const current = items[activeIndex];
        if (current && !current.disabled) {
          event.preventDefault();
          choose(current);
          return;
        }
      }
    }

    if (event.key === "Enter" && exactLookupRef.current && term) {
      event.preventDefault();
      void triggerExactLookupNow();
    }
  }

  const showPanel =
    showDropdown &&
    hasSearchAdapter &&
    open &&
    readyForSearch &&
    !disabled &&
    !readOnly;

  const hasClear = Boolean((rawKeyword || selectedItem) && !disabled && !readOnly);
  const hasPicker = Boolean(onOpenPicker && !readOnly);
  const rightPadding =
    hasClear && hasPicker
      ? size === "lg"
        ? "pe-20"
        : "pe-18"
      : hasClear || hasPicker || loading
        ? size === "lg"
          ? "pe-12"
          : "pe-10"
        : "";

  const exactMessage =
    exactStatus === "loading"
      ? (exactStatusMessages?.loading ?? tUi("loading"))
      : exactStatus === "notFound"
        ? (exactStatusMessages?.notFound ?? tUi("searchExactNotFound"))
        : exactStatus === "ambiguous"
          ? (exactStatusMessages?.ambiguous ?? tUi("searchExactNotFound"))
          : exactStatus === "excluded"
            ? (exactStatusMessages?.excluded ?? tUi("searchExactNotFound"))
            : exactStatus === "incomplete"
              ? (exactStatusMessages?.incomplete ??
                exactStatusMessages?.ambiguous ??
                tUi("searchExactNotFound"))
              : exactStatus === "error"
                ? (exactStatusMessages?.error ?? tUi("errorMessage"))
                : null;

  return (
    <FormField
      label={label}
      hideLabel={hideLabel}
      required={required}
      error={error}
      hint={hint}
      className={className}
      inputId={`${listId}-input`}
    >
      <div className="relative">
        <div className="relative">
          <Search
            className={`pointer-events-none absolute inset-y-0 my-auto text-muted-soft ${
              size === "lg" ? "start-3.5 h-4.5 w-4.5" : "start-3 h-4 w-4"
            }`}
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            id={`${listId}-input`}
            type="text"
            autoComplete="off"
            role={showDropdown && hasSearchAdapter ? "combobox" : undefined}
            aria-expanded={showDropdown && hasSearchAdapter ? showPanel : undefined}
            aria-controls={showDropdown && hasSearchAdapter ? listId : undefined}
            aria-autocomplete={showDropdown && hasSearchAdapter ? "list" : undefined}
            aria-activedescendant={
              showPanel && items[activeIndex]
                ? `${listId}-opt-${String(items[activeIndex].id)}`
                : undefined
            }
            aria-label={ariaLabel ?? label}
            aria-required={required || undefined}
            aria-invalid={error ? true : undefined}
            aria-describedby={[error && `${listId}-input-error`, hint && `${listId}-input-hint`].filter(Boolean).join(" ") || undefined}
            disabled={disabled}
            readOnly={readOnly}
            maxLength={maxLength}
            value={rawKeyword}
            placeholder={placeholder ?? tUi("selectSearch")}
            onChange={(event) => {
              setExactState({ key: "", status: "idle" });
              setKeyword(event.target.value);
              if (showDropdown && hasSearchAdapter) setOpen(true);
            }}
            onFocus={() => {
              if (blurTimerRef.current != null) {
                window.clearTimeout(blurTimerRef.current);
                blurTimerRef.current = null;
              }
              if (showDropdown && hasSearchAdapter) setOpen(true);
            }}
            onBlur={() => {
              blurTimerRef.current = window.setTimeout(() => setOpen(false), 150);
            }}
            onKeyDown={handleKeyDown}
            className={`${controlClass} ${readOnly ? controlReadOnlyClass : ""} ${
              size === "lg" ? "h-12 rounded-2xl ps-11" : "ps-9"
            } ${rightPadding} ${inputClassName}`.trim()}
          />

          <div
            className={`absolute inset-y-0 flex items-center gap-1 ${
              size === "lg" ? "end-2" : "end-1.5"
            }`}
          >
            {loading || exactStatus === "loading" ? (
              <Loader2
                className="h-4 w-4 animate-spin text-muted"
                aria-hidden="true"
              />
            ) : hasClear ? (
              <button
                type="button"
                onClick={handleClear}
                aria-label={tUi("selectClear")}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}

            {hasPicker ? (
              <button
                type="button"
                disabled={disabled}
                onClick={() => {
                  setOpen(false);
                  onOpenPicker?.();
                }}
                aria-label={pickerButtonLabel ?? tCommon("search")}
                title={pickerButtonLabel ?? tCommon("search")}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Search className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        {showMinCharsHint && !readyForSearch ? (
          <p className="mt-1.5 text-xs text-muted">
            {minCharsMessage ?? tUi("searchMinChars", { count: minChars })}
          </p>
        ) : null}

        {exactMessage ? (
          <p
            role={exactStatus === "error" ? "alert" : "status"}
            className={`mt-1 text-xs ${exactStatus === "error" ? "text-danger" : "text-muted"}`}
          >
            {exactMessage}
          </p>
        ) : null}

        {showPanel ? (
          <div className="absolute inset-x-0 top-full z-40 mt-1.5 overflow-hidden rounded-[var(--radius-card)] border border-border bg-surface shadow-[var(--shadow-card)]">
            <SearchResultList
              id={listId}
              ariaLabel={label}
              items={items}
              loading={loading}
              error={fetchError}
              onRetry={() => setRetryCount((c) => c + 1)}
              activeIndex={activeIndex}
              onActiveIndexChange={setActiveIndex}
              selectedIds={selectedIds}
              onSelect={choose}
              emptyMessage={emptyMessage ?? tUi("selectEmpty")}
              compact
              skeletonCount={3}
              renderItem={renderItem}
              onLoadMore={searchPage && searchResult.key === searchRequestKey && (searchResult.page ?? 1) < (searchResult.lastPage ?? 1) ? loadMore : undefined}
              onLoadPrevious={replacePageResults && searchPage && searchResult.key === searchRequestKey && (searchResult.page ?? 1) > 1 ? () => loadPage((searchResult.page ?? 1) - 1) : undefined}
              loadingMore={loadingMore}
              loadMoreError={loadMoreError}
              scrollResetKey={replacePageResults ? `${searchRequestKey}:${searchResult.page ?? 1}` : undefined}
              scrollResetToEnd={scrollToEnd}
            />
            {replacePageResults && searchResult.key === searchRequestKey && (searchResult.page ?? 1) > 1 ? <div className="flex items-center justify-between border-t border-border px-3 py-2 text-xs text-muted">
              <button type="button" disabled={loadingMore} className="rounded px-2 py-1 text-brand-ink hover:bg-surface-muted disabled:opacity-50" onMouseDown={(event) => event.preventDefault()} onClick={() => loadPage((searchResult.page ?? 1) - 1)}>{tCommon("previous")}</button>
              <span role={loadingMore ? "status" : undefined}>{loadingMore ? tUi("loading") : tUi("pageOf", { page: searchResult.page ?? 1, totalPages: searchResult.lastPage ?? 1 })}</span>
              {loadMoreError ? <span role="alert" className="text-danger">{loadMoreError} <button type="button" className="rounded px-2 py-1" onMouseDown={(event) => event.preventDefault()} onClick={loadMore}>{tCommon("retry")}</button></span> : null}
            </div> : null}
          </div>
        ) : null}
      </div>
    </FormField>
  );
}
