/**
 * Browser-safe Account Main Head helpers — BFF only.
 */

import { endpoints } from "@/lib/api/endpoints";
import {
  bffGet,
  bffMutate,
  MASTER_CACHE_PREFIX,
  MASTER_CACHE_TTL,
} from "@/lib/client";
import type {
  AcctHead,
  AcctHeadCreateInput,
  AcctHeadListQuery,
  AcctHeadListResult,
  AcctHeadUpdateInput,
} from "@/features/master/acct-head/types/acct-head.types";

export type AcctHeadClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

export function isAcctHeadClientError(
  value: unknown,
): value is AcctHeadClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as AcctHeadClientError).message === "string"
  );
}

function listQueryKey(query: AcctHeadListQuery): string {
  const params = new URLSearchParams();
  if (query.page != null) params.set("page", String(query.page));
  if (query.perPage != null) params.set("per_page", String(query.perPage));
  if (query.mainhdId != null) params.set("mainhd_id", String(query.mainhdId));
  if (query.categId != null) params.set("categ_id", String(query.categId));
  if (query.keyword) params.set("keyword", query.keyword);
  if (query.isActive != null) params.set("is_active", String(query.isActive));
  return params.toString() || "default";
}

export async function fetchAcctHeadList(
  query: AcctHeadListQuery = {},
  signal?: AbortSignal,
): Promise<AcctHeadListResult> {
  const qs = listQueryKey(query);
  return bffGet<AcctHeadListResult>(
    `${endpoints.bff.acctHead}${qs === "default" ? "" : `?${qs}`}`,
    {
      signal,
      dedupeKey: `master:acct-head:${qs}`,
      ttlMs: MASTER_CACHE_TTL.acctHead,
      scope: "master",
      clone: true,
    },
  );
}

export async function createAcctHead(
  input: AcctHeadCreateInput,
): Promise<AcctHead> {
  return bffMutate<AcctHead>(
    endpoints.bff.acctHead,
    { action: "create", ...input },
    { invalidateKeys: [MASTER_CACHE_PREFIX.acctHead] },
  );
}

export async function updateAcctHead(
  input: AcctHeadUpdateInput,
): Promise<AcctHead> {
  return bffMutate<AcctHead>(
    endpoints.bff.acctHead,
    { action: "update", ...input },
    { invalidateKeys: [MASTER_CACHE_PREFIX.acctHead] },
  );
}
