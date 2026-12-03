"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { CheckCircle2, PowerOff, Search, X } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { Switch } from "@/components/ui/Switch";
import { SelectField, TextField } from "@/components/ui/Form";
import { showToast } from "@/components/ui/toast";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { SettingsActionBar } from "@/features/master/components/SettingsActionBar";
import {
  bulkChangeGeneralSettingStatus,
  clearGeneralSettingsCache,
  fetchGeneralSettings,
  isGeneralSettingsClientError,
} from "@/features/master/general-settings/services/general-settings-client";
import type { GeneralSetting } from "@/features/master/general-settings/types/general-settings.types";

/** `GrpNo` values with a translated heading; anything else falls back to "Group {number}". */
const KNOWN_GROUPS = new Set([1, 2, 3, 4, 5, 6]);

type StatusFilter = "all" | "active" | "inactive";

function padTwo(value: number): string {
  return String(value).padStart(2, "0");
}

function SelectBox({
  checked,
  indeterminate = false,
  disabled = false,
  label,
  onChange,
}: {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <input
      autoComplete="off"
      type="checkbox"
      ref={(node) => {
        if (node) node.indeterminate = indeterminate && !checked;
      }}
      checked={checked}
      disabled={disabled}
      aria-label={label}
      onChange={(event) => onChange(event.target.checked)}
      className="h-4 w-4 shrink-0 cursor-pointer rounded border-border text-brand focus:ring-brand/30 disabled:cursor-not-allowed disabled:opacity-50"
    />
  );
}

type GeneralSettingsViewProps = {
  canEdit: boolean;
  discardToken?: number;
  onDirtyChange?: (dirty: boolean) => void;
};

