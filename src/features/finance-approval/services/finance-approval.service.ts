import "server-only";
import { requireSavingsTransactionWrites, requireVerifiedFinancialWrites } from "@/lib/api/verified-financial-writes";

import { api } from "@/lib/api/client";
import { financeApprovalEndpoints as approval } from "@/lib/api/finance-approval-endpoints";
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
  queueDecisionSchema,
} from "../schemas/finance-approval.schema";
import type {
  FinanceApprovalActionInput,
  FinanceApprovalActionResult,
  FinanceApprovalListQuery,
  FinanceApprovalListResult,
  FinanceApprovalPage,
} from "../types/finance-approval.types";
import { FINANCE_APPROVAL_ITEM_TYPES, isVoucherApprovalPage } from "../types/finance-approval.types";

const DEFAULT_PER_PAGE = 50;
const queues = {
  membership: { list: approval.membershipList, action: approval.membershipAction },
  deposit: { list: approval.depositList, action: approval.depositAction },
  voucher: approval.voucher,
  banking: approval.banking,
  investment: approval.investment,
  borrowings: approval.borrowings,
};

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
  page?: FinanceApprovalPage,
  signal?: AbortSignal,
): Promise<FinanceApprovalListResult> {
  const parsedQuery = financeApprovalListQuerySchema.safeParse(input);
  if (!parsedQuery.success) throw validationError(parsedQuery.error);
  if (page === "deposit" && parsedQuery.data.itemType === "share_subscription") {
    throw failedResponse(null, "Share subscriptions belong to the membership queue");
  }

  return withToken(async (token) => {
    const query = parsedQuery.data;
    const payload = await api.get<LaravelResponse<unknown[]>>(
      page ? queues[page].list : approval.list,
      {
        accessToken: token,
        signal,
        expectEnvelope: false,
        searchParams: {
          item_type: !page || page === "deposit" ? query.itemType : undefined,
          branch_id: query.branchId,
          keyword: query.keyword,
          exclude_batched: page === "deposit" && query.excludeBatched ? 1 : undefined,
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

    const meta = financeApprovalMetaDtoSchema.safeParse(payload.meta ?? (
      payload.data.length === 0
        ? { total: 0, page: query.page ?? 1, per_page: query.perPage ?? DEFAULT_PER_PAGE, last_page: 1 }
        : undefined
    ));
    if (!meta.success) {
      throw new ApiError({
        message: "Finance approval response was unexpected",
        status: 500,
        code: "UNEXPECTED",
      });
    }

    const allowedTypes: readonly string[] | undefined = page === "membership"
      ? ["share_subscription"]
      : page === "deposit"
        ? ["deposit_account", "savings_transaction", "td_settlement", "savings_closure"]
        : page ? undefined : FINANCE_APPROVAL_ITEM_TYPES;
    const items = payload.data.map((row) => {
      const parsed = financeApprovalItemDtoSchema.safeParse(row);
      if (!parsed.success || (allowedTypes && !allowedTypes.includes(parsed.data.item_type))) {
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
  input: unknown,
  page?: FinanceApprovalPage,
): Promise<FinanceApprovalActionResult> {
  let body: { record_id: number; approve: boolean; remarks?: string | null; item_type?: string };
  if (page && isVoucherApprovalPage(page)) {
    const parsed = queueDecisionSchema.safeParse(input);
    if (!parsed.success) throw validationError(parsed.error);
    const { recordId, approve, remarks } = parsed.data;
    body = { record_id: recordId, approve, ...(remarks ? { remarks } : {}) };
  } else {
    const parsed = financeApprovalActionSchema.safeParse(input);
    if (!parsed.success) throw validationError(parsed.error);
    const action: FinanceApprovalActionInput = parsed.data;
    if (action.itemType === "td_settlement") await requireVerifiedFinancialWrites("td_settlement_writes");
    if (action.itemType === "savings_transaction") await requireSavingsTransactionWrites();
    if ((page === "membership" && action.itemType !== "share_subscription") ||
        (page === "deposit" && action.itemType === "share_subscription")) {
      throw failedResponse(null, "Invalid approval type for this queue");
    }
    body = mapFinanceApprovalAction(action);
  }

  return withToken(async (token) => {
    const payload = await api.post<LaravelResponse<unknown>>(
      page ? queues[page].action : approval.action,
      body,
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
