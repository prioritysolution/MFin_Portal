/**
 * Browser-safe Loan Disbursement client — BFF only.
 * Routes GETs and mutations through `bffGet` / `bffMutate` with AbortSignal forwarding,
 * ISO->DD/MM/YYYY date conversion, zero caching on financial operations, and targeted invalidation.
 */

import { endpoints } from "@/lib/api/endpoints";
import { isoDateToApi } from "@/lib/date-format";
import {
  bffGet,
  bffMutate,
  buildBffSearchParams,
  isBffClientError,
} from "@/lib/client";
import type {
  LoanDisbursementAddInput,
  LoanDisbursementAddResult,
  LoanDisbursementApproveInput,
  LoanDisbursementListQuery,
  LoanDisbursementListResult,
  LoanDisbursementPreviewQuery,
  LoanDisbursementPreviewResult,
  LoanDisbursementRow,
} from "../types/disbursement.types";

export type DisbursementClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

const DISBURSEMENT_INVALIDATION_KEYS = [
  "lms:disbursements:*",
  "lms:disbursement-preview:*",
  "lms:loan-accounts:*",
  "lms:loan-account-detail:*",
  "lms:loan-book:*",
  "lms:repayment-schedule:*",
  "lms:member-ledger:*",
];

function toDisbursementClientError(error: unknown): DisbursementClientError {
  if (isBffClientError(error)) {
    return {
      status: error.status,
      message: error.message,
      code: error.code,
      details: error.details,
    };
  }
  if (isDisbursementClientError(error)) return error;
  return {
    status: 500,
    message: error instanceof Error ? error.message : "Request failed",
    code: "UNEXPECTED",
  };
}

export function isDisbursementClientError(value: unknown): value is DisbursementClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as DisbursementClientError).message === "string"
  );
}

export async function fetchDisbursements<T = LoanDisbursementRow>(
  query: LoanDisbursementListQuery = {},
  signal?: AbortSignal,
): Promise<LoanDisbursementListResult<T>> {
  const params = buildBffSearchParams({
    disbursement_id: query.disbursement_id,
    loan_account_id: query.loan_account_id,
    branch_id: query.branch_id,
    approval: query.approval,
    is_final: query.is_final !== undefined ? (query.is_final ? 1 : 0) : undefined,
    payment_mode_cd: query.payment_mode_cd,
    from_date: query.from_date ? (isoDateToApi(query.from_date) ?? query.from_date) : undefined,
    to_date: query.to_date ? (isoDateToApi(query.to_date) ?? query.to_date) : undefined,
    keyword: query.keyword,
    page: query.page,
    per_page: query.per_page,
  });
  const qs = params.toString();
  const url = `${endpoints.bff.loanDisbursements}${qs ? `?${qs}` : ""}`;

  try {
    return await bffGet<LoanDisbursementListResult<T>>(url, {
      signal,
      dedupeKey: `lms:disbursements:${qs || "default"}`,
      ttlMs: 0,
      scope: "auth",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw toDisbursementClientError(error);
  }
}

export async function fetchDisbursementPreview(
  query: LoanDisbursementPreviewQuery,
  signal?: AbortSignal,
): Promise<LoanDisbursementPreviewResult> {
  const params = buildBffSearchParams({
    loan_account_id: query.loan_account_id,
    gross_amount: query.gross_amount,
    other_deduction: query.other_deduction,
  });
  const qs = params.toString();
  const url = `${endpoints.bff.loanDisbursementPreview}?${qs}`;

  try {
    return await bffGet<LoanDisbursementPreviewResult>(url, {
      signal,
      dedupeKey: `lms:disbursement-preview:${qs}`,
      ttlMs: 0,
      scope: "auth",
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw toDisbursementClientError(error);
  }
}

export async function submitDisbursementAdd(
  input: LoanDisbursementAddInput,
  signal?: AbortSignal,
): Promise<LoanDisbursementAddResult> {
  const payload: LoanDisbursementAddInput = {
    loan_account_id: input.loan_account_id,
    disbursement_date: input.disbursement_date ? (isoDateToApi(input.disbursement_date) ?? input.disbursement_date) : undefined,
    gross_amount: input.gross_amount,
    other_deduction: input.other_deduction,
    payment_mode_cd: input.payment_mode_cd,
    ...(input.payment_mode_cd === 3 && input.reference_no
      ? { reference_no: input.reference_no.trim() }
      : {}),
    ...(input.payment_mode_cd === 4 && input.sb_account_id != null
      ? { sb_account_id: input.sb_account_id }
      : {}),
    ...(input.is_final !== undefined ? { is_final: input.is_final } : {}),
    ...(input.remarks?.trim() ? { remarks: input.remarks.trim() } : {}),
  };

  try {
    return await bffMutate<LoanDisbursementAddResult>(
      endpoints.bff.loanDisbursements,
      payload,
      {
        signal,
        invalidateKeys: DISBURSEMENT_INVALIDATION_KEYS,
      },
    );
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw toDisbursementClientError(error);
  }
}

export async function submitDisbursementApprove(
  input: LoanDisbursementApproveInput,
  signal?: AbortSignal,
): Promise<LoanDisbursementAddResult> {
  const payload: LoanDisbursementApproveInput = {
    disbursement_id: input.disbursement_id,
    approve: input.approve,
    ...(input.remarks?.trim() ? { remarks: input.remarks.trim() } : {}),
  };

  try {
    return await bffMutate<LoanDisbursementAddResult>(
      endpoints.bff.loanDisbursementApprove,
      payload,
      {
        signal,
        invalidateKeys: DISBURSEMENT_INVALIDATION_KEYS,
      },
    );
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    throw toDisbursementClientError(error);
  }
}
