/**
 * Browser-safe FinYear helpers — BFF only.
 */

import { endpoints } from "@/lib/api/endpoints";
import {
  bffGet,
  bffMutate,
  MASTER_CACHE_PREFIX,
  MASTER_CACHE_TTL,
} from "@/lib/client";
import type {
  FinYear,
  FinYearListQuery,
  FinYearListResult,
  FinYearSaveInput,
} from "@/features/master/fin-year/types/fin-year.types";

export type FinYearClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

export function isFinYearClientError(
  value: unknown,
): value is FinYearClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as FinYearClientError).message === "string"
  );
}

function listQueryKey(query: FinYearListQuery): string {
  const params = new URLSearchParams();
  if (query.page != null) params.set("page", String(query.page));
  if (query.perPage != null) params.set("per_page", String(query.perPage));
  if (query.yearId != null) params.set("year_id", String(query.yearId));
  if (query.isActive != null) params.set("is_active", String(query.isActive));
  if (query.search) params.set("search", query.search);
  return params.toString() || "default";
}

export async function fetchFinYearList(
  query: FinYearListQuery = {},
  signal?: AbortSignal,
): Promise<FinYearListResult> {
  const qs = listQueryKey(query);
  return bffGet<FinYearListResult>(
    `${endpoints.bff.finYear}${qs === "default" ? "" : `?${qs}`}`,
    {
      signal,
      dedupeKey: `master:fin-year:${qs}`,
      ttlMs: MASTER_CACHE_TTL.finYear,
      scope: "master",
      clone: true,
    },
  );
}

export async function saveFinYear(input: FinYearSaveInput): Promise<FinYear> {
  return bffMutate<FinYear>(endpoints.bff.finYear, input, {
    invalidateKeys: [MASTER_CACHE_PREFIX.finYear],
  });
}
