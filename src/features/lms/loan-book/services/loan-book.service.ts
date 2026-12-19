import "server-only";

import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { clearAuthSession, getAccessToken } from "@/lib/auth/session";
import { mapLoanScheduleRow } from "@/features/lms/repayment-schedule/mappers/repayment-schedule.mapper";
import type { LoanScheduleRowDto } from "@/features/lms/repayment-schedule/types/repayment-schedule.types";
import type { LaravelResponse } from "@/types/api";
import type {
  LoanAccountDetail,
  LoanBookListQuery,
  LoanBookListResult,
  LoanBookRow,
  LoanBookSummary,
  LoanMemberLedgerQuery,
  LoanMemberLedgerResult,
} from "../types/loan-book.types";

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

function assertSuccess<T>(
  payload: LaravelResponse<T>,
  fallback = "Request failed",
): asserts payload is Extract<LaravelResponse<T>, { success: true }> {
  if (!payload || !payload.success) {
    throw new ApiError({
      message: (payload && payload.message) || fallback,
      status: 422,
      code: "VALIDATION",
    });
  }
}

/** Laravel: GET /api/LoanBookList */
export async function listLoanBook(
  query: LoanBookListQuery = {},
  signal?: AbortSignal,
): Promise<LoanBookListResult> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<LoanBookRow[]>>(
      endpoints.loanBook.list,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: {
          loan_account_id: query.loan_account_id,
          branch_id: query.branch_id,
          group_id: query.group_id,
          center_id: query.center_id,
          scheme_id: query.scheme_id,
          fo_id: query.fo_id,
          member_id: query.member_id,
          ln_status_cd: query.ln_status_cd,
          bucket: query.bucket,
          is_defaulter:
            query.is_defaulter !== undefined ? (query.is_defaulter ? 1 : 0) : undefined,
          is_npa: query.is_npa !== undefined ? (query.is_npa ? 1 : 0) : undefined,
          as_on_date: query.as_on_date,
          keyword: query.keyword,
          page: query.page ?? 1,
          per_page: query.per_page ?? 50,
        },
      },
    );

    assertSuccess(payload, "Failed to retrieve loan book");
    const items = Array.isArray(payload.data) ? payload.data : [];
    const metaObj =
      payload.meta && typeof payload.meta === "object"
        ? (payload.meta as Record<string, unknown>)
        : null;
    const total =
      typeof metaObj?.total === "number" ? metaObj.total : items.length;
    const summary =
      metaObj?.summary && typeof metaObj.summary === "object"
        ? (metaObj.summary as LoanBookSummary)
        : null;

    return { items, total, summary };
  });
}

/** Laravel: GET /api/LoanAccountGet */
export async function fetchLoanAccountDetailServer(
  loanAccountId: number,
  asOnDate?: string,
  signal?: AbortSignal,
): Promise<LoanAccountDetail> {
  if (!Number.isInteger(loanAccountId) || loanAccountId < 1) {
    throw new ApiError({
      message: "loan_account_id must be a positive integer",
      status: 422,
      code: "VALIDATION",
    });
  }

  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<LoanAccountDetail>>(
      endpoints.loanBook.get,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: {
          loan_account_id: loanAccountId,
          as_on_date: asOnDate,
        },
      },
    );

    assertSuccess(payload, "Failed to load loan account details");
    const detail = payload.data;
    if (Array.isArray(detail.schedule)) {
      return {
        ...detail,
        mappedSchedule: detail.schedule.map((row) =>
          mapLoanScheduleRow(row as LoanScheduleRowDto),
        ),
      };
    }
    return detail;
  });
}

/** Laravel: GET /api/LoanMemberLedger */
export async function fetchLoanMemberLedgerServer(
  query: LoanMemberLedgerQuery,
  signal?: AbortSignal,
): Promise<LoanMemberLedgerResult> {
  if (
    (!query.loan_account_id || query.loan_account_id < 1) &&
    (!query.member_id || query.member_id < 1)
  ) {
    throw new ApiError({
      message: "Either loan_account_id or member_id is required",
      status: 422,
      code: "VALIDATION",
    });
  }

  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<LoanMemberLedgerResult>>(
      endpoints.loanBook.memberLedger,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: {
          loan_account_id: query.loan_account_id,
          member_id: query.member_id,
          from_date: query.from_date,
          to_date: query.to_date,
        },
      },
    );

    assertSuccess(payload, "Failed to load loan member ledger");
    return payload.data;
  });
}
