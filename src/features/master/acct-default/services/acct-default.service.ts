import "server-only";

import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { clearAuthSession, getAccessToken } from "@/lib/auth/session";
import {
  mapAcctDefaultDto,
  mapAcctDefaultUpdateToDto,
} from "@/features/master/acct-default/mappers/acct-default.mapper";
import {
  acctDefaultDtoSchema,
  acctDefaultUpdateInputSchema,
} from "@/features/master/acct-default/schemas/acct-default.schema";
import type {
  AcctDefaultDto,
  AcctDefaultSetting,
} from "@/features/master/acct-default/types/acct-default.types";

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

function parseRow(row: unknown): AcctDefaultSetting | null {
  const parsed = acctDefaultDtoSchema.safeParse(row);
  if (!parsed.success) return null;
  return mapAcctDefaultDto(parsed.data);
}

/** Laravel: GET /api/AcctDefaultList */
export async function listAcctDefaults(): Promise<AcctDefaultSetting[]> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const data = await api.get<AcctDefaultDto[]>(
      endpoints.acctDefault.list,
      {
        accessToken: token,
        expectEnvelope: true,
      },
    );

    const rows = Array.isArray(data) ? data : [];
    return rows
      .flatMap((row) => {
        const item = parseRow(row);
        return item ? [item] : [];
      })
      .sort((a, b) => a.id - b.id);
  });
}

/** Laravel: POST /api/AcctDefaultUpdate */
export async function updateAcctDefault(
  input: unknown,
): Promise<AcctDefaultSetting> {
  const validated = acctDefaultUpdateInputSchema.safeParse(input);
  if (!validated.success) {
    throw new ApiError({
      message: "Validation failed",
      status: 422,
      code: "VALIDATION",
      details: validated.error.flatten(),
    });
  }

  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const data = await api.post<AcctDefaultDto>(
      endpoints.acctDefault.update,
      mapAcctDefaultUpdateToDto(validated.data),
      { accessToken: token, expectEnvelope: true },
    );

    const parsed = parseRow(data);
    if (!parsed) {
      throw new ApiError({
        message: "Default accounting setting response shape was unexpected",
        status: 500,
        code: "UNEXPECTED",
      });
    }

    return parsed;
  });
}
