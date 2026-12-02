"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarPlus, Plus } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { ModulePageShell } from "@/components/shared/ModulePageShell";
import { Button } from "@/components/ui/Button";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { formatDateDMY } from "@/lib/date-format";
import { masterModulePages } from "@/lib/modules/module.types";
import {
  HolidayFilters,
  type HolidayFilterValues,
} from "@/features/master/holiday/components/HolidayFilters";
import { HolidayTable } from "@/features/master/holiday/components/HolidayTable";
import { HolidayForm } from "@/features/master/holiday/components/HolidayForm";
import { getHolidayNextYearTarget } from "@/features/master/holiday/mappers/holiday.mapper";
import {
  copyHolidayToNextYear,
  deleteHoliday,
  fetchHolidayList,
  isHolidayClientError,
  saveHoliday,
} from "@/features/master/holiday/services/holiday-client";
import {
  fetchApplOptions,
  isApplOptionsClientError,
  type ApplOption,
} from "@/features/master/appl-options";
import type {
  Holiday,
  HolidaySaveInput,
  PaginationMeta,
} from "@/features/master/holiday/types/holiday.types";
import {
  HOLIDAY_DEFAULT_PER_PAGE,
  HOLIDAY_TYPE_OPT_GRP_ID,
} from "@/features/master/holiday/types/holiday.types";

const DEFAULT_FILTERS: HolidayFilterValues = {
  search: "",
  year: "",
  holiType: "",
  fromDate: "",
  toDate: "",
};

const SEARCH_DEBOUNCE_MS = 350;

function filtersEqual(a: HolidayFilterValues, b: HolidayFilterValues): boolean {
  return (
    a.search === b.search &&
    a.year === b.year &&
    a.holiType === b.holiType &&
    a.fromDate === b.fromDate &&
    a.toDate === b.toDate
  );
}

function buildYearOptions(items: Holiday[], editing: Holiday | null) {
  const currentYear = new Date().getFullYear();
  const minYear = Math.min(2020, currentYear - 5);
  const maxYear = currentYear + 5;
  const years = new Set<number>();
  for (let year = maxYear; year >= minYear; year -= 1) {
    years.add(year);
  }
  for (const item of items) {
    if (item.year != null) years.add(item.year);
  }
  if (editing?.year != null) {
    years.add(editing.year);
  }
  return Array.from(years)
    .sort((a, b) => b - a)
    .map((year) => ({ value: String(year), label: String(year) }));
}

