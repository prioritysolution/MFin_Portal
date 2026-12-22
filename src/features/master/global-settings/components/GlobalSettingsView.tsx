"use client";

import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Skeleton } from "@/components/ui/Skeleton";
import { TextField } from "@/components/ui/Form";
import { showToast } from "@/components/ui/toast";
import { EmptyState } from "@/components/shared/EmptyState";
import { ErrorState } from "@/components/shared/ErrorState";
import { SettingsActionBar } from "@/features/master/components/SettingsActionBar";
import {
  fetchGlobalSettingLanguages,
  fetchGlobalSettings,
  isGlobalSettingsClientError,
  updateGlobalSetting,
} from "@/features/master/global-settings/services/global-settings-client";
import {
  validateGlobalSettingValue,
  isEditableGlobalSetting,
  type GlobalSettingValidationReason,
} from "@/features/master/global-settings/schemas/global-settings.schema";
import {
  GLOBAL_SETTING_GROUP_LIMIT_MAX,
  GLOBAL_SETTING_MAX_INT32,
  type GlobalSetting,
  type GlobalSettingLanguage,
} from "@/features/master/global-settings/types/global-settings.types";

type GlobalSettingsViewProps = {
  canEdit: boolean;
  discardToken?: number;
  onDirtyChange?: (dirty: boolean) => void;
};

function parseWholeNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

/** Order paired min/max updates so intermediate states do not violate min <= max on the server. */
function orderGlobalUpdates(
  updates: Array<{ setting: GlobalSetting; value: number }>,
): Array<{ setting: GlobalSetting; value: number }> {
  const byId = new Map(updates.map((entry) => [entry.setting.id, entry]));
  const ordered: Array<{ setting: GlobalSetting; value: number }> = [];
  const emitted = new Set<number>();

  function emitPair(minId: number, maxId: number) {
    const minEntry = byId.get(minId);
    const maxEntry = byId.get(maxId);
    if (minEntry && maxEntry) {
      if (minEntry.value > maxEntry.setting.value) {
        ordered.push(maxEntry, minEntry);
      } else {
        ordered.push(minEntry, maxEntry);
      }
      emitted.add(minId);
      emitted.add(maxId);
    }
  }

  emitPair(3, 4);
  emitPair(6, 7);
  for (const entry of updates) {
    if (!emitted.has(entry.setting.id)) {
      ordered.push(entry);
    }
  }
  return ordered;
}

