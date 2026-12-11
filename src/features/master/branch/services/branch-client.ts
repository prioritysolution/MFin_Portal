/**
 * Browser-safe Branch helpers — BFF only, never Laravel token.
 */

import {
  bffGet,
  bffMutate,
  MASTER_CACHE_PREFIX,
  MASTER_CACHE_TTL,
} from "@/lib/client";
import type {
  Branch,
  BranchCreateInput,
  BranchListQuery,
  BranchListResult,
  BranchMutationResult,
  BranchUpdateInput,
} from "@/features/master/branch/types/branch.types";
export type { Branch, BranchCreateInput, BranchListQuery, BranchListResult, BranchMutationResult, BranchUpdateInput } from "@/features/master/branch/types/branch.types";

export type BranchClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

export function isBranchClientError(value: unknown): value is BranchClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as BranchClientError).message === "string"
  );
}

function listQueryKey(query: BranchListQuery): string {
  const params = new URLSearchParams();
  if (query.page != null) params.set("page", String(query.page));
  if (query.perPage != null) params.set("per_page", String(query.perPage));
  if (query.branchId != null) params.set("branch_id", String(query.branchId));
  if (query.keyword) params.set("keyword", query.keyword);
  if (query.isHead != null) params.set("is_head", String(query.isHead));
  if (query.isActive != null) params.set("is_active", String(query.isActive));
  return params.toString() || "default";
}

export async function fetchBranchList(
  query: BranchListQuery = {},
  signal?: AbortSignal,
): Promise<BranchListResult> {
  const qs = listQueryKey(query);
  return bffGet<BranchListResult>(
    `/api/master/branch${qs === "default" ? "" : `?${qs}`}`,
    {
      signal,
      dedupeKey: `master:branch:${qs}`,
      ttlMs: MASTER_CACHE_TTL.branch,
      scope: "master",
      clone: true,
    },
  );
}

export async function fetchHeadOfficeExists(): Promise<boolean> {
  const result = await bffGet<{ exists: boolean }>(
    "/api/master/branch?head_office_exists=1",
    {
      dedupeKey: "master:branch:head-office-exists",
      ttlMs: MASTER_CACHE_TTL.branch,
      scope: "master",
    },
  );
  if (typeof result?.exists !== "boolean") {
    throw { status: 500, message: "Unable to check head office status" } satisfies BranchClientError;
  }
  return result.exists;
}

export async function createBranch(
  input: BranchCreateInput,
): Promise<BranchMutationResult> {
  return bffMutate<BranchMutationResult>(
    "/api/master/branch",
    { action: "create", ...input },
    { invalidateKeys: [MASTER_CACHE_PREFIX.branch] },
  );
}

export async function updateBranch(
  input: BranchUpdateInput,
): Promise<BranchMutationResult> {
  return bffMutate<BranchMutationResult>(
    "/api/master/branch",
    { action: "update", ...input },
    { invalidateKeys: [MASTER_CACHE_PREFIX.branch] },
  );
}

export async function fetchBranch(branchId: number): Promise<Branch | null> {
  const result = await fetchBranchList({ branchId, page: 1, perPage: 1 });
  return result.items[0] ?? null;
}