export function HolidayView() {
  const t = useTranslations("master.holiday");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const pageMeta = masterModulePages.holiday.toJSON();

  const [filters, setFilters] = useState<HolidayFilterValues>(DEFAULT_FILTERS);
  const [appliedFilters, setAppliedFilters] =
    useState<HolidayFilterValues>(DEFAULT_FILTERS);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(HOLIDAY_DEFAULT_PER_PAGE);
  const [items, setItems] = useState<Holiday[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | undefined>();
  const [reloadKey, setReloadKey] = useState(0);

  const [holiTypeOptionsRaw, setHoliTypeOptionsRaw] = useState<ApplOption[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<"create" | "edit">("create");
  const [editing, setEditing] = useState<Holiday | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copyTarget, setCopyTarget] = useState<Holiday | null>(null);
  const [copying, setCopying] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Holiday | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [successMessage, setSuccessMessage] = useToastText();
  const [actionError, setActionError] = useToastText();

  const yearOptions = useMemo(
    () => buildYearOptions(items, editing),
    [items, editing],
  );

  const sortedHoliTypes = useMemo(
    () =>
      [...holiTypeOptionsRaw].sort(
        (left, right) => left.srlNo - right.srlNo || left.optCode - right.optCode,
      ),
    [holiTypeOptionsRaw],
  );

  const activeTypeOptions = useMemo(
    () =>
      sortedHoliTypes
        .filter((option) => option.isActive)
        .map((option) => ({
          value: String(option.optCode),
          label: option.optDescription,
        })),
    [sortedHoliTypes],
  );

  const allTypeOptions = useMemo(
    () =>
      sortedHoliTypes.map((option) => ({
        value: String(option.optCode),
        label: option.optDescription,
      })),
    [sortedHoliTypes],
  );

  const typeLabels = useMemo(
    () =>
      Object.fromEntries(
        sortedHoliTypes.map((option) => [option.optCode, option.optDescription]),
      ) as Record<number, string>,
    [sortedHoliTypes],
  );

  useEffect(() => {
    let cancelled = false;

    async function loadLookups() {
      try {
        const types = await fetchApplOptions(HOLIDAY_TYPE_OPT_GRP_ID, true);
        if (!cancelled) setHoliTypeOptionsRaw(types);
      } catch (err) {
        if (cancelled) return;
        if (isApplOptionsClientError(err) && err.status === 401) {
          router.replace("/login");
        }
      }
    }

    void loadLookups();
    return () => {
      cancelled = true;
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
  }, [filters, appliedFilters, setSuccessMessage]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setError(false);
      setErrorMessage(undefined);
      try {
        const result = await fetchHolidayList({
          page,
          perPage: pageSize,
          search: appliedFilters.search.trim() || undefined,
          year:
            appliedFilters.year === ""
              ? undefined
              : Number(appliedFilters.year),
          holiType:
            appliedFilters.holiType === ""
              ? undefined
              : Number(appliedFilters.holiType),
          fromDate: appliedFilters.fromDate || undefined,
          toDate: appliedFilters.toDate || undefined,
        });
        if (cancelled) return;
        setItems(result.items);
        setMeta(result.meta);
      } catch (err) {
        if (cancelled) return;
        if (isHolidayClientError(err) && err.status === 401) {
          router.replace("/login");
          return;
        }
        setError(true);
        setErrorMessage(
          isHolidayClientError(err) ? err.message : tErrors("generic"),
        );
        setItems([]);
        setMeta(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [appliedFilters, page, pageSize, reloadKey, router, tErrors]);

  function openCreate() {
    setFormMode("create");
    setEditing(null);
    setFormError(null);
    setFormOpen(true);
  }

  function openEdit(holiday: Holiday) {
    setFormMode("edit");
    setEditing(holiday);
    setFormError(null);
    setFormOpen(true);
  }

  async function handleSave(input: HolidaySaveInput) {
    setSaving(true);
    setFormError(null);
    try {
      await saveHoliday(input);
      setFormOpen(false);
      setEditing(null);
      setSuccessMessage(
        input.id != null ? t("updateSuccess") : t("createSuccess"),
      );
      setReloadKey((key) => key + 1);
    } catch (err) {
      if (isHolidayClientError(err) && err.status === 401) {
        router.replace("/login");
        return;
      }
      setFormError(isHolidayClientError(err) ? err.message : tErrors("generic"));
    } finally {
      setSaving(false);
    }
  }

  const copyTargetInfo = useMemo(
    () => (copyTarget ? getHolidayNextYearTarget(copyTarget) : null),
    [copyTarget],
  );

  async function executeCopyNextYear() {
    if (!copyTarget || !copyTargetInfo?.eligible) return;
    setCopying(true);
    setSuccessMessage(null);
    setActionError(null);
    try {
      const created = await copyHolidayToNextYear(copyTarget.id);
      const nextYear = created.year ?? copyTargetInfo.nextYear;
      const nextDate = formatDateDMY(
        created.holidayDate || copyTargetInfo.nextIsoDate,
      );
      setSuccessMessage(
        t("copySuccess", { year: String(nextYear), date: nextDate }),
      );
      setReloadKey((key) => key + 1);
    } catch (err) {
      if (isHolidayClientError(err) && err.status === 401) {
        router.replace("/login");
        return;
      }
      setActionError(
        isHolidayClientError(err) ? err.message : tErrors("generic"),
      );
    } finally {
      setCopying(false);
      setCopyTarget(null);
    }
  }

  async function executeDeleteHoliday() {
    if (!deleteTarget) return;
    setDeleting(true);
    setSuccessMessage(null);
    setActionError(null);
    try {
      await deleteHoliday(deleteTarget.id);
      setSuccessMessage(
        t("deleteSuccess", {
          purpose: deleteTarget.purpose,
          date: formatDateDMY(deleteTarget.holidayDate),
        }),
      );
      setReloadKey((key) => key + 1);
    } catch (err) {
      if (isHolidayClientError(err) && err.status === 401) {
        router.replace("/login");
        return;
      }
      setActionError(
        isHolidayClientError(err) ? err.message : tErrors("generic"),
      );
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  }

  const defaultFormYear =
    appliedFilters.year || filters.year || String(new Date().getFullYear());

  return (
    <ModulePageShell page={pageMeta}>
      <PageToast message={successMessage} />
      <PageToast message={actionError} tone="error" />

      <HolidayFilters
        values={filters}
        yearOptions={yearOptions}
        typeOptions={allTypeOptions}
        onChange={setFilters}
        onReset={() => {
          setFilters(DEFAULT_FILTERS);
          setAppliedFilters(DEFAULT_FILTERS);
          setPage(1);
          setSuccessMessage(null);
        }}
      />

      <HolidayTable
        items={items}
        meta={meta}
        typeLabels={typeLabels}
        page={page}
        pageSize={pageSize}
        loading={loading}
        error={error}
        errorMessage={errorMessage}
        onRetry={() => setReloadKey((key) => key + 1)}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        onEdit={openEdit}
        onCopyNextYear={(row) => {
          setActionError(null);
          setCopyTarget(row);
        }}
        copyBusyId={copying ? copyTarget?.id ?? null : null}
        onDelete={(row) => {
          setActionError(null);
          setDeleteTarget(row);
        }}
        deleteBusyId={deleting ? deleteTarget?.id ?? null : null}
        headerActions={
          <Button type="button" icon={Plus} onClick={openCreate}>
            {t("add")}
          </Button>
        }
      />

      <ConfirmDialog
        open={Boolean(copyTarget && copyTargetInfo?.eligible)}
        onClose={() => {
          if (!copying) setCopyTarget(null);
        }}
        onConfirm={executeCopyNextYear}
        actionType="custom"
        variant="primary"
        icon={CalendarPlus}
        loading={copying}
        title={
          copyTargetInfo?.eligible
            ? t("copyDialogTitle", { year: String(copyTargetInfo.nextYear) })
            : undefined
        }
        description={
          copyTarget && copyTargetInfo?.eligible
            ? t("copyDialogDescription", {
                currentDate: formatDateDMY(copyTarget.holidayDate),
                nextDate: formatDateDMY(copyTargetInfo.nextIsoDate),
                purpose: copyTarget.purpose,
                year: String(copyTargetInfo.nextYear),
              })
            : undefined
        }
        itemName={
          copyTarget && copyTargetInfo?.eligible
            ? `${copyTarget.purpose} · ${formatDateDMY(copyTargetInfo.nextIsoDate)}`
            : undefined
        }
        itemType={t("copyItemType")}
        confirmLabel={
          copyTargetInfo?.eligible
            ? t("copyDialogConfirm", { year: String(copyTargetInfo.nextYear) })
            : undefined
        }
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleting) setDeleteTarget(null);
        }}
        onConfirm={executeDeleteHoliday}
        actionType="delete"
        loading={deleting}
        title={t("deleteDialogTitle")}
        description={
          deleteTarget
            ? t("deleteDialogDescription", {
                purpose: deleteTarget.purpose,
                date: formatDateDMY(deleteTarget.holidayDate),
              })
            : undefined
        }
        itemName={
          deleteTarget
            ? `${deleteTarget.purpose} · ${formatDateDMY(deleteTarget.holidayDate)}`
            : undefined
        }
        itemType={t("deleteItemType")}
        confirmLabel={t("deleteDialogConfirm")}
      />

      <HolidayForm
        open={formOpen}
        mode={formMode}
        holiday={editing}
        defaultYear={defaultFormYear}
        yearOptions={yearOptions}
        typeOptions={activeTypeOptions}
        allTypeLabels={typeLabels}
        saving={saving}
        errorMessage={formError}
        onClose={() => {
          if (saving) return;
          setFormOpen(false);
          setFormError(null);
        }}
        onSubmit={handleSave}
      />
    </ModulePageShell>
  );
}
