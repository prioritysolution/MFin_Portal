"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { DataPage } from "@/components/shared/DataPage";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Button } from "@/components/ui/Button";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { masterModulePages } from "@/lib/modules/module.types";

import { DepositSchemeSetupTable } from "./DepositSchemeSetupTable";
import { DepositSchemeSetupForm } from "./DepositSchemeSetupForm";
import {
  DepositSchemeSetupFilters,
  type DepositSchemeSetupFilterValues,
} from "./DepositSchemeSetupFilters";

import {
  fetchDepositSchemeSetups,
  saveDepositSchemeSetup,
  toggleDepositSchemeStatus,
  isDepositSchemesClientError,
} from "../services/deposit-schemes-client";

import type {
  DepositSchemeSetup,
  DepositSchemeSetupSaveInput,
  PaginationMeta,
} from "../types/deposit-schemes.types";

const SEARCH_DEBOUNCE_MS = 350;

const DEFAULT_SETUP_FILTERS: DepositSchemeSetupFilterValues = {
  search: "",
  depositTypeCd: "",
  isActive: "",
};

function setupFiltersEqual(
  a: DepositSchemeSetupFilterValues,
  b: DepositSchemeSetupFilterValues,
): boolean {
  return (
    a.search === b.search &&
    a.depositTypeCd === b.depositTypeCd &&
    a.isActive === b.isActive
  );
}

export function DepositSchemesView() {
  const pageMeta = masterModulePages.depositSchemes.toJSON();
  return (
    <DataPage page={pageMeta}>
      <SetupSection />
    </DataPage>
  );
}

function SetupSection() {
  const t = useTranslations("master.depositSchemes.setup");
  const tGlobal = useTranslations("master.depositSchemes");
  const tErrors = useTranslations("errors");

  const [filters, setFilters] =
    useState<DepositSchemeSetupFilterValues>(DEFAULT_SETUP_FILTERS);
  const [appliedFilters, setAppliedFilters] =
    useState<DepositSchemeSetupFilterValues>(DEFAULT_SETUP_FILTERS);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [items, setItems] = useState<DepositSchemeSetup[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [reloadKey, setReloadKey] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [editing, setEditing] = useState<DepositSchemeSetup | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusBusyId, setStatusBusyId] = useState<number | null>(null);
  const [statusConfirmTarget, setStatusConfirmTarget] =
    useState<DepositSchemeSetup | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useToastText();
  const [actionError, setActionError] = useToastText();

  useEffect(() => {
    if (setupFiltersEqual(filters, appliedFilters)) return;
    const timer = window.setTimeout(() => {
      setPage(1);
      setAppliedFilters(filters);
      setSuccessMessage(null);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [filters, appliedFilters, setSuccessMessage]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      setError(false);
      setErrorMessage(undefined);
      try {
        const result = await fetchDepositSchemeSetups({
          page,
          perPage: pageSize,
          search: appliedFilters.search.trim() || undefined,
          depositTypeCd: appliedFilters.depositTypeCd
            ? Number(appliedFilters.depositTypeCd)
            : undefined,
          isActive:
            appliedFilters.isActive === ""
              ? undefined
              : Number(appliedFilters.isActive),
        });
        if (cancelled) return;
        setItems(result.items);
        setMeta(result.meta);
      } catch (err) {
        if (cancelled) return;
        setError(true);
        setErrorMessage(
          isDepositSchemesClientError(err) ? err.message : tErrors("generic"),
        );
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [page, pageSize, reloadKey, appliedFilters, tErrors]);

  function openCreate() {
    setFormMode("create");
    setEditing(null);
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(item: DepositSchemeSetup) {
    setFormMode("edit");
    setEditing(item);
    setFormError(null);
    setFormOpen(true);
  }

  async function handleSave(input: DepositSchemeSetupSaveInput) {
    setSaving(true);
    setFormError(null);
    try {
      await saveDepositSchemeSetup(input);
      setFormOpen(false);
      setEditing(null);
      setSuccessMessage(input.schemeId ? t("updateSuccess") : t("createSuccess"));
      setReloadKey((key) => key + 1);
    } catch (err) {
      setFormError(
        isDepositSchemesClientError(err) ? err.message : tErrors("generic"),
      );
    } finally {
      setSaving(false);
    }
  }

  async function executeToggleActive(item: DepositSchemeSetup) {
    const nextActive = !item.isActive;
    setStatusBusyId(item.id);
    setSuccessMessage(null);
    setActionError(null);
    try {
      await toggleDepositSchemeStatus(item.id, nextActive);
      setSuccessMessage(
        nextActive ? t("activateSuccess") : t("deactivateSuccess"),
      );
      setReloadKey((key) => key + 1);
    } catch (err) {
      setActionError(
        isDepositSchemesClientError(err) ? err.message : tErrors("generic"),
      );
    } finally {
      setStatusBusyId(null);
    }
  }

  return (
    <>
      <PageToast message={successMessage} />
      <PageToast message={actionError} tone="error" />

      <DepositSchemeSetupFilters
        values={filters}
        onChange={setFilters}
        onReset={() => {
          setFilters(DEFAULT_SETUP_FILTERS);
          setAppliedFilters(DEFAULT_SETUP_FILTERS);
          setPage(1);
          setSuccessMessage(null);
        }}
      />

      <DepositSchemeSetupTable
        items={items}
        meta={meta}
        page={page}
        pageSize={pageSize}
        loading={loading}
        error={error}
        errorMessage={errorMessage}
        statusBusyId={statusBusyId}
        onRetry={() => setReloadKey((key) => key + 1)}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        onEdit={openEdit}
        onToggleActive={setStatusConfirmTarget}
        headerActions={
          <Button type="button" icon={Plus} onClick={openCreate}>
            {t("add")}
          </Button>
        }
      />

      <DepositSchemeSetupForm
        open={formOpen}
        mode={formMode}
        setup={editing}
        saving={saving}
        errorMessage={formError}
        onClose={() => {
          if (saving) return;
          setFormOpen(false);
          setFormError(null);
        }}
        onSubmit={handleSave}
      />

      <ConfirmDialog
        open={Boolean(statusConfirmTarget)}
        onClose={() => setStatusConfirmTarget(null)}
        onConfirm={async () => {
          if (!statusConfirmTarget) return;
          const target = statusConfirmTarget;
          setStatusConfirmTarget(null);
          await executeToggleActive(target);
        }}
        actionType={statusConfirmTarget?.isActive ? "deactivate" : "activate"}
        itemName={statusConfirmTarget?.schemeName}
        itemType={tGlobal("confirm.itemTypeSetup")}
      />
    </>
  );
}
