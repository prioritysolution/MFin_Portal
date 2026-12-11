"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { DEFAULT_SEARCH_DEBOUNCE_MS, isAbortError } from "@/hooks";
import { Plus } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { ModulePageShell } from "@/components/shared/ModulePageShell";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { masterModulePages } from "@/lib/modules/module.types";
import { fetchApplOptions, isApplOptionsClientError } from "@/features/master/appl-options";
import { fetchAcctCategoryList, isAcctCategoryClientError } from "@/features/master/acct-category/services/acct-category-client";
import {
  AcctLedgerFilters,
  type AcctLedgerFilterValues,
  type AcctLedgerMainHeadOption,
} from "@/features/master/acct-ledger/components/AcctLedgerFilters";
import { AcctLedgerTable } from "@/features/master/acct-ledger/components/AcctLedgerTable";
import { AcctLedgerForm } from "@/features/master/acct-ledger/components/AcctLedgerForm";
import {
  createAcctLedger,
  fetchAcctLedgerList,
  isAcctLedgerClientError,
  updateAcctLedger,
} from "@/features/master/acct-ledger/services/acct-ledger-client";
import {
  fetchAcctHeadList,
  isAcctHeadClientError,
} from "@/features/master/acct-head/services/acct-head-client";
import type { AcctHead } from "@/features/master/acct-head/types/acct-head.types";
import type {
  AcctLedger,
  AcctLedgerCreateInput,
  AcctLedgerUpdateInput,
  PaginationMeta,
} from "@/features/master/acct-ledger/types/acct-ledger.types";
import { ACCT_LEDGER_DEFAULT_PER_PAGE } from "@/features/master/acct-ledger/types/acct-ledger.types";

const DEFAULT_FILTERS: AcctLedgerFilterValues = {
  keyword: "",
  categId: "",
  mainhdId: "",
  ledgerType: "",
  isActive: "",
};

const SEARCH_DEBOUNCE_MS = DEFAULT_SEARCH_DEBOUNCE_MS;

function filtersEqual(
  a: AcctLedgerFilterValues,
  b: AcctLedgerFilterValues,
): boolean {
  return (
    a.keyword === b.keyword &&
    a.categId === b.categId &&
    a.mainhdId === b.mainhdId &&
    a.ledgerType === b.ledgerType &&
    a.isActive === b.isActive
  );
}

export type AcctLedgerViewProps = {
  embedded?: boolean;
};

