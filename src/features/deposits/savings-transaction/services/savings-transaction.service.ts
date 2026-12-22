import "server-only";
import { requireSavingsTransactionWrites } from "@/lib/api/verified-financial-writes";

import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { clearAuthSession, getAccessToken } from "@/lib/auth/session";
import { isoDateToApi } from "@/lib/date-format";
import {
  mapSavingsAccountBalanceDto,
  mapSavingsCustomerDto,
  mapSavingsTransactionAddToDto,
  mapSavingsTransactionApproveToDto,
  mapSavingsTransactionDto,
} from "../mappers/savings-transaction.mapper";
import {
  paginationMetaDtoSchema,
  savingsAccountBalanceSchema,
  savingsCustomerDtoSchema,
  savingsTransactionAddSchema,
  savingsTransactionApproveSchema,
  savingsTransactionDtoSchema,
} from "../schemas/savings-transaction.schema";
import type {
  SavingsAccountBalance,
  SavingsCustomerListResult,
  SavingsCustomerQuery,
  SavingsTransaction,
  SavingsTransactionListQuery,
  SavingsTransactionListResult,
  SavingsTransactionResult,
} from "../types/savings-transaction.types";
import type { LaravelResponse } from "@/types/api";
import { STATUS_PENDING, STATUS_POSTED, STATUS_REJECTED } from "../savings-transaction.constants";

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

export async function fetchSavingsEntryOptions(signal?: AbortSignal): Promise<{ allowed_entry_mode: number; allowed_entry_tabs: number[]; default_entry_tab: number; show_entry_tabs: boolean }> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const data = await api.get<{ allowed_entry_mode: number; allowed_entry_tabs: number[]; default_entry_tab: number; show_entry_tabs: boolean }>(endpoints.savingsTransaction.entryOptions, { accessToken: token, expectEnvelope: true, signal });
    if (!data || ![1, 2, 3].includes(data.allowed_entry_mode) || !Array.isArray(data.allowed_entry_tabs) || !data.allowed_entry_tabs.length || data.allowed_entry_tabs.some((tab) => ![1, 2].includes(tab)) || !data.allowed_entry_tabs.includes(data.default_entry_tab) || typeof data.show_entry_tabs !== "boolean") throw new ApiError({ message: "Invalid savings entry options", status: 502, code: "UNEXPECTED" });
    return data;
  });
}

function parseItem(row: unknown, fallback: string): SavingsTransaction {
  const parsed = savingsTransactionDtoSchema.safeParse(row);
  if (!parsed.success) {
    throw new ApiError({ message: fallback, status: 500, code: "UNEXPECTED" });
  }
  return mapSavingsTransactionDto(parsed.data);
}

