/**
 * Browser-safe Loan Account helpers — BFF only.
 */

import { endpoints } from "@/lib/api/endpoints";
import { isoDateToApi } from "@/lib/date-format";
import { bffGet, buildBffSearchParams, isBffClientError } from "@/lib/client";
import type {
  LoanAccountListQuery,
  LoanAccountListResult,
} from "../types/loan-account.types";

export type LoanAccountClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

export function isLoanAccountClientError(
  value: unknown,
): value is LoanAccountClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as LoanAccountClientError).message === "string"
  );
}

function listQueryKey(query: LoanAccountListQuery): string {
  const params = buildBffSearchParams({
    page: query.page,
    per_page: query.perPage,
    loan_account_id: query.loanAccountId,
    application_id: query.applicationId,
    branch_id: query.branchId,
    fo_id: query.foId,
    scheme_id: query.schemeId,
    cust_type_cd: query.custTypeCd,
    member_id: query.memberId,
    group_id: query.groupId,
    status_cd: query.statusCd,
    is_defaulter:
      query.isDefaulter != null ? (query.isDefaulter ? "1" : "0") : undefined,
    is_npa: query.isNpa != null ? (query.isNpa ? "1" : "0") : undefined,
    search: query.search,
    from_date: query.fromDate
      ? (isoDateToApi(query.fromDate) ?? query.fromDate)
      : undefined,
    to_date: query.toDate
      ? (isoDateToApi(query.toDate) ?? query.toDate)
      : undefined,
  });
  return params.toString() || "default";
}

export async function fetchLoanAccounts(
  query: LoanAccountListQuery = {},
  signal?: AbortSignal,
): Promise<LoanAccountListResult> {
  const qs = listQueryKey(query);
  const url = `${endpoints.bff.loanAccounts}${qs === "default" ? "" : `?${qs}`}`;
  try {
    return await bffGet<LoanAccountListResult>(url, {
      signal,
      dedupeKey: `lms:loan-accounts:${qs}`,
      ttlMs: 0,
      scope: "auth",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    if (isBffClientError(error)) {
      throw {
        status: error.status,
        message: error.message,
        code: error.code,
        details: error.details,
      } satisfies LoanAccountClientError;
    }
    if (isLoanAccountClientError(error)) throw error;
    throw {
      status: 500,
      message: error instanceof Error ? error.message : "Request failed",
      code: "UNEXPECTED",
    } satisfies LoanAccountClientError;
  }
}
