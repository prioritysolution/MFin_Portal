/**
 * Browser-safe Organization helpers.
 * Calls Next.js BFF only — never Laravel and never the Bearer token.
 */

import {
  bffGet,
  bffMutate,
  MASTER_CACHE_PREFIX,
  MASTER_CACHE_TTL,
} from "@/lib/client";
import type {
  Organization,
  OrganizationUpdateInput,
  StateListQuery,
  StateListResult,
} from "@/features/master/organization/types/organization.types";

export type OrganizationClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

export function isOrganizationClientError(
  value: unknown,
): value is OrganizationClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as OrganizationClientError).message === "string"
  );
}

export async function fetchOrganization(
  signal?: AbortSignal,
): Promise<Organization> {
  return bffGet<Organization>("/api/master/organization", {
    signal,
    dedupeKey: MASTER_CACHE_PREFIX.organization,
    ttlMs: MASTER_CACHE_TTL.organization,
    scope: "master",
    clone: true,
  });
}

export async function saveOrganization(
  input: OrganizationUpdateInput,
): Promise<Organization> {
  return bffMutate<Organization>("/api/master/organization", input, {
    invalidateKeys: [MASTER_CACHE_PREFIX.organization],
  });
}

export async function fetchStates(
  query: StateListQuery = {},
  signal?: AbortSignal,
): Promise<StateListResult> {
  const params = new URLSearchParams();
  if (query.page != null) params.set("page", String(query.page));
  if (query.perPage != null) params.set("per_page", String(query.perPage));
  if (query.stateCd != null) params.set("state_cd", String(query.stateCd));
  if (query.keyword) params.set("keyword", query.keyword);

  const qs = params.toString();
  const key = `master:states:${qs || "default"}`;

  return bffGet<StateListResult>(`/api/master/states${qs ? `?${qs}` : ""}`, {
    signal,
    dedupeKey: key,
    ttlMs: MASTER_CACHE_TTL.states,
    scope: "master",
    clone: true,
  });
}
