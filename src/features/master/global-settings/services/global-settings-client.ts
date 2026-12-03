/**
 * Browser-safe Global Settings helpers.
 * Calls Next.js BFF only — never Laravel and never the Bearer token.
 */

import { endpoints } from "@/lib/api/endpoints";
import { clearDedupe, dedupeRequest } from "@/lib/client/request-dedupe";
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

type Envelope<T> = {
  success?: boolean;
  message?: string;
  data?: T;
  errors?: unknown;
};

async function parseEnvelope<T>(response: Response): Promise<{ message: string; data: T }> {
  let payload: Envelope<T> = {};
  try {
    payload = (await response.json()) as Envelope<T>;
  } catch {
    payload = {};
  }

  if (!response.ok || payload.success === false) {
    const error: GlobalSettingsClientError = {
      status: response.status || 500,
      message: payload.message || `Request failed (${response.status})`,
      details: payload.errors ?? null,
      code:
        response.status === 401
          ? "UNAUTHORIZED"
          : response.status === 403
            ? "FORBIDDEN"
            : response.status === 422
              ? "VALIDATION"
              : response.status === 404
                ? "NOT_FOUND"
                : "UNEXPECTED",
    };
    throw error;
  }

  return { message: payload.message ?? "", data: payload.data as T };
}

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
  const load = async () => {
    const response = await fetch(endpoints.bff.globalSettings, {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      signal,
    });
    const result = await parseEnvelope<GlobalSetting[]>(response);
    return Array.isArray(result.data) ? result.data : [];
  };
  if (signal) return load();
  const rows = await dedupeRequest(GLOBAL_SETTINGS_CACHE_KEY, load, 60_000);
  return rows.map((row) => ({ ...row }));
}

export async function fetchGlobalSettingLanguages(
  signal?: AbortSignal,
): Promise<GlobalSettingLanguage[]> {
  const response = await fetch(
    `${endpoints.bff.globalSettings}?resource=languages`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "same-origin",
      cache: "no-store",
      signal,
    },
  );
  const result = await parseEnvelope<GlobalSettingLanguage[]>(response);
  return Array.isArray(result.data) ? result.data : [];
}

export async function updateGlobalSetting(
  input: GlobalSettingUpdateInput,
): Promise<GlobalSetting> {
  const response = await fetch(endpoints.bff.globalSettings, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    credentials: "same-origin",
    body: JSON.stringify(input),
  });
  const result = await parseEnvelope<GlobalSetting>(response);
  clearGlobalSettingsCache();
  return result.data;
}
