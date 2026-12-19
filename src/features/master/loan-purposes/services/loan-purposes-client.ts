/**
 * Browser-safe Loan Purpose Master helpers — BFF only.
 */

import { endpoints } from "@/lib/api/endpoints";
import {
  bffGet,
  bffMutate,
  buildBffSearchParams,
  isBffClientError,
  MASTER_CACHE_PREFIX,
  MASTER_CACHE_TTL,
} from "@/lib/client";
import type {
  LoanPurpose,
  LoanPurposeListQuery,
  LoanPurposeListResult,
  LoanPurposeSaveInput,
} from "../types/loan-purposes.types";

export type LoanPurposesClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

export function isLoanPurposesClientError(
  value: unknown,
): value is LoanPurposesClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as LoanPurposesClientError).message === "string"
  );
}

function toClientError(error: unknown): LoanPurposesClientError {
  if (isBffClientError(error)) {
    return {
      status: error.status,
      message: error.message,
      code: error.code,
      details: error.details,
    };
  }
  if (isLoanPurposesClientError(error)) {
    return error;
  }
  return {
    status: 500,
    message: error instanceof Error ? error.message : "Request failed",
    code: "UNEXPECTED",
  };
}

export async function fetchLoanPurposes(
  query: LoanPurposeListQuery = {},
  signal?: AbortSignal,
): Promise<LoanPurposeListResult> {
  const qs = buildBffSearchParams({
    page: query.page,
    per_page: query.perPage,
    purpose_id: query.purposeId,
    keyword: query.keyword?.trim() || undefined,
    is_active: query.isActive,
  }).toString();

  const url = qs
    ? `${endpoints.bff.loanPurposes}?${qs}`
    : endpoints.bff.loanPurposes;

  try {
    return await bffGet<LoanPurposeListResult>(url, {
      dedupeKey: `master:loan-purposes:${qs || "default"}`,
      ttlMs: MASTER_CACHE_TTL.loanPurposes,
      scope: "master",
      clone: true,
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw toClientError(error);
  }
}

export async function saveLoanPurpose(
  input: LoanPurposeSaveInput,
): Promise<LoanPurpose> {
  const isUpdate = Boolean(input.purposeId);
  try {
    return await bffMutate<LoanPurpose>(
      endpoints.bff.loanPurposes,
      { action: isUpdate ? "edit" : "add", ...input },
      { invalidateKeys: [MASTER_CACHE_PREFIX.loanPurposes] },
    );
  } catch (error) {
    throw toClientError(error);
  }
}

export async function toggleLoanPurposeStatus(
  item: LoanPurpose,
  isActive: boolean,
): Promise<LoanPurpose> {
  if (item.projectRequired == null) throw new Error("Project requirement must be resolved before changing status");
  return saveLoanPurpose({
    purposeId: item.id,
    purposeName: item.purposeName,
    purpCate: item.purpCate,
    projectRequired: item.projectRequired,
    verificationRequired: item.verificationRequired,
    isActive,
  });
}
