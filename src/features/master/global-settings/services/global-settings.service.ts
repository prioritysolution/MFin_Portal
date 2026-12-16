import "server-only";

import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { clearAuthSession, getAccessToken } from "@/lib/auth/session";
import {
  mapGlobalSettingDto,
  mapGlobalSettingUpdateToDto,
} from "@/features/master/global-settings/mappers/global-settings.mapper";
import {
  globalSettingDtoSchema,
  globalSettingLanguageDtoSchema,
  globalSettingUpdateInputSchema,
} from "@/features/master/global-settings/schemas/global-settings.schema";
import type {
  GlobalSetting,
  GlobalSettingDto,
  GlobalSettingLanguage,
  GlobalSettingLanguageDto,
} from "@/features/master/global-settings/types/global-settings.types";

type Raw = Record<string, unknown>;

async function requireAccessToken(): Promise<string> {
  const token = await getAccessToken();
  if (!token) {
    throw new ApiError({
      message: "Unauthorized. Bearer token required.",
      status: 401,
      code: "UNAUTHORIZED",
    });
  }
  return token;
}

async function withUnauthorizedClear<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ApiError && error.isUnauthorized) {
      await clearAuthSession();
    }
    throw error;
  }
}

function normalizeRow(row: unknown): unknown {
  if (!row || typeof row !== "object") return row;
  const raw = row as Raw;
  return {
    id: raw.id ?? raw.Id,
    purpose: raw.purpose ?? raw.Purpose,
    value: raw.value ?? raw.Value,
  };
}

function parseRow(row: unknown): GlobalSetting | null {
  const parsed = globalSettingDtoSchema.safeParse(normalizeRow(row));
  if (!parsed.success) return null;
  return mapGlobalSettingDto(parsed.data);
}

/** Laravel: GET /api/GlobalSettingsList */
export async function listGlobalSettings(signal?: AbortSignal): Promise<GlobalSetting[]> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const data = await api.get<GlobalSettingDto[]>(
      endpoints.globalSettings.list,
      {
        accessToken: token,
        expectEnvelope: true,
        signal,
      },
    );

    if (!Array.isArray(data)) throw new ApiError({ message: "Global settings response shape was unexpected", status: 502, code: "UNEXPECTED" });
    const rows = data.map(parseRow);
    if (rows.some((row) => row == null)) throw new ApiError({ message: "Global settings response contains an invalid row", status: 502, code: "UNEXPECTED" });
    return rows.filter((row): row is GlobalSetting => row != null).sort((a, b) => a.id - b.id);
  });
}

/** Laravel: GET /api/GlobalSettingsLanguages */
export async function listGlobalSettingLanguages(signal?: AbortSignal): Promise<
  GlobalSettingLanguage[]
> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const data = await api.get<GlobalSettingLanguageDto[]>(
      endpoints.globalSettings.languages,
      {
        accessToken: token,
        expectEnvelope: true,
        signal,
      },
    );

    const rows = Array.isArray(data) ? data : [];
    return rows.flatMap((row) => {
      if (!row || typeof row !== "object") return [];
      const raw = row as Raw;
      const parsed = globalSettingLanguageDtoSchema.safeParse({
        value: raw.value ?? raw.Value,
        code: raw.code ?? raw.Code,
        name: raw.name ?? raw.Name,
      });
      return parsed.success ? [parsed.data] : [];
    });
  });
}

/** Laravel: POST /api/GlobalSettingsUpdate */
export async function updateGlobalSetting(input: unknown): Promise<GlobalSetting> {
  const validated = globalSettingUpdateInputSchema.safeParse(input);
  if (!validated.success) {
    throw new ApiError({
      message: validated.error.issues[0]?.message || "Validation failed",
      status: 422,
      code: "VALIDATION",
      details: validated.error.flatten(),
    });
  }

  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const data = await api.post<GlobalSettingDto>(
      endpoints.globalSettings.update,
      mapGlobalSettingUpdateToDto(validated.data),
      { accessToken: token, expectEnvelope: true },
    );

    const parsed = parseRow(data);
    if (!parsed) {
      throw new ApiError({
        message: "Global setting response shape was unexpected",
        status: 500,
        code: "UNEXPECTED",
      });
    }

    return parsed;
  });
}
