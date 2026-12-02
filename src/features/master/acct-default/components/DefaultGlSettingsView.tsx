"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { Select } from "@/components/ui/Select";
import { SelectField, TextField } from "@/components/ui/Form";
import { showToast } from "@/components/ui/toast";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { SettingsActionBar } from "@/features/master/components/SettingsActionBar";
import {
  fetchAcctDefaults,
  isAcctDefaultClientError,
  updateAcctDefault,
} from "@/features/master/acct-default/services/acct-default-client";
import type {
  AcctDefaultSetting,
  AcctDefaultUpdateInput,
} from "@/features/master/acct-default/types/acct-default.types";
import { fetchAcctCategoryList } from "@/features/master/acct-category/services/acct-category-client";
import type { AcctCategory } from "@/features/master/acct-category/types/acct-category.types";
import { fetchAcctHeadList } from "@/features/master/acct-head/services/acct-head-client";
import type { AcctHead } from "@/features/master/acct-head/types/acct-head.types";
import {
  fetchAcctLedgerList,
  isAcctLedgerClientError,
} from "@/features/master/acct-ledger/services/acct-ledger-client";
import type { AcctLedger } from "@/features/master/acct-ledger/types/acct-ledger.types";

type DefaultGlSettingsViewProps = {
  canEdit: boolean;
  discardToken?: number;
  onDirtyChange?: (dirty: boolean) => void;
};

type RowDraft = {
  ledgerId: number | null;
  isActive: boolean | null;
};

type RowLedgerFilter = {
  categId?: string;
  mainhdId?: string;
};

type FilterMode = "all" | "mapped" | "unmapped" | "active" | "inactive";

function formatLedgerPurpose(raw: string): string {
  const cleaned = raw.replace(/\s*ledger\s*id$/i, "").trim();
  return cleaned || raw;
}

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

async function loadAllPages<T>(
  fetchPage: (page: number) => Promise<{
    items: T[];
    meta: { hasMore: boolean } | null;
  }>,
  getKey: (item: T) => number,
): Promise<T[]> {
  const byId = new Map<number, T>();
  let page = 1;
  let hasMore = false;
  do {
    const result = await fetchPage(page);
    for (const item of result.items) {
      byId.set(getKey(item), item);
    }
    hasMore = result.meta?.hasMore === true && result.items.length > 0;
    page += 1;
  } while (hasMore && page <= 50);
  return Array.from(byId.values());
}

function formatLedgerLabel(ledger: {
  ledgerId: number;
  ledgerName?: string | null;
  ledgerCode?: string | null;
}): string {
  if (ledger.ledgerName && ledger.ledgerCode) {
    return `${ledger.ledgerName} (${ledger.ledgerCode})`;
  }
  return ledger.ledgerName || ledger.ledgerCode || `#${ledger.ledgerId}`;
}