export function AcctLedgerView({ embedded = false }: AcctLedgerViewProps = {}) {
  const t = useTranslations("master.acctLedger");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const pageMeta = masterModulePages.acctLedger.toJSON();

  const [filters, setFilters] =
    useState<AcctLedgerFilterValues>(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] =
    useState<AcctLedgerFilterValues>(DEFAULT_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(ACCT_LEDGER_DEFAULT_PER_PAGE);
  const [items, setItems] = useState<AcctLedger[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [mainHeads, setMainHeads] = useState<AcctHead[] | null>(null);
  const [mainHeadsError, setMainHeadsError] = useState(false);
  const [filterMainHeads, setFilterMainHeads] = useState<AcctLedgerMainHeadOption[]>([]);
  const [categories, setCategories] = useState<AcctLedgerMainHeadOption[]>([]);
  const [categoryOptionsError, setCategoryOptionsError] = useState(false);
  const [filterHeadsLoading, setFilterHeadsLoading] = useState(false);
  const [filterHeadsError, setFilterHeadsError] = useState(false);
  const [ledgerTypes, setLedgerTypes] = useState<AcctLedgerMainHeadOption[]>([]);
  const [ledgerTypesError, setLedgerTypesError] = useState(false);
  const [cashLedgerIds, setCashLedgerIds] = useState<number[]>([]);
  const [cashCheckLoading, setCashCheckLoading] = useState(false);
  const [cashCheckError, setCashCheckError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [reloadKey, setReloadKey] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [editing, setEditing] = useState<AcctLedger | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useToastText();
  const [statusBusyId, setStatusBusyId] = useState<number | null>(null);
  const [statusConfirmTarget, setStatusConfirmTarget] = useState<AcctLedger | null>(null);

  useEffect(() => {
    if (!formOpen) return;
    let cancelled = false;
    async function checkCashLedgers() {
      setCashCheckLoading(true);
      setCashCheckError(false);
      try {
        const cashOptions = ledgerTypes.filter((option) => !option.disabled && option.label.trim().toLocaleLowerCase() === "cash");
        if (cashOptions.length !== 1) throw new Error("Cash type unavailable");
        const cashCode = cashOptions[0].value;
        const result = await fetchAcctLedgerList({ page: 1, perPage: 20, ledgerType: cashCode });
        const ids = result.items
          .filter((item) => item.ledgerType === cashCode)
          .map((item) => item.ledgerId);
        if (!cancelled) setCashLedgerIds(ids);
      } catch (err) {
        if (cancelled) return;
        setCashCheckError(true);
        if (isAcctLedgerClientError(err) && err.status === 401) router.replace("/login");
      } finally {
        if (!cancelled) setCashCheckLoading(false);
      }
    }
    void checkCashLedgers();
    return () => { cancelled = true; };
  }, [formOpen, ledgerTypes, router]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadCategories() {
      try {
        const options: AcctLedgerMainHeadOption[] = [];
        let pageNo = 1;
        let lastPage = 1;
        do {
          const result = await fetchAcctCategoryList(
            { page: pageNo, perPage: 200 },
            controller.signal,
          );
          options.push(...result.items.map((item) => ({ value: String(item.categId), label: item.categName })));
          if (!result.meta && result.items.length === 200) throw new Error("Category pagination missing");
          lastPage = result.meta?.lastPage ?? 1;
          pageNo += 1;
        } while (pageNo <= lastPage);
        if (!controller.signal.aborted) { setCategories(options); setCategoryOptionsError(false); }
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        setCategoryOptionsError(true);
        if (isAcctCategoryClientError(err) && err.status === 401) router.replace("/login");
      }
    }
    void loadCategories();
    return () => { controller.abort(); };
  }, [router]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadFilterHeads() {
      setFilterHeadsLoading(true);
      setFilterHeadsError(false);
      setFilterMainHeads([]);
      try {
        const options: AcctLedgerMainHeadOption[] = [];
        let pageNo = 1;
        let lastPage = 1;
        do {
          const result = await fetchAcctHeadList(
            { page: pageNo, perPage: 200, categId: filters.categId ? Number(filters.categId) : undefined },
            controller.signal,
          );
          options.push(...result.items.map((item) => ({ value: String(item.mainhdId), label: item.mainhdCode ? `${item.mainhdName} (${item.mainhdCode})` : item.mainhdName })));
          if (!result.meta && result.items.length === 200) throw new Error("Main head pagination missing");
          lastPage = result.meta?.lastPage ?? 1;
          pageNo += 1;
        } while (pageNo <= lastPage);
        if (!controller.signal.aborted) setFilterMainHeads(options);
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        setFilterHeadsError(true);
        if (isAcctHeadClientError(err) && err.status === 401) router.replace("/login");
      } finally {
        if (!controller.signal.aborted) setFilterHeadsLoading(false);
      }
    }
    void loadFilterHeads();
    return () => { controller.abort(); };
  }, [filters.categId, router]);

  useEffect(() => {
    const controller = new AbortController();
    void fetchApplOptions(52, true, controller.signal).then((options) => {
      if (!controller.signal.aborted) {
        setLedgerTypes(options.map((option) => ({ value: String(option.optCode), label: option.optDescription, disabled: !option.isActive })));
        setLedgerTypesError(false);
      }
    }).catch((err) => {
      if (controller.signal.aborted || isAbortError(err)) return;
      setLedgerTypesError(true);
      if (isApplOptionsClientError(err) && err.status === 401) router.replace("/login");
    });
    return () => { controller.abort(); };
  }, [router]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadMainHeads() {
      try {
        const heads: AcctHead[] = [];
        let page = 1;
        let lastPage = 1;
        do {
          const result = await fetchAcctHeadList(
            { page, perPage: 200, isActive: 1 },
            controller.signal,
          );
          if (controller.signal.aborted) return;
          heads.push(...result.items);
          if (!result.meta && result.items.length === 200) {
            throw new Error("Main head pagination missing");
          }
          lastPage = result.meta?.lastPage ?? 1;
          page += 1;
        } while (page <= lastPage);
        setMainHeads(heads);
        setMainHeadsError(false);
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        setMainHeadsError(true);
        if (isAcctHeadClientError(err) && err.status === 401) {
          router.replace("/login");
        }
      }
    }

    void loadMainHeads();
    return () => {
      controller.abort();
    };
  }, [router]);

  useEffect(() => {
    if (filtersEqual(filters, appliedFilters)) return;
    const timer = window.setTimeout(() => {
      setPage(1);
      setAppliedFilters(filters);
      setSuccessMessage(null);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [filters, appliedFilters]);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError(false);
      setErrorMessage(undefined);
      try {
        const mainhdId = Number(appliedFilters.mainhdId);
        const selectedCategoryName = appliedFilters.categId
          ? categories.find((item) => item.value === appliedFilters.categId)?.label.trim()
          : undefined;
        const serverCategName =
          selectedCategoryName && selectedCategoryName.length <= 100
            ? selectedCategoryName
            : undefined;
        const query = {
          keyword: appliedFilters.keyword.trim() || undefined,
          mainhdId:
            Number.isFinite(mainhdId) && mainhdId > 0 ? mainhdId : undefined,
          ledgerType: appliedFilters.ledgerType.trim() || undefined,
          categName: serverCategName,
          categId: appliedFilters.categId ? Number(appliedFilters.categId) : undefined,
          isActive:
            appliedFilters.isActive === ""
              ? undefined
              : Number(appliedFilters.isActive),
        };
        if (appliedFilters.categId && !serverCategName) {
          const direct = await fetchAcctLedgerList({ ...query, page, perPage: pageSize }, controller.signal);
          if (controller.signal.aborted) return;
          if (direct.categoryIdFilterSupported) {
            setItems(direct.items);
            setMeta(direct.meta);
            return;
          }
          const matches: AcctLedger[] = [];
          let pageNo = 1;
          let lastPage = 1;
          do {
            const result = await fetchAcctLedgerList(
              { ...query, page: pageNo, perPage: 200 },
              controller.signal,
            );
            if (controller.signal.aborted) return;
            matches.push(...result.items.filter((item) => item.categId === Number(appliedFilters.categId)));
            if (!result.meta && result.items.length === 200) throw new Error("Ledger pagination missing");
            lastPage = result.meta?.lastPage ?? 1;
            pageNo += 1;
          } while (pageNo <= lastPage);
          if (controller.signal.aborted) return;
          const total = matches.length;
          setItems(matches.slice((page - 1) * pageSize, page * pageSize));
          setMeta({ total, page, perPage: pageSize, lastPage: Math.max(1, Math.ceil(total / pageSize)), hasMore: page * pageSize < total });
          return;
        }
        const result = await fetchAcctLedgerList(
          { ...query, page, perPage: pageSize },
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setItems(result.items);
        setMeta(result.meta);
      } catch (err) {
        if (controller.signal.aborted || isAbortError(err)) return;
        if (isAcctLedgerClientError(err) && err.status === 401) {
          router.replace("/login");
          return;
        }
        setError(true);
        setErrorMessage(
          isAcctLedgerClientError(err) ? err.message : tErrors("generic"),
        );
        setItems([]);
        setMeta(null);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => {
      controller.abort();
    };
  }, [appliedFilters, categories, page, pageSize, reloadKey, router, tErrors]);

  function openCreate() {
    setFormMode("create");
    setEditing(null);
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(ledger: AcctLedger) {
    setFormMode("edit");
    setEditing(ledger);
    setFormError(null);
    setFormOpen(true);
  }

  async function handleCreate(input: AcctLedgerCreateInput) {
    setSaving(true);
    setFormError(null);
    try {
      await createAcctLedger(input);
      setFormOpen(false);
      setEditing(null);
      setSuccessMessage(t("createSuccess"));
      setReloadKey((key) => key + 1);
    } catch (err) {
      if (isAcctLedgerClientError(err) && err.status === 401) {
        router.replace("/login");
        return;
      }
      setFormError(
        isAcctLedgerClientError(err) ? err.message : tErrors("generic"),
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdate(input: AcctLedgerUpdateInput) {
    setSaving(true);
    setFormError(null);
    try {
      await updateAcctLedger(input);
      setFormOpen(false);
      setEditing(null);
      const selectedHead = mainHeads?.find((head) => head.mainhdId === input.mainhdId);
      setItems((prev) =>
        prev.map((item) =>
          item.ledgerId === input.ledgerId
            ? {
                ...item,
                ledgerName: input.ledgerName,
                mainhdId: input.mainhdId,
                mainhdCode: selectedHead?.mainhdCode ?? item.mainhdCode,
                mainhdName: selectedHead?.mainhdName ?? item.mainhdName,
                categId: selectedHead?.categId ?? item.categId,
                categCode: selectedHead?.categCode ?? item.categCode,
                categName: selectedHead?.categName ?? item.categName,
                ledgerType: input.ledgerType == null ? null : String(input.ledgerType),
                ledgerTypeDesc:
                  input.ledgerType == null
                    ? null
                    : ledgerTypes.find((opt) => opt.value === String(input.ledgerType))
                        ?.label ?? item.ledgerTypeDesc,
                isActive:
                  input.isActive !== undefined ? input.isActive : item.isActive,
              }
            : item,
        ),
      );
      setSuccessMessage(t("updateSuccess"));
      setReloadKey((key) => key + 1);
    } catch (err) {
      if (isAcctLedgerClientError(err) && err.status === 401) {
        router.replace("/login");
        return;
      }
      setFormError(
        isAcctLedgerClientError(err) ? err.message : tErrors("generic"),
      );
    } finally {
      setSaving(false);
    }
  }

  function handleToggleStatus(ledger: AcctLedger) {
    setStatusConfirmTarget(ledger);
  }

  async function executeToggleStatus(ledger: AcctLedger) {
    const nextActive = !ledger.isActive;
    setStatusBusyId(ledger.ledgerId);
    setSuccessMessage(null);
    try {
      await updateAcctLedger({
        ledgerId: ledger.ledgerId,
        ledgerName: ledger.ledgerName,
        mainhdId: ledger.mainhdId,
        ledgerType: ledger.ledgerType,
        isActive: nextActive,
      });
      setItems((prev) =>
        prev.map((item) =>
          item.ledgerId === ledger.ledgerId
            ? { ...item, isActive: nextActive }
            : item,
        ),
      );
      setSuccessMessage(
        nextActive ? t("activateSuccess") : t("deactivateSuccess"),
      );
      setReloadKey((key) => key + 1);
    } catch (err) {
      if (isAcctLedgerClientError(err) && err.status === 401) {
        router.replace("/login");
        return;
      }
      setError(true);
      setErrorMessage(
        isAcctLedgerClientError(err) ? err.message : tErrors("generic"),
      );
    } finally {
      setStatusBusyId(null);
    }
  }

  const body = (
    <>
      <PageToast message={successMessage} />

      <AcctLedgerFilters
        values={filters}
        mainHeads={filterMainHeads}
        categories={categories}
        categoryOptionsError={categoryOptionsError}
        mainHeadsLoading={filterHeadsLoading}
        mainHeadsError={filterHeadsError}
        ledgerTypes={ledgerTypes}
        ledgerTypesError={ledgerTypesError}
        onChange={setFilters}
        onReset={() => {
          setFilters(DEFAULT_FILTERS);
          setAppliedFilters(DEFAULT_FILTERS);
          setPage(1);
          setSuccessMessage(null);
        }}
      />

      <AcctLedgerTable
        items={items}
        meta={meta}
        page={page}
        pageSize={pageSize}
        loading={loading}
        error={error}
        errorMessage={errorMessage}
        statusBusyId={statusBusyId}
        ledgerTypes={ledgerTypes}
        onRetry={() => setReloadKey((key) => key + 1)}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        onEdit={openEdit}
        onToggleStatus={handleToggleStatus}
        headerActions={
          <Button type="button" icon={Plus} onClick={openCreate}>
            {t("add")}
          </Button>
        }
      />

      <AcctLedgerForm
        open={formOpen}
        mode={formMode}
        ledger={editing}
        mainHeads={mainHeads}
        mainHeadsError={mainHeadsError}
        categories={categories}
        categoryOptionsError={categoryOptionsError}
        ledgerTypes={ledgerTypes}
        ledgerTypesError={ledgerTypesError}
        cashLedgerIds={cashLedgerIds}
        cashCheckLoading={cashCheckLoading}
        cashCheckError={cashCheckError}
        saving={saving}
        errorMessage={formError}
        onClose={() => {
          if (saving) return;
          setFormOpen(false);
          setFormError(null);
        }}
        onCreate={handleCreate}
        onUpdate={handleUpdate}
      />

      <ConfirmDialog
        open={Boolean(statusConfirmTarget)}
        onClose={() => setStatusConfirmTarget(null)}
        onConfirm={async () => {
          if (!statusConfirmTarget) return;
          const target = statusConfirmTarget;
          setStatusConfirmTarget(null);
          await executeToggleStatus(target);
        }}
        actionType={
          statusConfirmTarget?.isActive ? "deactivate" : "activate"
        }
        itemName={statusConfirmTarget?.ledgerName}
        itemType="Account Ledger"
      />
    </>
  );

  if (embedded) {
    return <div className="flex min-w-0 flex-col gap-4 sm:gap-5">{body}</div>;
  }

  return <ModulePageShell page={pageMeta}>{body}</ModulePageShell>;
}
