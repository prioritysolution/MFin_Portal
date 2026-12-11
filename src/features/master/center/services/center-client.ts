/**
 * Browser-safe Center helpers — BFF only.
 */

import { endpoints } from "@/lib/api/endpoints";
import {
  bffGet,
  bffMutate,
  MASTER_CACHE_PREFIX,
  MASTER_CACHE_TTL,
} from "@/lib/client";
import type {
  Center,
  CenterCreateInput,
  CenterListQuery,
  CenterListResult,
  CenterUpdateInput,
} from "@/features/master/center/types/center.types";

export type CenterClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

export function isCenterClientError(
  value: unknown,
): value is CenterClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as CenterClientError).message === "string"
  );
}

function listQueryKey(query: CenterListQuery): string {
  const params = new URLSearchParams();
  if (query.page != null) params.set("page", String(query.page));
  if (query.perPage != null) params.set("per_page", String(query.perPage));
  if (query.centerId != null) params.set("center_id", String(query.centerId));
  if (query.branchId != null) params.set("branch_id", String(query.branchId));
  if (query.search) params.set("search", query.search);
  if (query.isActive != null) params.set("is_active", String(query.isActive));
  return params.toString() || "default";
}

export async function fetchCenterList(
  query: CenterListQuery = {},
  signal?: AbortSignal,
): Promise<CenterListResult> {
  const qs = listQueryKey(query);
  return bffGet<CenterListResult>(
    `${endpoints.bff.center}${qs === "default" ? "" : `?${qs}`}`,
    {
      signal,
      dedupeKey: `master:center:${qs}`,
      ttlMs: MASTER_CACHE_TTL.center,
      scope: "master",
      clone: true,
    },
  );
}

export async function createCenter(
  input: CenterCreateInput,
): Promise<Center> {
  return bffMutate<Center>(
    endpoints.bff.center,
    { action: "create", ...input },
    { invalidateKeys: [MASTER_CACHE_PREFIX.center] },
  );
}

export async function updateCenter(
  input: CenterUpdateInput,
): Promise<Center> {
  return bffMutate<Center>(
    endpoints.bff.center,
    { action: "update", ...input },
    { invalidateKeys: [MASTER_CACHE_PREFIX.center] },
  );
}