export function GeneralSettingsView({
  canEdit,
  discardToken = 0,
  onDirtyChange,
}: GeneralSettingsViewProps) {
  const t = useTranslations("master.generalSettings");
  const tOrg = useTranslations("master.orgSettings");

  const [items, setItems] = useState<GeneralSetting[]>([]);
  const [drafts, setDrafts] = useState<Record<number, boolean>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  useEffect(() => {
    let active = true;
    if (reloadKey > 0) clearGeneralSettingsCache();
    setLoading(true);
    setError(null);
    fetchGeneralSettings()
      .then((rows) => {
        if (!active) return;
        setItems(rows);
        setDrafts(
          Object.fromEntries(rows.map((row) => [row.id, row.isActive])),
        );
        setSelected(new Set());
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          isGeneralSettingsClientError(err) ? err.message : t("loadError"),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadKey, t]);

  useEffect(() => {
    if (discardToken === 0) return;
    setDrafts(Object.fromEntries(items.map((row) => [row.id, row.isActive])));
    setSelected(new Set());
  }, [discardToken, items]);

  const activeCount = useMemo(
    () => items.filter((item) => drafts[item.id] ?? item.isActive).length,
    [drafts, items],
  );
  const inactiveCount = Math.max(0, items.length - activeCount);

  const dirtyItems = useMemo(
    () =>
      items.filter(
        (item) =>
          drafts[item.id] !== undefined && drafts[item.id] !== item.isActive,
      ),
    [drafts, items],
  );

  useEffect(() => {
    onDirtyChange?.(dirtyItems.length > 0);
  }, [dirtyItems.length, onDirtyChange]);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return items.filter((item) => {
      const enabled = drafts[item.id] ?? item.isActive;
      if (statusFilter === "active" && !enabled) return false;
      if (statusFilter === "inactive" && enabled) return false;
      if (!term) return true;
      return (
        item.purpose.toLowerCase().includes(term) ||
        item.code.toLowerCase().includes(term)
      );
    });
  }, [drafts, items, search, statusFilter]);

  const groups = useMemo(() => {
    const byGroup = new Map<number, GeneralSetting[]>();
    for (const item of visible) {
      const list = byGroup.get(item.groupNo) ?? [];
      list.push(item);
      byGroup.set(item.groupNo, list);
    }
    return [...byGroup.entries()].sort(([a], [b]) => a - b);
  }, [visible]);

  const selectedItems = useMemo(
    () => visible.filter((item) => selected.has(item.id)),
    [visible, selected],
  );
  const allVisibleSelected =
    visible.length > 0 && selectedItems.length === visible.length;

  const updateSearch = (value: string) => {
    setSearch(value);
    setSelected(new Set());
  };

  const updateStatusFilter = (value: StatusFilter) => {
    setStatusFilter(value);
    setSelected(new Set());
  };

  const setSelection = (ids: number[], on: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  };

  const applyDraftStatus = (ids: number[], isActive: boolean) => {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const id of ids) {
        next[id] = isActive;
      }
      return next;
    });
    setSelected(new Set());
  };

  const handleDiscard = () => {
    setDrafts(Object.fromEntries(items.map((row) => [row.id, row.isActive])));
    setSelected(new Set());
  };

  const handleSaveChanges = async () => {
    if (!canEdit || dirtyItems.length === 0 || saving) return;

    const toActivate = dirtyItems
      .filter((item) => drafts[item.id] === true)
      .map((item) => item.id);
    const toDeactivate = dirtyItems
      .filter((item) => drafts[item.id] === false)
      .map((item) => item.id);

    setSaving(true);
    let updatedTotal = 0;
    try {
      if (toActivate.length > 0) {
        const res = await bulkChangeGeneralSettingStatus({
          ids: toActivate,
          isActive: true,
        });
        const savedMap = new Map(res.items.map((item) => [item.id, item]));
        setItems((prev) =>
          prev.map(
            (item) =>
              savedMap.get(item.id) ??
              (toActivate.includes(item.id) ? { ...item, isActive: true } : item),
          ),
        );
        updatedTotal += toActivate.length;
      }
      if (toDeactivate.length > 0) {
        const res = await bulkChangeGeneralSettingStatus({
          ids: toDeactivate,
          isActive: false,
        });
        const savedMap = new Map(res.items.map((item) => [item.id, item]));
        setItems((prev) =>
          prev.map(
            (item) =>
              savedMap.get(item.id) ??
              (toDeactivate.includes(item.id)
                ? { ...item, isActive: false }
                : item),
          ),
        );
        updatedTotal += toDeactivate.length;
      }
      setSelected(new Set());
      showToast(t("saveAllSuccess", { count: updatedTotal }));
    } catch (err: unknown) {
      showToast(
        isGeneralSettingsClientError(err) ? err.message : t("updateError"),
        "error",
      );
    } finally {
      setSaving(false);
    }
  };

  const statusOptions = [
    { value: "all", label: t("filters.all") },
    { value: "active", label: t("filters.active") },
    { value: "inactive", label: t("filters.inactive") },
  ];

  const showContent =
    !loading && !error && items.length > 0 && groups.length > 0;

  return (
    <Card
      className="rounded-xl"
      title={t("title")}
      description={t("description")}
      trailing={
        !loading && !error && items.length > 0 ? (
          <Badge tone="info">
            {t("summary", { active: activeCount, total: items.length })}
          </Badge>
        ) : null
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        {!canEdit ? <Alert tone="info">{t("readOnly")}</Alert> : null}

        {!loading && !error && items.length > 0 ? (
          <div className="grid grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => updateStatusFilter("all")}
              className={`rounded-xl border px-4 py-2.5 text-start transition ${
                statusFilter === "all"
                  ? "border-brand/50 bg-brand-soft/30"
                  : "border-border bg-slate-50/70 hover:border-border-strong"
              }`}
            >
              <p className="text-xs font-medium text-muted">
                {t("filters.all")}
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-900">
                {padTwo(items.length)}
              </p>
            </button>
            <button
              type="button"
              onClick={() => updateStatusFilter("active")}
              className={`rounded-xl border px-4 py-2.5 text-start transition ${
                statusFilter === "active"
                  ? "border-brand/50 bg-brand-soft/30"
                  : "border-border bg-slate-50/70 hover:border-border-strong"
              }`}
            >
              <p className="text-xs font-medium text-muted">
                {t("filters.active")}
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-brand-ink">
                {padTwo(activeCount)}
              </p>
            </button>
            <button
              type="button"
              onClick={() => updateStatusFilter("inactive")}
              className={`rounded-xl border px-4 py-2.5 text-start transition ${
                statusFilter === "inactive"
                  ? "border-brand/50 bg-brand-soft/30"
                  : "border-border bg-slate-50/70 hover:border-border-strong"
              }`}
            >
              <p className="text-xs font-medium text-muted">
                {t("filters.inactive")}
              </p>
              <p className="mt-0.5 text-lg font-bold tabular-nums text-slate-700">
                {padTwo(inactiveCount)}
              </p>
            </button>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_13rem]">
          <TextField
            label={t("filters.search")}
            value={search}
            onChange={updateSearch}
            placeholder={t("filters.searchPlaceholder")}
            type="search"
            trailing={<Search className="h-4 w-4 text-muted" aria-hidden="true" />}
          />
          <SelectField
            label={t("filters.status")}
            value={statusFilter}
            searchable={false}
            clearable={false}
            options={statusOptions}
            onChange={(value) =>
              updateStatusFilter((value || "all") as StatusFilter)
            }
          />
        </div>

        {canEdit && showContent ? (
          <div
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-[#F8FAFC] px-4 py-2"
            role="toolbar"
            aria-label={t("bulk.toolbar")}
          >
            <label className="flex cursor-pointer items-center gap-3 text-xs font-medium text-slate-700 sm:text-sm">
              <SelectBox
                checked={allVisibleSelected}
                indeterminate={selectedItems.length > 0}
                disabled={saving}
                label={t("bulk.selectAll")}
                onChange={(on) =>
                  setSelection(
                    visible.map((item) => item.id),
                    on,
                  )
                }
              />
              <span aria-live="polite">
                {selectedItems.length > 0
                  ? t("bulk.selected", { count: selectedItems.length })
                  : t("bulk.selectAll")}
              </span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="success"
                icon={CheckCircle2}
                disabled={selectedItems.length === 0 || saving}
                onClick={() =>
                  applyDraftStatus(
                    selectedItems.map((item) => item.id),
                    true,
                  )
                }
              >
                {t("bulk.activate")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="warning"
                icon={PowerOff}
                disabled={selectedItems.length === 0 || saving}
                onClick={() =>
                  applyDraftStatus(
                    selectedItems.map((item) => item.id),
                    false,
                  )
                }
              >
                {t("bulk.deactivate")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                icon={X}
                disabled={selectedItems.length === 0 || saving}
                onClick={() => setSelected(new Set())}
              >
                {t("bulk.clear")}
              </Button>
            </div>
          </div>
        ) : null}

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
        ) : groups.length === 0 ? (
          <EmptyState title={t("noMatchTitle")} message={t("noMatchMessage")} />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[600px] border-collapse text-left text-[13px] sm:text-sm">
              <thead>
                <tr className="border-b border-border bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wide text-slate-600">
                  {canEdit ? (
                    <th scope="col" className="w-10 px-4 py-2.5">
                      <span className="sr-only">{t("bulk.selectAll")}</span>
                    </th>
                  ) : null}
                  <th scope="col" className="px-4 py-2.5">
                    {t("columns.setting")}
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    {t("columns.code")}
                  </th>
                  <th scope="col" className="px-4 py-2.5 text-end">
                    {t("columns.enabled")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-surface">
                {groups.map(([groupNo, settings]) => {
                  const groupTitle = KNOWN_GROUPS.has(groupNo)
                    ? t(`groups.${groupNo}`)
                    : t("groupFallback", { number: groupNo });
                  const groupSelected = settings.filter((s) =>
                    selected.has(s.id),
                  ).length;
                  const groupActive = settings.filter(
                    (s) => drafts[s.id] ?? s.isActive,
                  ).length;

                  return (
                    <Fragment key={groupNo}>
                      <tr className="bg-slate-100/70">
                        <td
                          colSpan={canEdit ? 4 : 3}
                          className="px-4 py-2"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3">
                              {canEdit ? (
                                <SelectBox
                                  checked={groupSelected === settings.length}
                                  indeterminate={groupSelected > 0}
                                  disabled={saving}
                                  label={t("bulk.selectGroup", {
                                    group: groupTitle,
                                  })}
                                  onChange={(on) =>
                                    setSelection(
                                      settings.map((s) => s.id),
                                      on,
                                    )
                                  }
                                />
                              ) : null}
                              <span
                                id={`general-settings-group-${groupNo}`}
                                className="text-xs font-semibold uppercase tracking-wide text-slate-700"
                              >
                                {groupTitle}
                              </span>
                            </div>
                            <span className="text-xs text-muted">
                              {t("groupSummary", {
                                active: groupActive,
                                total: settings.length,
                              })}
                            </span>
                          </div>
                        </td>
                      </tr>

                      {settings.map((setting) => {
                        const enabled = drafts[setting.id] ?? setting.isActive;
                        const isDirty = enabled !== setting.isActive;
                        const isSelected = selected.has(setting.id);

                        return (
                          <tr
                            key={setting.id}
                            className={`h-[56px] transition-colors ${
                              isDirty
                                ? "bg-brand-soft/20"
                                : isSelected
                                  ? "bg-brand/5"
                                  : "hover:bg-slate-50/70"
                            }`}
                          >
                            {canEdit ? (
                              <td className="px-4 py-2 align-middle">
                                <SelectBox
                                  checked={isSelected}
                                  disabled={saving}
                                  label={t("bulk.selectRow", {
                                    purpose: setting.purpose,
                                  })}
                                  onChange={(on) =>
                                    setSelection([setting.id], on)
                                  }
                                />
                              </td>
                            ) : null}

                            <td className="px-4 py-2 align-middle">
                              <p className="font-medium text-slate-900">
                                {setting.purpose}
                              </p>
                              {setting.code === "FinApprv" ? (
                                <p className="mt-0.5 max-w-2xl text-xs leading-4 text-amber-800">
                                  {t("financeApprovalImpact")}
                                </p>
                              ) : null}
                            </td>

                            <td className="px-4 py-2 align-middle font-mono text-xs text-muted whitespace-nowrap">
                              {setting.code}
                            </td>

                            <td className="px-4 py-2 text-end align-middle">
                              <div className="inline-flex items-center justify-end">
                                <Switch
                                  checked={enabled}
                                  disabled={!canEdit || saving}
                                  label={t("toggleLabel", {
                                    purpose: setting.purpose,
                                  })}
                                  onChange={(next) =>
                                    setDrafts((prev) => ({
                                      ...prev,
                                      [setting.id]: next,
                                    }))
                                  }
                                />
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {canEdit && !loading && !error && items.length > 0 ? (
          <SettingsActionBar
            dirtyCount={dirtyItems.length}
            saving={saving}
            onDiscard={handleDiscard}
            onSave={() => void handleSaveChanges()}
            saveLabel={tOrg("actions.saveChanges")}
            savingLabel={tOrg("actions.saving")}
            discardLabel={tOrg("actions.discard")}
            noChangesLabel={tOrg("actions.noChanges")}
            unsavedLabel={tOrg("actions.unsavedCount", {
              count: dirtyItems.length,
            })}
          />
        ) : null}
      </div>
    </Card>
  );
}
