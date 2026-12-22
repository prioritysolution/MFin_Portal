/**
 * Browser-safe Global Settings helpers.
 * Calls Next.js BFF only — never Laravel and never the Bearer token.
 */

import { endpoints } from "@/lib/api/endpoints";
import { bffGet, bffMutate, clearDedupe } from "@/lib/client";
import type {
  GlobalSetting,
  GlobalSettingLanguage,
  GlobalSettingUpdateInput,
} from "@/features/master/global-settings/types/global-settings.types";

export type GlobalSettingsClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

export function isGlobalSettingsClientError(
  value: unknown,
): value is GlobalSettingsClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as GlobalSettingsClientError).message === "string"
  );
}

const GLOBAL_SETTINGS_CACHE_KEY = "master:global-settings";

export function clearGlobalSettingsCache(): void {
  clearDedupe(GLOBAL_SETTINGS_CACHE_KEY);
}

export async function fetchGlobalSettings(
  signal?: AbortSignal,
): Promise<GlobalSetting[]> {
  return bffGet<GlobalSetting[]>(endpoints.bff.globalSettings, { signal, dedupeKey: GLOBAL_SETTINGS_CACHE_KEY, scope: "master", ttlMs: 0, clone: true });
}

export async function fetchGlobalSettingLanguages(
  signal?: AbortSignal,
): Promise<GlobalSettingLanguage[]> {
  return bffGet<GlobalSettingLanguage[]>(`${endpoints.bff.globalSettings}?resource=languages`, { signal, dedupeKey: "master:global-settings-languages", scope: "master", ttlMs: 60_000, clone: true });
}

export async function updateGlobalSetting(
  input: GlobalSettingUpdateInput,
): Promise<GlobalSetting> {
  const result = await bffMutate<GlobalSetting>(endpoints.bff.globalSettings, input, { invalidateKeys: [GLOBAL_SETTINGS_CACHE_KEY] });
  if (input.id >= 13 && input.id <= 15 && typeof window !== "undefined") window.dispatchEvent(new Event("mfin:settlement-policy-changed"));
  if ((input.id === 21 || input.id === 22) && typeof window !== "undefined") window.dispatchEvent(new Event("mfin:savings-entry-settings-changed"));
  return result;
}