export function GlobalSettingsView({
  canEdit,
  discardToken = 0,
  onDirtyChange,
}: GlobalSettingsViewProps) {
  const t = useTranslations("master.globalSettings");
  const tOrg = useTranslations("master.orgSettings");
  const tEntry = useTranslations("savingsEntryConfig");
  const tDisbursement = useTranslations("disbursementDefaults");

  const [items, setItems] = useState<GlobalSetting[]>([]);
  const [languages, setLanguages] = useState<GlobalSettingLanguage[]>([]);
  const [languageError, setLanguageError] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    setLanguageError(null);

    Promise.allSettled([
      fetchGlobalSettings(controller.signal),
      fetchGlobalSettingLanguages(controller.signal),
    ])
      .then(([settingsResult, languagesResult]) => {
        if (controller.signal.aborted) return;
        if (settingsResult.status === "rejected") {
          const err = settingsResult.reason;
          setError(
            isGlobalSettingsClientError(err) ? err.message : t("loadError"),
          );
          return;
        }
        const rows = settingsResult.value;
        setItems(rows);
        setDrafts(
          Object.fromEntries(rows.map((row) => [row.id, String(row.value)])),
        );
        if (languagesResult.status === "fulfilled") {
          setLanguages(languagesResult.value);
        } else {
          setLanguages([]);
          const err = languagesResult.reason;
          setLanguageError(
            isGlobalSettingsClientError(err)
              ? err.message
              : t.has("languageLoadError")
                ? t("languageLoadError")
                : "Unable to load language choices.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [reloadKey, t]);

  useEffect(() => {
    if (discardToken === 0) return;
    setDrafts(
      Object.fromEntries(items.map((row) => [row.id, String(row.value)])),
    );
  }, [discardToken, items]);

  const allowedLanguageValues = useMemo(
    () => new Set(languages.map((lang) => lang.value)),
    [languages],
  );

  const languageOptions = useMemo(
    () =>
      languages.filter((lang) => [1, 2, 3, 4].includes(lang.value)).map((lang) => ({
        value: String(lang.value),
        label: `${lang.name} (${lang.code})`,
      })),
    [languages],
  );

  const effectivePeers = useMemo(
    () =>
      items.map((item) => {
        const parsed = parseWholeNumber(drafts[item.id] ?? "");
        return {
          id: item.id,
          value: parsed ?? item.value,
        };
      }),
    [drafts, items],
  );

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return items;
    return items.filter(
      (item) =>
        item.purpose.toLowerCase().includes(term) ||
        String(item.id).includes(term),
    );
  }, [items, search]);

  const dirtyRows = useMemo(
    () =>
      items
        .filter((setting) => isEditableGlobalSetting(setting.id) && (setting.id !== 22 || (drafts[21] ?? String(items.find((row) => row.id === 21)?.value ?? 0)) === "3"))
        .map((setting) => {
          const rawDraft = drafts[setting.id] ?? String(setting.value);
          if (rawDraft.trim() === String(setting.value)) return null;
          const parsed = parseWholeNumber(rawDraft);
          const reason =
            parsed == null
              ? "invalidInt"
              : validateGlobalSettingValue(
                  setting.id,
                  parsed,
                  effectivePeers,
                  allowedLanguageValues,
                );
          return { setting, value: parsed, valid: reason == null };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null),
    [allowedLanguageValues, drafts, effectivePeers, items],
  );

  const hasInvalidDraft = useMemo(
    () => dirtyRows.some((entry) => !entry.valid),
    [dirtyRows],
  );

  useEffect(() => {
    onDirtyChange?.(dirtyRows.length > 0);
  }, [dirtyRows.length, onDirtyChange]);

  function validationMessage(
    reason: GlobalSettingValidationReason | null,
  ): string | undefined {
    if (!reason) return undefined;
    if (reason === "settlementRate") return t("settlementRateError");
    if (reason === "settlementMethod") return t("settlementMethodError");
    if (reason === "closureInterest") return t("closureInterestError");
    if (reason === "groupAdmissionFee") return t("groupAdmissionFeeError");
    if (reason === "entryMode") return tEntry("invalid");
    if (reason === "disbursementDefault") return tDisbursement("invalid");
    if (reason === "invalidLanguage") {
      return t.has("errors.invalidLanguage")
        ? t("errors.invalidLanguage")
        : "Select a supported language.";
    }
    if (reason === "groupMax127") {
      return t("errors.groupMax127", { max: GLOBAL_SETTING_GROUP_LIMIT_MAX });
    }
    if (reason === "groupMinExceedsMax") return t("errors.groupMinExceedsMax");
    if (reason === "shareFacePositive") return t("errors.shareFacePositive");
    if (reason === "shareMaxBelowMin") return t("errors.shareMaxBelowMin");
    return t("errors.invalidInt", { max: GLOBAL_SETTING_MAX_INT32 });
  }

  function ruleHint(id: number): string | null {
    if (id === 1) {
      return t.has("hints.defaultLanguage")
        ? t("hints.defaultLanguage")
        : "Used as the default language for MenuTree when no language is specified.";
    }
    if (id === 3 || id === 4) {
      return t("hints.groupLimit", { max: GLOBAL_SETTING_GROUP_LIMIT_MAX });
    }
    if (id === 5) return t("hints.shareFaceValue");
    if (id === 6 || id === 7) return t("hints.shareHoldingLimit");
    if (id === 8 || id === 9) return t("hints.securityPolicyNote");
    if (id === 10) return t("loanKycHint");
    if (id === 13 || id === 14) return t("settlementPolicyHint");
    if (id === 15) return t("settlementPenaltyHint");
    if (id === 16) return t("closureInterestHint");
    if (id === 19) return t("verificationOffsetHint");
    if (id === 24) return t("groupAdmissionFeeHint");
    if (id === 23) return tEntry("individualFeeHint");
    return null;
  }

  function handleDiscard() {
    setDrafts(
      Object.fromEntries(items.map((row) => [row.id, String(row.value)])),
    );
  }

  async function handleSaveAll() {
    if (!canEdit || dirtyRows.length === 0 || hasInvalidDraft || saving) {
      return;
    }
    const queue = orderGlobalUpdates(
      dirtyRows
        .filter(
          (entry): entry is { setting: GlobalSetting; value: number; valid: true } =>
            entry.valid && entry.value != null,
        )
        .map(({ setting, value }) => ({ setting, value })),
    );
    if (queue.length === 0) return;

    setSaving(true);
    let savedCount = 0;
    try {
      const combinedDefault = queue.find((entry) => entry.setting.id === 22);
      const combinedMode = queue.find((entry) => entry.setting.id === 21 && entry.value === 3);
      for (const { setting, value } of queue) {
        if (setting.id === 22 && combinedMode && combinedDefault) continue;
        const combined = setting.id === 21 && combinedMode && combinedDefault ? combinedDefault.value : undefined;
        const updated = await updateGlobalSetting({ id: setting.id, value, ...(combined !== undefined ? { default_entry_tab: combined } : {}) });
        savedCount += 1;
        if (combined !== undefined) {
          savedCount += 1;
          setItems((prev) => prev.map((row) => row.id === 22 ? { ...row, value: combined } : row));
          setDrafts((prev) => ({ ...prev, 22: String(combined) }));
        }
        setItems((prev) =>
          prev.map((row) => (row.id === updated.id ? updated : row)),
        );
        setDrafts((prev) => ({
          ...prev,
          [updated.id]: String(updated.value),
        }));
      }
      try {
        const refreshed = await fetchGlobalSettings();
        setItems(refreshed);
        setDrafts(Object.fromEntries(refreshed.map((row) => [row.id, String(row.value)])));
        showToast(t("saveAllSuccess", { count: savedCount }));
      } catch {
        showToast(t("refreshAfterSaveError"), "error");
      }
    } catch (err: unknown) {
      showToast(
        savedCount > 0
          ? `${t("partialSaved", { count: savedCount })} ${isGlobalSettingsClientError(err) ? err.message : t("saveError")}`
          : isGlobalSettingsClientError(err) ? err.message : t("saveError"),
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
          <Badge tone="info">{t("summary", { count: items.length })}</Badge>
        ) : null
      }
    >
      <div className="flex min-w-0 flex-col gap-4">
        {!canEdit ? <Alert tone="info">{t("readOnly")}</Alert> : null}
        {languageError ? <Alert tone="warning">{languageError}</Alert> : null}

        <TextField
          label={t("filters.search")}
          value={search}
          onChange={setSearch}
          placeholder={t("filters.searchPlaceholder")}
          type="search"
          trailing={<Search className="h-4 w-4 text-muted" aria-hidden="true" />}
        />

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
            <table className="w-full min-w-[600px] border-collapse text-left text-[13px] sm:text-sm">
              <thead>
                <tr className="border-b border-border bg-[#F8FAFC] text-xs font-semibold uppercase tracking-wide text-slate-600">
                  <th scope="col" className="w-16 px-4 py-2.5">
                    {t("columns.id")}
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    {t("columns.setting")}
                  </th>
                  <th scope="col" className="px-4 py-2.5">
                    {t("columns.value")}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-surface">
                {visible.map((setting) => {
                  const rawDraft = drafts[setting.id] ?? String(setting.value);
                  const entryMode = drafts[21] ?? String(items.find((row) => row.id === 21)?.value ?? 0);
                  const fixedDefault = setting.id === 22 && (entryMode === "1" || entryMode === "2");
                  const parsed = parseWholeNumber(rawDraft);
                  const isDirty = !fixedDefault && rawDraft.trim() !== String(setting.value);
                  const reason =
                    parsed == null
                      ? "invalidInt"
                      : validateGlobalSettingValue(
                          setting.id,
                          parsed,
                          effectivePeers,
                          allowedLanguageValues,
                        );
                  const rowError = isEditableGlobalSetting(setting.id) && isDirty ? validationMessage(reason) : undefined;
                  const hint = ruleHint(setting.id);
                  const useLanguageDropdown = setting.id === 1;
                  const editable = canEdit && isEditableGlobalSetting(setting.id);

                  return (
                    <tr
                      key={setting.id}
                      className={`min-h-[58px] transition-colors ${
                        isDirty ? "bg-brand-soft/20" : "hover:bg-slate-50/70"
                      }`}
                    >
                      <td className="px-4 py-2 align-middle font-mono text-xs text-muted">
                        #{setting.id}
                      </td>
                      <td className="px-4 py-2 align-middle">
                        <p className="font-medium text-slate-900">
                          {setting.purpose}
                        </p>
                        {hint ? (
                          <p className="mt-0.5 max-w-2xl text-xs leading-4 text-muted">
                            {hint}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-2 align-middle">
                        <div className="w-[240px] max-w-full sm:w-[260px]">
                          {setting.id === 17 || setting.id === 18 ? (
                            <Select aria-label={setting.purpose} size="sm" value={rawDraft} searchable={false} clearable={false} disabled={!editable || saving} aria-invalid={rowError ? true : undefined} options={setting.id === 17 ? [{ value: "1", label: tDisbursement("savings") }, { value: "2", label: tDisbursement("cash") }, { value: "3", label: tDisbursement("bank") }] : [{ value: "1", label: tDisbursement("group") }, { value: "2", label: tDisbursement("member") }]} onChange={(value) => setDrafts((prev) => ({ ...prev, [setting.id]: value }))} />
                          ) : setting.id === 21 || setting.id === 22 ? (
                            <Select aria-label={setting.purpose} size="sm" value={fixedDefault ? entryMode : rawDraft} searchable={false} clearable={false} disabled={!editable || saving || fixedDefault} options={[{ value: "1", label: tEntry("individual") }, { value: "2", label: tEntry("group") }, ...(setting.id === 21 ? [{ value: "3", label: tEntry("both") }] : [])]} onChange={(value) => setDrafts((prev) => ({ ...prev, [setting.id]: value }))} />
                          ) : setting.id === 16 ? (
                            <Select aria-label={setting.purpose} size="sm" value={rawDraft} searchable={false} clearable={false} disabled={!editable || saving} aria-invalid={rowError ? true : undefined} options={[{ value: "0", label: t("closureInterestDisabled") }, { value: "1", label: t("closureInterestEnabled") }]} onChange={(value) => setDrafts((prev) => ({ ...prev, [setting.id]: value }))} />
                          ) : setting.id === 14 ? (
                            <Select aria-label={setting.purpose} size="sm" value={rawDraft} searchable={false} clearable={false} disabled={!editable || saving} aria-invalid={rowError ? true : undefined} options={[{ value: "1", label: t("settlementMethodSavings") }, { value: "2", label: t("settlementMethodMinimum") }, { value: "3", label: t("settlementMethodTenure") }]} onChange={(value) => setDrafts((prev) => ({ ...prev, [setting.id]: value }))} />
                          ) : useLanguageDropdown ? (
                            <Select
                              aria-label={setting.purpose}
                              size="sm"
                              value={rawDraft}
                              searchable={false}
                              clearable={false}
                              disabled={!editable || saving || languageOptions.length === 0}
                              aria-invalid={rowError ? true : undefined}
                              options={languageOptions.length > 0 ? languageOptions : [{ value: rawDraft, label: rawDraft, disabled: true }]}
                              onChange={(value) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [setting.id]: value,
                                }))
                              }
                            />
                          ) : (
                            <Input
                              aria-label={setting.purpose}
                              value={rawDraft}
                              inputMode="numeric"
                              maxLength={10}
                              disabled={!editable || saving}
                              aria-invalid={rowError ? true : undefined}
                              className="h-9 py-1.5 text-sm tabular-nums"
                              onChange={(event) => {
                                const digitsOnly = event.target.value.replace(
                                  /\D/g,
                                  "",
                                );
                                setDrafts((prev) => ({
                                  ...prev,
                                  [setting.id]: digitsOnly,
                                }));
                              }}
                            />
                          )}
                          {rowError ? (
                            <p className="mt-1 text-xs text-rose-600">
                              {rowError}
                            </p>
                          ) : null}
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
            hasErrors={hasInvalidDraft}
            saving={saving}
            errorText={
              hasInvalidDraft ? t("errors.fixBeforeSave") : undefined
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
