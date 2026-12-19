import { endpoints } from "@/lib/api/endpoints";
import { isoDateToApi } from "@/lib/date-format";
import {
  bffGet,
  buildBffSearchParams,
  isBffClientError,
} from "@/lib/client";
import type {
  LoanAccountDetail,
  LoanBookListQuery,
  LoanBookListResult,
  LoanMemberLedgerQuery,
  LoanMemberLedgerResult,
} from "../types/loan-book.types";

export type LoanBookClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

export function isLoanBookClientError(value: unknown): value is LoanBookClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as LoanBookClientError).message === "string"
  );
}

function toLoanBookClientError(error: unknown): LoanBookClientError {
  if (isBffClientError(error)) {
    return {
      status: error.status,
      message: error.message,
      code: error.code,
      details: error.details,
    };
  }
  if (isLoanBookClientError(error)) return error;
  return {
    status: 500,
    message: error instanceof Error ? error.message : "Request failed",
    code: "UNEXPECTED",
  };
}

export async function fetchLoanBook(
  query: LoanBookListQuery = {},
  signal?: AbortSignal,
): Promise<LoanBookListResult> {
  const params = buildBffSearchParams({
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
    as_on_date: query.as_on_date
      ? (isoDateToApi(query.as_on_date) ?? query.as_on_date)
      : undefined,
    keyword: query.keyword,
    page: query.page ?? 1,
    per_page: query.per_page ?? 20,
  });
  const qs = params.toString();
  const url = `${endpoints.bff.loanBook}${qs ? `?${qs}` : ""}`;

  try {
    return await bffGet<LoanBookListResult>(url, {
      signal,
      dedupeKey: `lms:loan-book:${qs || "default"}`,
      ttlMs: 0,
      scope: "auth",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw toLoanBookClientError(error);
  }
}

export async function fetchLoanAccountDetail(
  loanAccountId: number,
  asOnDate?: string,
  signal?: AbortSignal,
): Promise<LoanAccountDetail> {
  const params = buildBffSearchParams({
    loan_account_id: loanAccountId,
    as_on_date: asOnDate ? (isoDateToApi(asOnDate) ?? asOnDate) : undefined,
  });
  const qs = params.toString();
  const url = `${endpoints.bff.loanAccountDetail}?${qs}`;
  try {
    return await bffGet<LoanAccountDetail>(url, {
      signal,
      dedupeKey: `lms:loan-account-detail:${qs}`,
      ttlMs: 0,
      scope: "auth",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw toLoanBookClientError(error);
  }
}

export async function fetchLoanMemberLedger(
  query: LoanMemberLedgerQuery,
  signal?: AbortSignal,
): Promise<LoanMemberLedgerResult> {
  const params = buildBffSearchParams({
    loan_account_id: query.loan_account_id,
    member_id: query.member_id,
    from_date: query.from_date
      ? (isoDateToApi(query.from_date) ?? query.from_date)
      : undefined,
    to_date: query.to_date
      ? (isoDateToApi(query.to_date) ?? query.to_date)
      : undefined,
  });
  const qs = params.toString();
  const url = `${endpoints.bff.loanMemberLedger}?${qs}`;
  try {
    return await bffGet<LoanMemberLedgerResult>(url, {
      signal,
      dedupeKey: `lms:member-ledger:${qs}`,
      ttlMs: 0,
      scope: "auth",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw toLoanBookClientError(error);
  }
}