/** Laravel: GET /api/SavingsTransactionList */
export async function listSavingsTransactions(
  query: SavingsTransactionListQuery = {},
  signal?: AbortSignal,
): Promise<SavingsTransactionListResult> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<unknown>>(
      endpoints.savingsTransaction.list,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: {
          page: query.page ?? 1,
          per_page: clampPerPage(query.perPage),
          trans_id: query.transId,
          account_id: query.accountId,
          member_id: query.memberId,
          group_id: query.groupId,
          collection_group_id: query.collectionGroupId,
          branch_id: query.branchId,
          fo_id: query.foId,
          deposit_type_cd: query.depositTypeCd,
          trans_type_cd: query.transTypeCd,
          trans_mode: query.transMode,
          status_cd: query.statusCd,
          from_date: query.fromDate ? (isoDateToApi(query.fromDate) ?? query.fromDate) : undefined,
          to_date: query.toDate ? (isoDateToApi(query.toDate) ?? query.toDate) : undefined,
          keyword: query.search,
        },
      },
    );

    if (!payload || payload.success !== true) {
      throw new ApiError({
        message:
          payload && "message" in payload && typeof payload.message === "string"
            ? payload.message
            : "Failed to load transactions",
        status: 500,
        code: "UNEXPECTED",
      });
    }

    const rows = Array.isArray(payload.data)
      ? payload.data
      : payload.data &&
          typeof payload.data === "object" &&
          "data" in payload.data &&
          Array.isArray(payload.data.data)
        ? payload.data.data
        : payload.data &&
            typeof payload.data === "object" &&
            "items" in payload.data &&
            Array.isArray(payload.data.items)
          ? payload.data.items
          : null;
    if (!rows) throw new ApiError({ message: "Transaction list response was unexpected", status: 500, code: "UNEXPECTED" });
    const items = rows.map((row) => parseItem(row, "Transaction list response was unexpected"));
    const metaParsed = paginationMetaDtoSchema.safeParse(
      "meta" in payload ? payload.meta : null,
    );
    if (query.collectionGroupId != null && (
      !metaParsed.success ||
      items.some((item) => item.collectionGroupId !== query.collectionGroupId || item.batchId == null || item.batchId <= 0)
    )) {
      throw new ApiError({ message: "Unexpected group collection history response", status: 502, code: "UNEXPECTED" });
    }

    return {
      items,
      meta: metaParsed.success
        ? {
            total: metaParsed.data.total,
            page: metaParsed.data.page ?? 1,
            perPage: metaParsed.data.per_page ?? DEFAULT_PER_PAGE,
            lastPage: metaParsed.data.last_page ?? 1,
          }
        : null,
    };
  });
}

/** Laravel: POST /api/SavingsTransactionAdd */
export async function addSavingsTransaction(
  input: unknown,
): Promise<SavingsTransactionResult> {
  await requireSavingsTransactionWrites();
  const validated = savingsTransactionAddSchema.safeParse(input);
  if (!validated.success) throw validationError(validated.error);

  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<unknown>>(
      endpoints.savingsTransaction.add,
      mapSavingsTransactionAddToDto(validated.data),
      { accessToken: token, expectEnvelope: false },
    );
    if (!payload || payload.success !== true) {
      throw new ApiError({
        message:
          payload && typeof payload.message === "string"
            ? payload.message
            : "Transaction could not be saved",
        status: 422,
        code: "VALIDATION",
      });
    }
    const item = parseItem(payload.data, "Transaction response was unexpected");
    if (item.accountId !== validated.data.accountId || item.transTypeCd !== validated.data.transTypeCd || item.transAmount !== validated.data.transAmount || ![STATUS_PENDING, STATUS_POSTED].includes(item.statusCd) || (item.statusCd === STATUS_POSTED && (!item.voucherId || !item.voucherNo)) || (item.statusCd === STATUS_PENDING && (item.voucherId || item.voucherNo || item.balanceAfter != null))) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Transaction result could not be confirmed. Review the account history before retrying." });
    return {
      item,
      message: payload.message,
    };
  });
}

/** Laravel: POST /api/SavingsTransactionApprove */
export async function approveSavingsTransaction(
  input: unknown,
): Promise<SavingsTransactionResult> {
  await requireSavingsTransactionWrites();
  const validated = savingsTransactionApproveSchema.safeParse(input);
  if (!validated.success) throw validationError(validated.error);

  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<unknown>>(
      endpoints.savingsTransaction.approve,
      mapSavingsTransactionApproveToDto(validated.data),
      { accessToken: token, expectEnvelope: false },
    );
    if (!payload || payload.success !== true) {
      throw new ApiError({
        message:
          payload && typeof payload.message === "string"
            ? payload.message
            : "Transaction could not be updated",
        status: 422,
        code: "VALIDATION",
      });
    }
    const item = parseItem(payload.data, "Transaction response was unexpected");
    const expectedStatus = validated.data.approve ? STATUS_POSTED : STATUS_REJECTED;
    if (item.transId !== validated.data.transId || item.statusCd !== expectedStatus || (expectedStatus === STATUS_POSTED && (!item.voucherId || !item.voucherNo)) || (expectedStatus === STATUS_REJECTED && item.balanceAfter != null)) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Approval result could not be confirmed. Review the transaction before retrying." });
    return {
      item,
      message: payload.message,
    };
  });
}

