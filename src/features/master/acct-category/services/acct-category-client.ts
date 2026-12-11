/**
 * Browser-safe Account Category helpers — BFF only.
 */

import { endpoints } from "@/lib/api/endpoints";
import {
  bffGet,
  bffMutate,
  MASTER_CACHE_PREFIX,
  MASTER_CACHE_TTL,
} from "@/lib/client";
import type {
  AcctCategory,
  AcctCategoryCreateInput,
  AcctCategoryListQuery,
  AcctCategoryListResult,
  AcctCategoryUpdateInput,
} from "@/features/master/acct-category/types/acct-category.types";

export type AcctCategoryClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

export function isAcctCategoryClientError(
  value: unknown,
): value is AcctCategoryClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as AcctCategoryClientError).message === "string"
  );
}

function listQueryKey(query: AcctCategoryListQuery): string {
  const params = new URLSearchParams();
  if (query.page != null) params.set("page", String(query.page));
  if (query.perPage != null) params.set("per_page", String(query.perPage));
  if (query.categId != null) params.set("categ_id", String(query.categId));
  if (query.keyword) params.set("keyword", query.keyword);
  if (query.categoryType) params.set("categy_type", query.categoryType);
  return params.toString() || "default";
}

export async function fetchAcctCategoryList(
  query: AcctCategoryListQuery = {},
  signal?: AbortSignal,
): Promise<AcctCategoryListResult> {
  const qs = listQueryKey(query);
  return bffGet<AcctCategoryListResult>(
    `${endpoints.bff.acctCategory}${qs === "default" ? "" : `?${qs}`}`,
    {
      signal,
      dedupeKey: `master:acct-category:${qs}`,
      ttlMs: MASTER_CACHE_TTL.acctCategory,
      scope: "master",
      clone: true,
    },
  );
}

export async function createAcctCategory(
  input: AcctCategoryCreateInput,
): Promise<AcctCategory> {
  return bffMutate<AcctCategory>(
    endpoints.bff.acctCategory,
    { action: "create", ...input },
    {
      invalidateKeys: [
        MASTER_CACHE_PREFIX.acctCategory,
        MASTER_CACHE_PREFIX.acctHead,
      ],
    },
  );
}

export async function updateAcctCategory(
  input: AcctCategoryUpdateInput,
): Promise<AcctCategory> {
  return bffMutate<AcctCategory>(
    endpoints.bff.acctCategory,
    { action: "update", ...input },
    {
      invalidateKeys: [
        MASTER_CACHE_PREFIX.acctCategory,
        MASTER_CACHE_PREFIX.acctHead,
      ],
    },
  );
}
