/**
 * Browser-safe Application Options helpers — BFF only.
 */

import { endpoints } from "@/lib/api/endpoints";
import {
  bffGet,
  MASTER_CACHE_TTL,
  primeDedupeCache,
} from "@/lib/client";
import type { ApplOption } from "../types/appl-options.types";

export type ApplOptionsClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

export function isApplOptionsClientError(
  value: unknown,
): value is ApplOptionsClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as ApplOptionsClientError).message === "string"
  );
}

export async function fetchApplOptions(
  optGrpId: number,
  includeInactive = false,
  signal?: AbortSignal,
): Promise<ApplOption[]> {
  const params = new URLSearchParams();
  params.set("opt_grp_id", String(optGrpId));
  if (includeInactive) {
    params.set("include_inactive", "true");
  }

  return bffGet<ApplOption[]>(
    `${endpoints.bff.applOptions}?${params.toString()}`,
    {
      signal,
      dedupeKey: `master:appl-options:${params.toString()}`,
      ttlMs: MASTER_CACHE_TTL.applOptions,
      scope: "master",
      clone: true,
    },
  );
}

export async function fetchApplOptionsBatch(
  ids: number[],
  includeInactive = false,
  signal?: AbortSignal,
): Promise<Record<number, ApplOption[]>> {
  const params = new URLSearchParams();
  for (const id of ids) params.append("opt_grp_ids[]", String(id));
  if (includeInactive) params.set("include_inactive", "true");

  const groups = await bffGet<{ optGrpId: number; options: ApplOption[] }[]>(
    `${endpoints.bff.applOptions}/batch?${params.toString()}`,
    {
      signal,
      dedupeKey: `master:appl-options-batch:${params.toString()}`,
      ttlMs: MASTER_CACHE_TTL.applOptions,
      scope: "master",
      clone: true,
    },
  );
  if (
    !Array.isArray(groups) ||
    groups.length !== ids.length ||
    groups.some(
      (group, index) =>
        group?.optGrpId !== ids[index] || !Array.isArray(group.options),
    )
  ) {
    throw {
      status: 502,
      code: "UNEXPECTED",
      message: "Invalid application options batch response",
    } satisfies ApplOptionsClientError;
  }

  // Prime individual optGrpId entries so later single-group lookups hit the cache.
  for (const group of groups) {
    const groupParams = new URLSearchParams();
    groupParams.set("opt_grp_id", String(group.optGrpId));
    if (includeInactive) {
      groupParams.set("include_inactive", "true");
    }
    primeDedupeCache(
      `master:appl-options:${groupParams.toString()}`,
      group.options,
      "master",
    );
  }

  return Object.fromEntries(
    groups.map((group) => [
      group.optGrpId,
      group.options.map((option) => ({ ...option })),
    ]),
  );
}
