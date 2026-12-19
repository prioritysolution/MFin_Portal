"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  Ban,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  Pencil,
  Plus,
  RotateCw,
  Save,
  Search,
  Tags,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { CheckboxField, SelectField, TextField } from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { fetchApplOptions, type ApplOption } from "@/features/master/appl-options";
import { useDebouncedValue } from "@/hooks";
import {
  fetchLoanPurposes,
  isLoanPurposesClientError,
  saveLoanPurpose,
  toggleLoanPurposeStatus,
} from "../services/loan-purposes-client";
import { loanPurposeSaveInputSchema } from "../schemas/loan-purposes.schema";
import type {
  LoanPurpose,
  LoanPurposePaginationMeta,
} from "../types/loan-purposes.types";

const PER_PAGE = 20;
const OPT_LOAN_PURPOSE_CATEGORY = 58;

type PurposeFormState = {
  purposeId?: number;
  purposeName: string;
  purpCate: string;
  projectRequired: boolean | null;
  verificationRequired: boolean;
  isActive: boolean;
};

const EMPTY_FORM: PurposeFormState = {
  purposeName: "",
  purpCate: "",
  projectRequired: false,
  verificationRequired: false,
  isActive: true,
};

export function LoanPurposeMasterModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("master.loanSchemes.purposes");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const tSections = useTranslations("los.applications.workspace.sections");
  const tRequirement = useTranslations("los.applications.workspace.guarantor");

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [statusFilter, setStatusFilter] = useState<"" | "1" | "0">("");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);

  const [listState, setListState] = useState<{
    key: string;
    items: LoanPurpose[];
    meta: LoanPurposePaginationMeta;
    error: string | null;
  } | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [form, setForm] = useState<PurposeFormState>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [confirmTarget, setConfirmTarget] = useState<LoanPurpose | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [successMsg, setSuccessMsg] = useToastText();
  const [actionErr, setActionErr] = useToastText();
  const [categoryState, setCategoryState] = useState<{
    loaded: boolean;
    options: ApplOption[];
  }>({ loaded: false, options: [] });

  useEffect(() => {
    if (!open || categoryState.loaded) return;
    let cancelled = false;
    fetchApplOptions(OPT_LOAN_PURPOSE_CATEGORY)
      .then((opts) => {
        if (!cancelled) {
          setCategoryState({ loaded: true, options: opts });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCategoryState({ loaded: true, options: [] });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, categoryState.loaded]);

  const categoryLabelMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const opt of categoryState.options) {
      map.set(opt.optCode, opt.optDescription);
    }
    return map;
  }, [categoryState.options]);

  const categorySelectOptions = useMemo(() => {
    const base = categoryState.options.map((opt) => ({
      value: String(opt.optCode),
      label: opt.optDescription,
    }));
    if (
      form.purpCate !== "" &&
      !base.some((o) => o.value === form.purpCate)
    ) {
      base.unshift({
        value: form.purpCate,
        label: `#${form.purpCate}`,
      });
    }
    return [{ value: "", label: t("placeholders.none") }, ...base];
  }, [categoryState.options, form.purpCate, t]);

  const queryKey = open
    ? `${debouncedSearch.trim()}:${statusFilter}:${page}:${reloadKey}`
    : "";

  useEffect(() => {
    if (!queryKey) return;
    const controller = new AbortController();

    fetchLoanPurposes(
      {
        page,
        perPage: PER_PAGE,
        keyword: debouncedSearch.trim() || undefined,
        isActive: statusFilter === "" ? undefined : Number(statusFilter) as 0 | 1,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setListState({
          key: queryKey,
          items: res.items,
          meta: res.meta,
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setListState({
          key: queryKey,
          items: [],
          meta: {
            total: 0,
            page: 1,
            perPage: PER_PAGE,
            lastPage: 1,
            hasMore: false,
          },
          error: isLoanPurposesClientError(err)
            ? err.message
            : tErrors("generic"),
        });
      });

    return () => controller.abort();
  }, [queryKey, page, debouncedSearch, statusFilter, tErrors]);

  const loading = Boolean(queryKey && listState?.key !== queryKey);
  const items = queryKey && listState?.key === queryKey ? listState.items : [];
  const meta =
    queryKey && listState?.key === queryKey
      ? listState.meta
      : { total: 0, page: 1, perPage: PER_PAGE, lastPage: 1, hasMore: false };
  const loadError =
    queryKey && listState?.key === queryKey ? listState.error : null;

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setFieldErrors({});
    setFormError(null);
    setEditorOpen(true);
  };

  const openEdit = (row: LoanPurpose) => {
    setForm({
      purposeId: row.id,
      purposeName: row.purposeName,
      purpCate: row.purpCate != null ? String(row.purpCate) : "",
      projectRequired: row.projectRequired,
      verificationRequired: row.verificationRequired,
      isActive: row.isActive,
    });
    setFieldErrors({});
    setFormError(null);
    setEditorOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (form.projectRequired == null) {
      setFieldErrors({ projectRequired: tRequirement("requirementUnknown") });
      return;
    }
    const nextErrors: Record<string, string> = {};

    const trimmedCate = form.purpCate.trim();
    let parsedCate: number | null = null;
    if (trimmedCate !== "") {
      if (!/^\d+$/.test(trimmedCate)) {
        nextErrors.purpCate = t("errors.categoryRange");
      } else {
        parsedCate = Number(trimmedCate);
      }
    }

    const candidate = {
      purposeId: form.purposeId,
      purposeName: form.purposeName,
      purpCate: parsedCate,
      projectRequired: form.projectRequired,
      verificationRequired: form.verificationRequired,
      isActive: form.isActive,
    };

    const parsed = loanPurposeSaveInputSchema.safeParse(candidate);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (key === "purposeName") {
          nextErrors.purposeName =
            form.purposeName.trim().length > 150
              ? t("errors.nameTooLong")
              : t("errors.nameRequired");
        } else if (key === "purpCate") {
          nextErrors.purpCate = t("errors.categoryRange");
        }
      }
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      await saveLoanPurpose(parsed.data!);
      setSuccessMsg(
        form.purposeId ? t("updateSuccess") : t("createSuccess"),
      );
      setEditorOpen(false);
      setForm(EMPTY_FORM);
      setReloadKey((k) => k + 1);
    } catch (err: unknown) {
      setFormError(
        isLoanPurposesClientError(err) ? err.message : tErrors("generic"),
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmToggle = async () => {
    if (!confirmTarget) return;
    const nextActive = !confirmTarget.isActive;
    setBusyId(confirmTarget.id);
    setActionErr(null);
    setSuccessMsg(null);
    try {
      await toggleLoanPurposeStatus(confirmTarget, nextActive);
      setSuccessMsg(
        nextActive ? t("activateSuccess") : t("deactivateSuccess"),
      );
      setConfirmTarget(null);
      setReloadKey((k) => k + 1);
    } catch (err: unknown) {
      setActionErr(
        isLoanPurposesClientError(err) ? err.message : tErrors("generic"),
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={() => {
          if (saving || busyId != null) return;
          onClose();
        }}
        title={t("title")}
        subtitle={t("subtitle")}
        size="xl"
        footer={
          <div className="flex items-center justify-end">
            <Button
              type="button"
              variant="secondary"
              disabled={saving || busyId != null}
              onClick={onClose}
            >
              {tCommon("close")}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <PageToast message={successMsg} />
          <PageToast message={actionErr} tone="error" />

          {/* Toolbar: Search, Status Filter, Refresh & Add Button */}
          <div className="flex flex-wrap items-end justify-between gap-2.5">
            <div className="flex flex-1 flex-wrap items-end gap-2.5">
              <div className="min-w-[12rem] flex-1 sm:max-w-[16rem]">
                <label className="mb-1 block text-xs font-medium text-muted">
                  {t("filters.search")}
                </label>
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted"
                    aria-hidden="true"
                  />
                  <Input
                    type="text"
                    value={search}
                    placeholder={t("filters.searchPlaceholder")}
                    className="ps-8"
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setPage(1);
                    }}
                  />
                </div>
              </div>

              <div className="min-w-[9rem]">
                <SelectField
                  label={t("filters.status")}
                  value={statusFilter}
                  options={[
                    { value: "", label: t("filters.all") },
                    { value: "1", label: t("statusActive") },
                    { value: "0", label: t("statusInactive") },
                  ]}
                  onChange={(v) => {
                    setStatusFilter(v as "" | "1" | "0");
                    setPage(1);
                  }}
                />
              </div>

              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={RotateCw}
                disabled={loading}
                onClick={() => setReloadKey((k) => k + 1)}
              >
                {t("refresh")}
              </Button>
            </div>

            {!editorOpen ? (
              <Button type="button" size="sm" icon={Plus} onClick={openCreate}>
                {t("add")}
              </Button>
            ) : null}
          </div>

          {/* Inline Add / Edit Form Panel */}
          {editorOpen ? (
            <form
              onSubmit={handleSave}
              className="space-y-3 rounded-xl border border-teal-200 bg-teal-50/35 p-3.5 dark:border-teal-900 dark:bg-teal-950/20"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Tags className="h-4 w-4 text-teal-600" aria-hidden="true" />
                  <h4 className="text-xs font-semibold text-foreground">
                    {form.purposeId ? t("editTitle") : t("createTitle")}
                  </h4>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  icon={X}
                  disabled={saving}
                  onClick={() => {
                    setEditorOpen(false);
                    setFormError(null);
                  }}
                >
                  {t("cancel")}
                </Button>
              </div>

              {formError ? <Alert tone="error">{formError}</Alert> : null}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                <div className="sm:col-span-8">
                  <TextField
                    label={t("fields.purposeName")}
                    required
                    value={form.purposeName}
                    maxLength={150}
                    placeholder={t("placeholders.purposeName")}
                    error={fieldErrors.purposeName}
                    onChange={(v) =>
                      setForm((prev) => ({ ...prev, purposeName: v }))
                    }
                  />
                </div>
                <div className="sm:col-span-4">
                  <SelectField
                    label={t("fields.purpCate")}
                    value={form.purpCate}
                    disabled={open && !categoryState.loaded}
                    clearable
                    searchable
                    placeholder={
                      open && !categoryState.loaded
                        ? t("loadingCategories")
                        : t("placeholders.purpCate")
                    }
                    options={categorySelectOptions}
                    error={fieldErrors.purpCate}
                    onChange={(v) =>
                      setForm((prev) => ({ ...prev, purpCate: v }))
                    }
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <SelectField label={t("fields.projectRequired")} value={form.projectRequired == null ? "" : form.projectRequired ? "1" : "0"} placeholder={tRequirement("requirementUnknown")} error={fieldErrors.projectRequired} disabled={saving} searchable={false} clearable={false} options={[{value:"1",label:tSections("required")},{value:"0",label:tSections("optional")}]} onChange={(value) => { setForm((prev) => ({ ...prev, projectRequired: value === "1" })); setFieldErrors((current) => ({ ...current, projectRequired: "" })); }} />
                <CheckboxField
                  label={t("fields.verificationRequired")}
                  checked={form.verificationRequired}
                  disabled={saving}
                  onChange={(verificationRequired) =>
                    setForm((prev) => ({ ...prev, verificationRequired }))
                  }
                />
                <CheckboxField
                  label={t("fields.isActive")}
                  checked={form.isActive}
                  disabled={saving}
                  onChange={(isActive) =>
                    setForm((prev) => ({ ...prev, isActive }))
                  }
                />
              </div>

              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={saving}
                  onClick={() => {
                    setEditorOpen(false);
                    setFormError(null);
                  }}
                >
                  {t("cancel")}
                </Button>
                <Button type="submit" size="sm" icon={Save} loading={saving}>
                  {saving ? t("saving") : t("save")}
                </Button>
              </div>
            </form>
          ) : null}

          {loadError ? <Alert tone="error">{loadError}</Alert> : null}

          {/* Catalogue Table */}
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-start text-xs">
              <thead className="bg-surface-muted text-muted">
                <tr>
                  <th className="p-2.5 text-start">{t("cols.id")}</th>
                  <th className="p-2.5 text-start">{t("fields.purposeName")}</th>
                  <th className="p-2.5 text-start">{t("fields.purpCate")}</th>
                  <th className="p-2.5 text-center">{t("fields.projectRequired")}</th>
                  <th className="p-2.5 text-center">{t("fields.verificationRequired")}</th>
                  <th className="p-2.5 text-center">{t("fields.status")}</th>
                  <th className="p-2.5 text-end">{t("cols.actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-muted">
                      {t("loading")}
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-muted">
                      {t("empty")}
                    </td>
                  </tr>
                ) : (
                  items.map((row) => (
                    <tr key={row.id} className="hover:bg-surface-muted/40">
                      <td className="p-2.5 font-mono text-muted">#{row.id}</td>
                      <td className="p-2.5 font-medium text-foreground">
                        {row.purposeName}
                      </td>
                      <td className="p-2.5 text-muted">
                        {row.purpCate != null
                          ? (categoryLabelMap.get(row.purpCate) ?? String(row.purpCate))
                          : "—"}
                      </td>
                      <td className="p-2.5 text-center">
                        <Badge tone={row.projectRequired ? "info" : "neutral"}>
                          {row.projectRequired == null ? tRequirement("requirementUnknown") : row.projectRequired ? t("yes") : t("no")}
                        </Badge>
                      </td>
                      <td className="p-2.5 text-center">
                        <Badge tone={row.verificationRequired ? "info" : "neutral"}>
                          {row.verificationRequired ? t("yes") : t("no")}
                        </Badge>
                      </td>
                      <td className="p-2.5 text-center">
                        <Badge tone={row.isActive ? "success" : "danger"}>
                          {row.isActive ? t("statusActive") : t("statusInactive")}
                        </Badge>
                      </td>
                      <td className="p-2.5 text-end">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            icon={Pencil}
                            tooltip={t("edit")}
                            disabled={busyId === row.id || saving}
                            onClick={() => openEdit(row)}
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="secondary"
                            icon={row.isActive ? Ban : CircleCheck}
                            tooltip={
                              row.isActive ? t("deactivate") : t("activate")
                            }
                            loading={busyId === row.id}
                            disabled={busyId != null || saving || row.projectRequired == null}
                            onClick={() => setConfirmTarget(row)}
                          />
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>{t("totalCount", { total: meta.total })}</span>
            <div className="flex items-center gap-2">
              <span>
                {t("pageIndicator", {
                  page: meta.page,
                  lastPage: meta.lastPage,
                })}
              </span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={ChevronLeft}
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                {t("prev")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={ChevronRight}
                disabled={!meta.hasMore || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                {t("next")}
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmTarget != null}
        actionType={confirmTarget?.isActive ? "deactivate" : "activate"}
        variant={confirmTarget?.isActive ? "warning" : "success"}
        itemName={confirmTarget?.purposeName}
        itemType={t("itemType")}
        onClose={() => setConfirmTarget(null)}
        onConfirm={handleConfirmToggle}
      />
    </>
  );
}