/** Laravel: GET /api/SavingsCustomerList */
export async function listSavingsCustomers(
  query: SavingsCustomerQuery = {},
  signal?: AbortSignal,
): Promise<SavingsCustomerListResult> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<unknown[]>>(
      endpoints.savingsTransaction.customerList,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: {
          page: query.page ?? 1,
          per_page: clampPerPage(query.perPage),
          keyword: query.keyword,
          exact_account_no: query.exactAccountNo,
          match_mode: query.exactAccountNo ? "exact" : undefined,
          cust_type_cd: query.custTypeCd,
          deposit_type_cd: query.depositTypeCd,
          branch_id: query.branchId,
        },
      },
    );
    if (!payload || payload.success !== true) {
      throw new ApiError({
        message:
          payload && typeof payload.message === "string"
            ? payload.message
            : "Failed to load customers",
        status: 500,
        code: "UNEXPECTED",
      });
    }
    if (!Array.isArray(payload.data)) throw new ApiError({ message: "Customer list response was unexpected", status: 500, code: "UNEXPECTED" });
    const rows = payload.data;
    const items = rows.map((row) => {
      const parsed = savingsCustomerDtoSchema.safeParse(row);
      if (!parsed.success) throw new ApiError({ message: "Customer list response was unexpected", status: 500, code: "UNEXPECTED" });
      return mapSavingsCustomerDto(parsed.data);
    });
    const metaParsed = paginationMetaDtoSchema.safeParse(
      payload && typeof payload === "object" && "meta" in payload ? payload.meta : null,
    );
    return {
      items,
      meta: metaParsed.success
        ? {
            total: metaParsed.data.total,
            page: metaParsed.data.page ?? query.page ?? 1,
            perPage: metaParsed.data.per_page ?? clampPerPage(query.perPage),
            lastPage: metaParsed.data.last_page ?? 1,
          }
        : null,
    };
  });
}

/** Laravel: GET /api/SavingsAccountBalance */
export async function getSavingsAccountBalance(
  accountId: number,
  signal?: AbortSignal,
  savingsOnly = false,
): Promise<SavingsAccountBalance> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<unknown>>(
      endpoints.savingsTransaction.balance,
      {
        accessToken: token,
        signal,
        expectEnvelope: false,
        searchParams: { account_id: accountId, savings_only: savingsOnly ? 1 : undefined },
      },
    );
    if (!payload || payload.success !== true) {
      throw new ApiError({
        message:
          payload && typeof payload.message === "string"
            ? payload.message
            : "Failed to load account balance",
        status: 422,
        code: "VALIDATION",
      });
    }
    const parsed = savingsAccountBalanceSchema.safeParse(payload.data);
    if (!parsed.success) {
      throw new ApiError({
        message: "Balance response was unexpected",
        status: 500,
        code: "UNEXPECTED",
      });
    }
    return mapSavingsAccountBalanceDto(parsed.data);
  });
}

/** Laravel: POST /api/SavingsTransactionVoucherPost */
export async function postSavingsTransactionVouchers(accountId: number): Promise<{ message: string; warnings: string[] }> {
  await requireSavingsTransactionWrites();
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<unknown>>(
      endpoints.savingsTransaction.voucherPost,
      { account_id: accountId },
      { accessToken: token, expectEnvelope: false },
    );
    if (!payload || payload.success !== true) {
      throw new ApiError({
        message:
          payload && typeof payload.message === "string"
            ? payload.message
            : "Vouchers could not be posted",
        status: 422,
        code: "VALIDATION",
      });
    }
    const warnings = Array.isArray(payload.data)
      ? payload.data.flatMap((row: unknown) => {
          if (!row || typeof row !== "object" || !("voucher_note" in row)) return [];
          const note = row.voucher_note;
          return typeof note === "string" && note.trim() ? [note.trim()] : [];
        })
      : [];
    return { message: payload.message ?? "Vouchers posted", warnings: [...new Set(warnings)] };
  });
}
