/**
 * Browser-safe repayment schedule helpers — BFF only.
 * Uses `bffGet`, `AbortSignal`, ISO->DD/MM/YYYY date conversion (`as_on_date`),
 * and zero caching for live loan schedules.
 */

import { endpoints } from "@/lib/api/endpoints";
import { isoDateToApi } from "@/lib/date-format";
import {
  bffGet,
  buildBffSearchParams,
  isBffClientError,
} from "@/lib/client";
import type {
  LoanScheduleListQuery,
  LoanScheduleListResult,
  LoanScheduleRow,
} from "../types/repayment-schedule.types";

export type RepaymentScheduleClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

export function isRepaymentScheduleClientError(
  value: unknown,
): value is RepaymentScheduleClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as RepaymentScheduleClientError).message === "string"
  );
}

export async function fetchRepaymentSchedule(
  query: LoanScheduleListQuery,
  signal?: AbortSignal,
): Promise<LoanScheduleListResult> {
  const params = buildBffSearchParams({
    loan_account_id: query.loanAccountId,
    as_on_date: query.asOn ? (isoDateToApi(query.asOn) ?? query.asOn) : undefined,
  });
  const qs = params.toString();
  const url = `${endpoints.bff.loanRepaymentSchedule}?${qs}`;

  try {
    const data = await bffGet<{
      items?: LoanScheduleRow[];
      asOn?: string | null;
      loanAccountId?: number;
    }>(url, {
      signal,
      dedupeKey: `lms:repayment-schedule:${qs}`,
      ttlMs: 0,
      scope: "auth",
    });

    return {
      items: Array.isArray(data?.items) ? data.items : [],
      asOn: data?.asOn ?? query.asOn ?? null,
      loanAccountId: data?.loanAccountId ?? query.loanAccountId,
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    if (isBffClientError(error)) {
      throw {
        status: error.status,
        message: error.message,
        code: error.code,
        details: error.details,
      } satisfies RepaymentScheduleClientError;
    }
    if (isRepaymentScheduleClientError(error)) throw error;
    throw {
      status: 500,
      message: error instanceof Error ? error.message : "Request failed",
      code: "UNEXPECTED",
    } satisfies RepaymentScheduleClientError;
  }
}
