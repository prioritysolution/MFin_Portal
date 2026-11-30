import "server-only";

import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { clearAuthSession, getAccessToken } from "@/lib/auth/session";
import type { LaravelResponse } from "@/types/api";
import {
  mapFinanceApprovalAction,
  mapFinanceApprovalItem,
  mapFinanceApprovalMeta,
} from "../mappers/finance-approval.mapper";
import {
  financeApprovalActionSchema,
  financeApprovalItemDtoSchema,
  financeApprovalListQuerySchema,
  financeApprovalMetaDtoSchema,
} from "../schemas/finance-approval.schema";
import type {
  FinanceApprovalActionInput,
  FinanceApprovalActionResult,
  FinanceApprovalListQuery,
  FinanceApprovalListResult,
} from "../types/finance-approval.types";

const DEFAULT_PER_PAGE = 50;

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

async function withToken<T>(run: (token: string) => Promise<T>): Promise<T> {
  try {
    return await run(await requireAccessToken());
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

function failedResponse(
  payload: LaravelResponse<unknown> | null | undefined,
  fallback: string,
): ApiError {
  return new ApiError({
    message:
      payload && typeof payload.message === "string"
        ? payload.message
        : fallback,
    status: 422,
    code: "VALIDATION",
  });
}

export async function listFinanceApprovals(
  input: FinanceApprovalListQuery,
): Promise<FinanceApprovalListResult> {
  const parsedQuery = financeApprovalListQuerySchema.safeParse(input);
  if (!parsedQuery.success) throw validationError(parsedQuery.error);

  return withToken(async (token) => {
    const query = parsedQuery.data;
    const payload = await api.get<LaravelResponse<unknown[]>>(
      endpoints.financeApproval.list,
      {
        accessToken: token,
        expectEnvelope: false,
        searchParams: {
          item_type: query.itemType,
          branch_id: query.branchId,
          keyword: query.keyword,
          page: query.page ?? 1,
          per_page: query.perPage ?? DEFAULT_PER_PAGE,
        },
      },
    );
    if (!payload || payload.success !== true || !Array.isArray(payload.data)) {
      throw new ApiError({
        message:
          payload && typeof payload.message === "string"
            ? payload.message
            : "Finance approvals could not be loaded",
        status: 500,
        code: "UNEXPECTED",
      });
    }

    const meta = financeApprovalMetaDtoSchema.safeParse(payload.meta);
    if (!meta.success) {
      throw new ApiError({
        message: "Finance approval response was unexpected",
        status: 500,
        code: "UNEXPECTED",
      });
    }

    const items = payload.data.map((row) => {
      const parsed = financeApprovalItemDtoSchema.safeParse(row);
      if (!parsed.success) {
        throw new ApiError({
          message: "Finance approval response was unexpected",
          status: 500,
          code: "UNEXPECTED",
        });
      }
      return mapFinanceApprovalItem(parsed.data);
    });

    return { items, meta: mapFinanceApprovalMeta(meta.data) };
  });
}

export async function actOnFinanceApproval(
  input: FinanceApprovalActionInput,
): Promise<FinanceApprovalActionResult> {
  const parsed = financeApprovalActionSchema.safeParse(input);
  if (!parsed.success) throw validationError(parsed.error);

  return withToken(async (token) => {
    const payload = await api.post<LaravelResponse<unknown>>(
      endpoints.financeApproval.action,
      mapFinanceApprovalAction(parsed.data),
      { accessToken: token, expectEnvelope: false },
    );
    if (!payload || payload.success !== true) {
      throw failedResponse(payload, "Finance approval action could not be completed");
    }
    return {
      message: payload.message || "Finance approval updated successfully",
      data: payload.data,
    };
  });
}
