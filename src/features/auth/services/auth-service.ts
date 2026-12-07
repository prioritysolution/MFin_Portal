import "server-only";

import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { env } from "@/lib/config/env";
import {
  clearAuthSession,
  getAccessToken,
  getAuthSession,
  setAuthSession,
} from "@/lib/auth/session";
import { mapAuthUserDto, mapLoginDataToSession } from "@/features/auth/mappers/auth-mapper";
import {
  parseBusinessDayResponse,
  parseLoginDataResponse,
  parseMeDataResponse,
} from "@/features/auth/schemas/auth-response.schema";
import type {
  AuthUser,
  BusinessDay,
  LoginRequest,
} from "@/features/auth/types/auth";

export type PublicAuthUser = AuthUser;

function logAuthValidationFailure(path: string, issues: string[]) {
  if (env.NEXT_PUBLIC_APP_ENV === "production") return;
  console.error(`[auth] Unexpected response from ${path}: ${issues.join("; ")}`);
}

export async function loginWithLaravel(
  input: LoginRequest,
  endpoint: string = endpoints.auth.login,
): Promise<PublicAuthUser> {
  const payload: Record<string, unknown> = {
    org_code: input.orgCode,
    login: input.login,
    password: input.password,
  };

  const rawData = await api.post<unknown>(
    endpoint,
    payload,
    { expectEnvelope: true },
  );

  const parsed = parseLoginDataResponse(rawData);
  if (!parsed.ok) {
    logAuthValidationFailure(endpoint, parsed.issues);
    throw new ApiError({
      message: "Unexpected login response shape",
      status: 500,
      code: "UNEXPECTED",
      upstream: {
        path: endpoint,
        method: "POST",
        status: 200,
        message: parsed.issues.join("; "),
      },
    });
  }

  const session = mapLoginDataToSession(parsed.data);
  await setAuthSession(session, { persist: input.remember !== false });
  return session.user;
}

export async function fetchCurrentUserFromLaravel(): Promise<PublicAuthUser> {
  const session = await getAuthSession();
  if (!session) {
    throw new ApiError({ message: "Unauthorized", status: 401, code: "UNAUTHORIZED" });
  }
  const rawData = await api.get<unknown>(endpoints.auth.me, {
    accessToken: session.token,
    expectEnvelope: true,
  });

  const parsed = parseMeDataResponse(rawData);
  if (!parsed.ok) {
    logAuthValidationFailure(endpoints.auth.me, parsed.issues);
    throw new ApiError({
      message: "Unexpected current user response shape",
      status: 500,
      code: "UNEXPECTED",
      upstream: {
        path: endpoints.auth.me,
        method: "GET",
        status: 200,
        message: parsed.issues.join("; "),
      },
    });
  }

  const raw = parsed.userRaw;
  const user = mapAuthUserDto(raw);
  if (user.userId !== session.user.userId || user.orgId !== session.user.orgId) {
    await clearAuthSession();
    throw new ApiError({ message: "Unauthorized", status: 401, code: "UNAUTHORIZED" });
  }
  const refreshedUser = {
    ...user,
    shortName:
      "short_name" in raw || "shortName" in raw
        ? user.shortName
        : session.user.shortName || user.shortName,
    orgSchema: parsed.orgSchema || user.orgSchema || session.orgSchema,
    passwordExpired:
      typeof parsed.passwordExpired === "boolean"
        ? parsed.passwordExpired
        : session.user.passwordExpired,
  };
  await setAuthSession({ ...session, user: refreshedUser }, { persist: session.persist });
  return refreshedUser;
}

export async function logoutFromLaravel(): Promise<void> {
  const token = await getAccessToken();
  try {
    if (token) {
      await api.post<null>(endpoints.auth.logout, undefined, {
        accessToken: token,
        expectEnvelope: true,
      });
    }
  } catch (error) {
    // Always clear local session; Laravel may already consider the token invalid.
    if (!(error instanceof ApiError && error.isUnauthorized)) {
      // still clear below
    }
  } finally {
    await clearAuthSession();
  }
}

export type ChangePasswordInput = {
  current_password: string;
  new_password: string;
  new_password_confirmation: string;
};

export async function changePasswordWithLaravel(input: ChangePasswordInput): Promise<void> {
  const token = await getAccessToken();
  if (!token) {
    throw new ApiError({ message: "Unauthorized", status: 401, code: "UNAUTHORIZED" });
  }
  await api.post<null>(endpoints.auth.changePassword, input, { accessToken: token });
}

/** Laravel: GET /api/auth/business-day */
export async function fetchBusinessDayFromLaravel(): Promise<BusinessDay> {
  const session = await getAuthSession();
  if (!session) {
    throw new ApiError({ message: "Unauthorized", status: 401, code: "UNAUTHORIZED" });
  }
  const rawData = await api.get<unknown>(endpoints.auth.businessDay, {
    accessToken: session.token,
    expectEnvelope: true,
  });

  const parsed = parseBusinessDayResponse(rawData);
  if (!parsed.ok) {
    logAuthValidationFailure(endpoints.auth.businessDay, parsed.issues);
    throw new ApiError({
      message: "Unexpected business day response shape",
      status: 500,
      code: "UNEXPECTED",
      upstream: {
        path: endpoints.auth.businessDay,
        method: "GET",
        status: 200,
        message: parsed.issues.join("; "),
      },
    });
  }

  return parsed.data;
}
