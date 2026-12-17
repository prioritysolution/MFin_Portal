import "server-only";

import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { clearAuthSession, getAccessToken } from "@/lib/auth/session";
import type { LaravelResponse, LaravelSuccessResponse } from "@/types/api";
import {
  mapLoanPurposeMeta,
  mapLoanPurposeSaveToDto,
  parseLoanPurposeRow,
} from "../mappers/loan-purposes.mapper";
import { loanPurposeSaveInputSchema } from "../schemas/loan-purposes.schema";
import type {
  LoanPurpose,
  LoanPurposeListQuery,
  LoanPurposeListResult,
} from "../types/loan-purposes.types";

const DEFAULT_PER_PAGE = 50;
const MAX_PER_PAGE = 200;

function clampPerPage(value: number | undefined): number {
  const raw = value ?? DEFAULT_PER_PAGE;
  if (!Number.isFinite(raw) || raw < 1) return DEFAULT_PER_PAGE;
  return Math.min(Math.floor(raw), MAX_PER_PAGE);
}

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

function validationError(error: { flatten: () => unknown }): ApiError {
  return new ApiError({
    message: "Validation failed",
    status: 422,
    code: "VALIDATION",
    details: error.flatten(),
  });
}

function assertListPayload(
  payload: LaravelResponse<unknown[]> | null | undefined,
  fallback: string,
): LaravelSuccessResponse<unknown[]> {
  if (
    !payload ||
    typeof payload !== "object" ||
    !("success" in payload) ||
    payload.success !== true
  ) {
    const message =
      payload &&
      typeof payload === "object" &&
      "message" in payload &&
      typeof payload.message === "string"
        ? payload.message
        : fallback;
    throw new ApiError({
      message,
      status: 500,
      code: "UNEXPECTED",
      details: payload,
    });
  }
  return payload;
}

function readPurpose(data: unknown, fallback: string): LoanPurpose {
  const item = parseLoanPurposeRow(data);
  if (!item) {
    throw new ApiError({
      message: fallback,
      status: 500,
      code: "UNEXPECTED",
    });
  }
  return item;
}

/** Laravel: GET /api/LoanPurposeList */
export async function listLoanPurposes(
  query: LoanPurposeListQuery = {},
  signal?: AbortSignal,
): Promise<LoanPurposeListResult> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const page = query.page ?? 1;
    const perPage = clampPerPage(query.perPage);
    const payload = await api.get<LaravelResponse<unknown[]>>(
      endpoints.loanPurpose.list,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: {
          page,
          per_page: perPage,
          purpose_id: query.purposeId,
          keyword: query.keyword?.trim() || undefined,
          is_active: query.isActive,
        },
      },
    );

    const body = assertListPayload(payload, "Failed to load loan purposes");
    const rows = Array.isArray(body.data) ? body.data : [];
    const items = rows.flatMap((row) => {
      const item = parseLoanPurposeRow(row);
      return item ? [item] : [];
    });

    return {
      items,
      meta: mapLoanPurposeMeta(body.meta, items.length, page, perPage),
    };
  });
}

/** Laravel: POST /api/LoanPurposeAdd */
export async function createLoanPurpose(input: unknown): Promise<LoanPurpose> {
  const validated = loanPurposeSaveInputSchema.safeParse(input);
  if (!validated.success) throw validationError(validated.error);

  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const data = await api.post<unknown>(
      endpoints.loanPurpose.add,
      mapLoanPurposeSaveToDto({ ...validated.data, purposeId: undefined }),
      { accessToken: token, expectEnvelope: true },
    );
    return readPurpose(data, "Loan purpose response shape was unexpected");
  });
}

/** Laravel: POST /api/LoanPurposeEdit (full replacement; handles deactivate/reactivate via is_active) */
export async function updateLoanPurpose(input: unknown): Promise<LoanPurpose> {
  const validated = loanPurposeSaveInputSchema.safeParse(input);
  if (!validated.success) throw validationError(validated.error);
  if (!validated.data.purposeId) {
    throw new ApiError({
      message: "purposeId is required",
      status: 422,
      code: "VALIDATION",
    });
  }

  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const data = await api.post<unknown>(
      endpoints.loanPurpose.edit,
      mapLoanPurposeSaveToDto(validated.data),
      { accessToken: token, expectEnvelope: true },
    );
    return readPurpose(data, "Loan purpose response shape was unexpected");
  });
}
