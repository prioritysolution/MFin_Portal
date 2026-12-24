import "server-only";

import { NextResponse } from "next/server";
import { loginRequestSchema } from "@/features/auth/types/auth";
import { loginWithLaravel } from "@/features/auth/services/auth-service";
import { sanitizeClientErrors, toBffErrorResponse } from "@/lib/api/bff-response";
import { isApiError } from "@/lib/api/errors";
import { isEnvConfigError } from "@/lib/config/env";

function pickAuthErrorDetails(
  status: number,
  details: unknown,
): Record<string, unknown> | null {
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    return null;
  }
  const record = details as Record<string, unknown>;

  if (status === 423) {
    const out: Record<string, unknown> = {};
    if (
      typeof record.remaining_minutes === "number" &&
      Number.isFinite(record.remaining_minutes) &&
      record.remaining_minutes >= 0
    ) {
      out.remaining_minutes = record.remaining_minutes;
    }
    if (typeof record.locked_until === "string" && record.locked_until.length <= 64) {
      out.locked_until = record.locked_until;
    }
    return Object.keys(out).length > 0 ? out : null;
  }

  if (status === 401) {
    if (
      typeof record.remaining_attempts === "number" &&
      Number.isFinite(record.remaining_attempts) &&
      record.remaining_attempts >= 0
    ) {
      return { remaining_attempts: record.remaining_attempts };
    }
  }

  return null;
}

export async function handleBffLogin(
  request: Request,
  endpoint: string,
): Promise<NextResponse> {
  try {
    let json: unknown;
    try {
      json = await request.json();
    } catch {
      return NextResponse.json(
        {
          success: false,
          message: "Validation failed",
          code: "VALIDATION",
          errors: null,
          data: null,
        },
        { status: 422 },
      );
    }

    const input =
      typeof json === "object" && json !== null && !Array.isArray(json)
        ? {
            ...json,
            orgCode:
              "org_code" in json
                ? (json as Record<string, unknown>).org_code
                : (json as Record<string, unknown>).orgCode,
          }
        : json;

    const parsed = loginRequestSchema.safeParse(input);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Validation failed",
          code: "VALIDATION",
          errors: sanitizeClientErrors(parsed.error.flatten()),
          data: null,
        },
        { status: 422 },
      );
    }

    const user = await loginWithLaravel(parsed.data, endpoint);

    return NextResponse.json({
      success: true,
      message: "Login successful",
      data: { user },
    });
  } catch (error) {
    if (isEnvConfigError(error)) {
      console.error("[auth] Login failed", { category: "configuration" });
    } else if (isApiError(error) && error.status !== 401 && error.status !== 423) {
      console.error("[auth] Login failed", { code: error.code, status: error.status, upstreamStatus: error.upstream?.status ?? null });
    } else if (!isApiError(error)) {
      console.error("[auth] Login failed", { category: "unexpected" });
    }
    if (isApiError(error) && (error.status === 423 || error.status === 401)) {
      const response = toBffErrorResponse(error);
      const payload = (await response.json()) as Record<string, unknown>;
      const safeErrors = pickAuthErrorDetails(error.status, error.details);
      return NextResponse.json(
        {
          ...payload,
          errors: safeErrors,
        },
        { status: error.status },
      );
    }
    return toBffErrorResponse(error);
  }
}