export function DefaultGlSettingsView({
  canEdit,
  discardToken = 0,
  onDirtyChange,
}: DefaultGlSettingsViewProps) {
  const t = useTranslations("master.acctDefault");
  const tUi = useTranslations("ui");
  const tOrg = useTranslations("master.orgSettings");
  const tHead = useTranslations("master.acctHead");
  const tLedger = useTranslations("master.acctLedger");

  const [items, setItems] = useState<AcctDefaultSetting[]>([]);
  const [ledgers, setLedgers] = useState<AcctLedger[]>([]);
  const [categories, setCategories] = useState<AcctCategory[]>([]);
  const [mainHeads, setMainHeads] = useState<AcctHead[]>([]);
  const [ledgerError, setLedgerError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<number, RowDraft>>({});
  const [rowFilters, setRowFilters] = useState<Record<number, RowLedgerFilter>>(
    {},
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<FilterMode>("all");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setLedgerError(null);

    Promise.allSettled([
      fetchAcctDefaults(controller.signal),
      loadAllPages(
        (page) => fetchAcctLedgerList({ page, perPage: 200, isActive: 1 }),
        (ledger) => ledger.ledgerId,
      ),
      loadAllPages(
        (page) => fetchAcctCategoryList({ page, perPage: 200 }),
        (category) => category.categId,
      ),
      loadAllPages(
        (page) => fetchAcctHeadList({ page, perPage: 200 }),
        (head) => head.mainhdId,
      ),
    ])
      .then(
        ([
          defaultsResult,
          ledgersResult,
          categoriesResult,
          mainHeadsResult,
        ]) => {
          if (controller.signal.aborted) return;
          if (defaultsResult.status === "rejected") {
            const err = defaultsResult.reason;
            setError(
              isAcctDefaultClientError(err) ? err.message : t("loadError"),
            );
            return;
          }
          const rows = defaultsResult.value;
          setItems(rows);
          setDrafts(
            Object.fromEntries(
              rows.map((row) => [
                row.id,
                { ledgerId: row.ledgerId, isActive: row.isActive },
              ]),
            ),
          );
          setRowFilters({});
          if (ledgersResult.status === "fulfilled") {
            setLedgers(ledgersResult.value);
          } else {
            setLedgers([]);
            const err = ledgersResult.reason;
            setLedgerError(
              isAcctLedgerClientError(err)
                ? err.message
                : t.has("ledgerLoadError")
                  ? t("ledgerLoadError")
                  : "Unable to load active ledgers.",
            );
          }
          setCategories(
            categoriesResult.status === "fulfilled"
              ? categoriesResult.value
              : [],
          );
          setMainHeads(
            mainHeadsResult.status === "fulfilled"
              ? mainHeadsResult.value
              : [],
          );
        },
      )
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [reloadKey, t]);

  useEffect(() => {
    if (discardToken === 0) return;
    setDrafts(
      Object.fromEntries(
        items.map((row) => [
          row.id,
          { ledgerId: row.ledgerId, isActive: row.isActive },
        ]),
      ),
    );
    setRowFilters({});
  }, [discardToken, items]);

  const activeLedgerIds = useMemo(
    () => new Set(ledgers.map((ledger) => ledger.ledgerId)),
    [ledgers],
  );

  const ledgerById = useMemo(
    () => new Map(ledgers.map((ledger) => [ledger.ledgerId, ledger])),
    [ledgers],
  );

  const categoryOptions = useMemo(() => {
    if (categories.length > 0) {
      return categories.map((category) => ({
        value: String(category.categId),
        label: category.categName,
      }));
    }
    const derived = new Map<number, string>();
    for (const ledger of ledgers) {
      if (ledger.categId != null && ledger.categName) {
        derived.set(ledger.categId, ledger.categName);
      }
    }
    return Array.from(derived.entries()).map(([id, name]) => ({
      value: String(id),
      label: name,
    }));
  }, [categories, ledgers]);

  const normalizedMainHeads = useMemo(() => {
    if (mainHeads.length > 0) {
      return mainHeads.map((head) => ({
        mainhdId: head.mainhdId,
        categId: head.categId,
        label: head.mainhdCode
          ? `${head.mainhdName} (${head.mainhdCode})`
          : head.mainhdName,
      }));
    }
    const derived = new Map<
      number,
      { mainhdId: number; categId: number | null; label: string }
    >();
    for (const ledger of ledgers) {
      if (ledger.mainhdName) {
        derived.set(ledger.mainhdId, {
          mainhdId: ledger.mainhdId,
          categId: ledger.categId,
          label: ledger.mainhdCode
            ? `${ledger.mainhdName} (${ledger.mainhdCode})`
            : ledger.mainhdName,
        });
      }
    }
    return Array.from(derived.values());
  }, [ledgers, mainHeads]);

  function mainHeadOptionsForRow(rowCategId: string) {
    const selectedCategory = rowCategId ? Number(rowCategId) : null;
    return [
      { value: "", label: tLedger("filters.mainHeadAll") },
      ...normalizedMainHeads
        .filter(
          (head) =>
            selectedCategory == null || head.categId === selectedCategory,
        )
        .map((head) => ({
          value: String(head.mainhdId),
          label: head.label,
        })),
    ];
  }

  const mappedCount = useMemo(
    () =>
      items.filter((item) => (drafts[item.id]?.ledgerId ?? item.ledgerId) != null)
        .length,
    [drafts, items],
  );
  const unmappedCount = Math.max(0, items.length - mappedCount);

  const dirtyRows = useMemo(
    () =>
      items.filter((item) => {
        const draft = drafts[item.id];
        if (!draft) return false;
        return (
          draft.ledgerId !== item.ledgerId || draft.isActive !== item.isActive
        );
      }),
    [drafts, items],
  );

  useEffect(() => {
    onDirtyChange?.(dirtyRows.length > 0);
  }, [dirtyRows.length, onDirtyChange]);

  function hasNonActiveLedgerIssue(
    item: AcctDefaultSetting,
    draft: RowDraft,
  ): boolean {
    if (draft.ledgerId == null || draft.isActive !== true) return false;
    if (activeLedgerIds.has(draft.ledgerId)) return false;
    return draft.ledgerId === item.ledgerId && item.ledgerIsActive !== true;
  }

  const hasValidationErrors = useMemo(
    () =>
      items.some((item) => {
        const draft = drafts[item.id];
        return draft ? hasNonActiveLedgerIssue(item, draft) : false;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- activeLedgerIds tracks valid active ledgers
    [activeLedgerIds, drafts, items],
  );

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();

    return items.filter((item) => {
      const draft = drafts[item.id] ?? {
        ledgerId: item.ledgerId,
        isActive: item.isActive,
      };
      const mappedLedger =
        draft.ledgerId != null ? ledgerById.get(draft.ledgerId) : undefined;

      if (filterMode === "mapped" && draft.ledgerId == null) return false;
      if (filterMode === "unmapped" && draft.ledgerId != null) return false;
      if (filterMode === "active" && draft.isActive !== true) return false;
      if (filterMode === "inactive" && draft.isActive !== false) return false;

      if (!term) return true;
      return (
        formatLedgerPurpose(item.purpose).toLowerCase().includes(term) ||
        item.purpose.toLowerCase().includes(term) ||
        (item.ledgerName?.toLowerCase().includes(term) ?? false) ||
        (item.ledgerCode?.toLowerCase().includes(term) ?? false) ||
        (mappedLedger?.ledgerName.toLowerCase().includes(term) ?? false) ||
        (mappedLedger?.ledgerCode.toLowerCase().includes(term) ?? false) ||
        (mappedLedger?.categName?.toLowerCase().includes(term) ?? false) ||
        (mappedLedger?.mainhdName?.toLowerCase().includes(term) ?? false) ||
        (mappedLedger?.mainhdCode?.toLowerCase().includes(term) ?? false) ||
        String(item.id).includes(term)
      );
    });
  }, [drafts, filterMode, items, ledgerById, search]);

  const filterOptions = [
    { value: "all", label: t("filters.all") },
    { value: "mapped", label: t("filters.mapped") },
    { value: "unmapped", label: t("filters.unmapped") },
    { value: "active", label: t("filters.active") },
    { value: "inactive", label: t("filters.inactive") },
  ];

  function ledgerOptionsForRow(
    item: AcctDefaultSetting,
    selectedId: number | null,
    rowCategId: string,
    rowMainhdId: string,
  ) {
    const selectedCategory = rowCategId ? Number(rowCategId) : null;
    const selectedMainHead = rowMainhdId ? Number(rowMainhdId) : null;
    const filteredLedgers = ledgers.filter((ledger) => {
      if (selectedCategory != null && ledger.categId !== selectedCategory) {
        return false;
      }
      if (selectedMainHead != null && ledger.mainhdId !== selectedMainHead) {
        return false;
      }
      return true;
    });
    const filteredIds = new Set(filteredLedgers.map((l) => l.ledgerId));
    const filteredOptions = filteredLedgers.map((ledger) => ({
      value: String(ledger.ledgerId),
      label: formatLedgerLabel(ledger),
    }));

    if (
      selectedId != null &&
      !activeLedgerIds.has(selectedId) &&
      item.ledgerId === selectedId
    ) {
      const tag =
        item.ledgerIsActive === false
          ? t("ledgerInactiveTag")
          : t("ledgerMissingTag");
      const base = formatLedgerLabel({
        ledgerId: item.ledgerId,
        ledgerName: item.ledgerName,
        ledgerCode: item.ledgerCode,
      });
      return [
        { value: String(item.ledgerId), label: `${base} — ${tag}` },
        ...filteredOptions,
      ];
    }
    if (selectedId != null && !filteredIds.has(selectedId)) {
      const selectedLedger = ledgerById.get(selectedId);
      if (selectedLedger) {
        return [
          {
            value: String(selectedLedger.ledgerId),
            label: formatLedgerLabel(selectedLedger),
          },
          ...filteredOptions,
        ];
      }
    }
    return filteredOptions;
  }

  function handleDiscard() {
    setDrafts(
      Object.fromEntries(
        items.map((row) => [
          row.id,
          { ledgerId: row.ledgerId, isActive: row.isActive },
        ]),
      ),
    );
    setRowFilters({});
  }

  async function handleSaveAll() {
    if (!canEdit || dirtyRows.length === 0 || hasValidationErrors || saving) {
      return;
    }
    setSaving(true);
    let savedCount = 0;
    try {
      for (const item of dirtyRows) {
        const draft = drafts[item.id];
        if (!draft) continue;
        const payload: AcctDefaultUpdateInput = { id: item.id };
        if (draft.ledgerId !== item.ledgerId) {
          payload.ledgerId = draft.ledgerId;
        }
        if (draft.isActive !== item.isActive && draft.isActive != null) {
          payload.isActive = draft.isActive;
        }
        if (payload.ledgerId === undefined && payload.isActive === undefined) {
          continue;
        }
        const updated = await updateAcctDefault(payload);
        savedCount += 1;
        setItems((prev) =>
          prev.map((row) => (row.id === updated.id ? updated : row)),
        );
        setDrafts((prev) => ({
          ...prev,
          [updated.id]: {
            ledgerId: updated.ledgerId,
            isActive: updated.isActive,
          },
        }));
        setRowFilters((prev) => {
          if (!(updated.id in prev)) return prev;
          const next = { ...prev };
          delete next[updated.id];
          return next;
        });
      }
      if (savedCount > 0) {
        showToast(t("saveAllSuccess", { count: savedCount }));
      }
    } catch (err: unknown) {
      showToast(
        isAcctDefaultClientError(err) ? err.message : t("saveError"),
        "error",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card
      className="rounded-xl"
      title={t("title")}
      description={t("description")}
      trailing={
        !loading && !error && items.length > 0 ? (
          <Badge tone="info">
            {t("summary", { mapped: mappedCount, total: items.length })}
          </Badge>
        ) : null
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        {!canEdit ? <Alert tone="info">{t("readOnly")}</Alert> : null}
        {ledgerError ? <Alert tone="warning">{ledgerError}</Alert> : null}

        {!loading && !error && items.length > 0 ? (
          <div className="grid grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => setFilterMode("all")}
              className={`rounded-xl border px-4 py-2.5 text-start transition ${
                filterMode === "all"
                  ? "border-brand/50 bg-brand-soft/30"
                  : "border-border bg-slate-50/70 hover:border-border-strong"
              }`}
            >
              <p className="text-xs font-medium text-muted">
                {t("stats.total")}
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
                {padTwo(items.length)}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("mapped")}
              className={`rounded-xl border px-4 py-2.5 text-start transition ${
                filterMode === "mapped"
                  ? "border-brand/50 bg-brand-soft/30"
                  : "border-border bg-slate-50/70 hover:border-border-strong"
              }`}
            >
              <p className="text-xs font-medium text-muted">
                {t("stats.mapped")}
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-brand-ink">
                {padTwo(mappedCount)}
              </p>
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("unmapped")}
              className={`rounded-xl border px-4 py-2.5 text-start transition ${
                filterMode === "unmapped"
                  ? "border-brand/50 bg-brand-soft/30"
                  : "border-border bg-slate-50/70 hover:border-border-strong"
              }`}
            >
              <p className="text-xs font-medium text-muted">
                {t("stats.unmapped")}
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-700">
                {padTwo(unmappedCount)}
              </p>
            </button>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_13rem]">
          <TextField
            label={t("filters.search")}
            value={search}
            onChange={setSearch}
            placeholder={t("filters.searchPlaceholder")}
            type="search"
            trailing={<Search className="h-4 w-4 text-muted" aria-hidden="true" />}
          />
          <SelectField
            label={t("filters.status")}
            value={filterMode}
            searchable={false}
            clearable={false}
            options={filterOptions}
            onChange={(value) => setFilterMode((value || "all") as FilterMode)}
          />
        </div>

        {loading ? (
          <div
            className="flex flex-col gap-2"
            aria-busy="true"
            aria-label={t("loading")}
          >
            {Array.from({ length: 6 }, (_, index) => (
              <Skeleton key={index} className="h-14 w-full" />
            ))}
          </div>
        ) : error ? (
          <ErrorState
            title={t("loadErrorTitle")}
            message={error}
            onRetry={() => setReloadKey((key) => key + 1)}
          />
        ) : items.length === 0 ? (
          <EmptyState title={t("emptyTitle")} message={t("emptyMessage")} />
        ) : visible.length === 0 ? (
          <EmptyState title={t("noMatchTitle")} message={t("noMatchMessage")} />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[900px] border-collapse text-left text-[13px] sm:text-sm">
              <thead>
                <tr className="border-b border-border bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <th scope="col" className="px-4 py-2.5">
                    {t("columns.purpose")}
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    {tHead("filters.category")}
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    {tLedger("filters.mainHead")}
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    {t("columns.ledger")}
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    {t("columns.mapping")}
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-end">
                    {t("columns.enabled")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-surface">
                {visible.map((item) => {
                  const draft = drafts[item.id] ?? {
                    ledgerId: item.ledgerId,
                    isActive: item.isActive,
                  };
                  const selectedLedger =
                    draft.ledgerId != null
                      ? ledgerById.get(draft.ledgerId)
                      : undefined;
                  const rowFilter = rowFilters[item.id];
                  const effectiveCategId =
                    rowFilter?.categId !== undefined
                      ? rowFilter.categId
                      : selectedLedger?.categId != null
                        ? String(selectedLedger.categId)
                        : "";
                  const effectiveMainhdId =
                    rowFilter?.mainhdId !== undefined
                      ? rowFilter.mainhdId
                      : selectedLedger?.mainhdId != null
                        ? String(selectedLedger.mainhdId)
                        : "";
                  const isDirty =
                    draft.ledgerId !== item.ledgerId ||
                    draft.isActive !== item.isActive;
                  const ledgerWarning =
                    draft.ledgerId === item.ledgerId &&
                    item.ledgerId != null &&
                    item.ledgerIsActive !== true;
                  const ledgerBlockedError = hasNonActiveLedgerIssue(item, draft)
                    ? t("errors.activeRequiresActiveLedger")
                    : undefined;

                  return (
                    <tr
                      key={item.id}
                      className={`h-[60px] transition-colors ${
                        isDirty ? "bg-brand-soft/20" : "hover:bg-slate-50/70"
                      }`}
                    >
                      <td className="px-4 py-2.5 align-middle">
                        <div className="flex flex-col">
                          <span className="font-medium text-slate-900">
                            {formatLedgerPurpose(item.purpose)}
                          </span>
                          {ledgerBlockedError ? (
                            <span className="mt-0.5 text-xs text-rose-600">
                              {ledgerBlockedError}
                            </span>
                          ) : null}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 align-middle">
                        <div className="w-[165px]">
                          <Select
                            aria-label={`${formatLedgerPurpose(item.purpose)} ${tHead("filters.category")}`}
                            size="sm"
                            menuMinWidth={220}
                            value={effectiveCategId}
                            searchable
                            clearable
                            disabled={!canEdit || saving}
                            placeholder={tHead("filters.categoryAll")}
                            searchPlaceholder={tUi("selectSearch")}
                            emptyMessage={tUi("selectEmpty")}
                            options={[
                              { value: "", label: tHead("filters.categoryAll") },
                              ...categoryOptions,
                            ]}
                            onChange={(value) => {
                              setRowFilters((prev) => ({
                                ...prev,
                                [item.id]: {
                                  categId: value,
                                  mainhdId: "",
                                },
                              }));
                            }}
                          />
                        </div>
                      </td>

                      <td className="px-3 py-2.5 align-middle">
                        <div className="w-[185px]">
                          <Select
                            aria-label={`${formatLedgerPurpose(item.purpose)} ${tLedger("filters.mainHead")}`}
                            size="sm"
                            menuMinWidth={240}
                            value={effectiveMainhdId}
                            searchable
                            clearable
                            disabled={!canEdit || saving}
                            placeholder={tLedger("filters.mainHeadAll")}
                            searchPlaceholder={tUi("selectSearch")}
                            emptyMessage={tUi("selectEmpty")}
                            options={mainHeadOptionsForRow(effectiveCategId)}
                            onChange={(value) => {
                              setRowFilters((prev) => ({
                                ...prev,
                                [item.id]: {
                                  categId: effectiveCategId,
                                  mainhdId: value,
                                },
                              }));
                            }}
                          />
                        </div>
                      </td>

                      <td className="px-3 py-2.5 align-middle">
                        <div className="w-[230px]">
                          <Select
                            aria-label={formatLedgerPurpose(item.purpose)}
                            size="sm"
                            menuMinWidth={280}
                            value={draft.ledgerId != null ? String(draft.ledgerId) : ""}
                            searchable
                            clearable
                            disabled={!canEdit || saving}
                            placeholder={t("fields.ledgerPlaceholder")}
                            searchPlaceholder={tUi("selectSearch")}
                            emptyMessage={tUi("selectEmpty")}
                            aria-invalid={ledgerBlockedError ? true : undefined}
                            options={ledgerOptionsForRow(
                              item,
                              draft.ledgerId,
                              effectiveCategId,
                              effectiveMainhdId,
                            )}
                            onChange={(value) => {
                              const nextLedgerId = value ? Number(value) : null;
                              const resolvedLedgerId =
                                nextLedgerId != null &&
                                Number.isFinite(nextLedgerId)
                                  ? nextLedgerId
                                  : null;
                              setDrafts((prev) => ({
                                ...prev,
                                [item.id]: {
                                  ...draft,
                                  ledgerId: resolvedLedgerId,
                                },
                              }));
                              if (resolvedLedgerId != null) {
                                setRowFilters((prev) => {
                                  if (!(item.id in prev)) return prev;
                                  const next = { ...prev };
                                  delete next[item.id];
                                  return next;
                                });
                              }
                            }}
                          />
                        </div>
                      </td>

                      <td className="px-4 py-2 align-middle whitespace-nowrap">
                        {ledgerWarning ? (
                          <Badge tone="amber">
                            {item.ledgerIsActive === false
                              ? t("ledgerInactiveTag")
                              : t("ledgerMissingTag")}
                          </Badge>
                        ) : draft.ledgerId != null ? (
                          <Badge tone="success">{t("mapping.mapped")}</Badge>
                        ) : (
                          <Badge tone="neutral">{t("mapping.unmapped")}</Badge>
                        )}
                      </td>

                      <td className="px-4 py-2 text-end align-middle">
                        <div className="inline-flex items-center justify-end">
                          <Switch
                            checked={draft.isActive === true}
                            disabled={!canEdit || saving}
                            label={t("toggleLabel", {
                              purpose: formatLedgerPurpose(item.purpose),
                            })}
                            onChange={(checked) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [item.id]: { ...draft, isActive: checked },
                              }))
                            }
                          />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {canEdit && !loading && !error && items.length > 0 ? (
          <SettingsActionBar
            dirtyCount={dirtyRows.length}
            hasErrors={hasValidationErrors}
            saving={saving}
            errorText={
              hasValidationErrors ? t("errors.fixBeforeSave") : undefined
            }
            onDiscard={handleDiscard}
            onSave={() => void handleSaveAll()}
            saveLabel={tOrg("actions.saveChanges")}
            savingLabel={t("saving")}
            discardLabel={tOrg("actions.discard")}
            noChangesLabel={tOrg("actions.noChanges")}
            unsavedLabel={tOrg("actions.unsavedCount", {
              count: dirtyRows.length,
            })}
          />
        ) : null}
      </div>
    </Card>
  );
}
