/**
 * Browser-safe Deposit Schemes helpers — BFF only.
 */

import { endpoints } from "@/lib/api/endpoints";
import {
  bffGet,
  bffMutate,
  MASTER_CACHE_PREFIX,
  MASTER_CACHE_TTL,
} from "@/lib/client";
import type {
  DepositSchemeCharge,
  DepositSchemeChargeAssignResult,
  DepositSchemeChargeListQuery,
  DepositSchemeChargeListResult,
  DepositSchemeChargeSaveInput,
  DepositSchemeListQuery,
  DepositSchemeListResult,
  DepositSchemeSetup,
  DepositSchemeSetupSaveInput,
} from "../types/deposit-schemes.types";

export type DepositSchemesClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

export function isDepositSchemesClientError(
  value: unknown,
): value is DepositSchemesClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as DepositSchemesClientError).message === "string"
  );
}

function listQueryKey(query: DepositSchemeListQuery): string {
  const params = new URLSearchParams();
  if (query.page != null) params.set("page", String(query.page));
  if (query.perPage != null) params.set("per_page", String(query.perPage));
  if (query.schemeId != null) params.set("scheme_id", String(query.schemeId));
  if (query.search) params.set("search", query.search);
  if (query.depositTypeCd != null)
    params.set("deposit_type_cd", String(query.depositTypeCd));
  if (query.prodTypeCd != null)
    params.set("prod_type_cd", String(query.prodTypeCd));
  if (query.isActive != null) params.set("is_active", String(query.isActive));
  return params.toString() || "default";
}

export async function fetchDepositSchemeSetups(
  query: DepositSchemeListQuery = {},
  signal?: AbortSignal,
): Promise<DepositSchemeListResult> {
  const qs = listQueryKey(query);
  return bffGet<DepositSchemeListResult>(
    `${endpoints.bff.depositSchemes}${qs === "default" ? "" : `?${qs}`}`,
    {
      signal,
      dedupeKey: `master:deposit-schemes:${qs}`,
      ttlMs: MASTER_CACHE_TTL.depositSchemes,
      scope: "master",
      clone: true,
    },
  );
}

export async function getAllDepositSchemeSetups(): Promise<
  { id: number; schemeName: string }[]
> {
  const items: { id: number; schemeName: string }[] = [];
  let page = 1;
  let lastPage = 1;
  do {
    const result = await fetchDepositSchemeSetups({ page, perPage: 200, isActive: 1 });
    items.push(...result.items.map((s) => ({ id: s.id, schemeName: s.schemeName })));
    if (!result.meta && result.items.length === 200) throw new Error("Scheme list pagination is missing");
    lastPage = result.meta?.lastPage ?? 1;
    page += 1;
  } while (page <= lastPage);
  return items;
}

export async function saveDepositSchemeSetup(
  input: DepositSchemeSetupSaveInput,
): Promise<DepositSchemeSetup> {
  const isUpdate = Boolean(input.schemeId);
  return bffMutate<DepositSchemeSetup>(
    endpoints.bff.depositSchemes,
    {
      action: isUpdate ? "update" : "create",
      ...input,
    },
    {
      invalidateKeys: [
        MASTER_CACHE_PREFIX.depositSchemes,
        MASTER_CACHE_PREFIX.depositProducts,
        MASTER_CACHE_PREFIX.depositProductSchemes,
        "master:deposit-scheme-charges:*",
      ],
    },
  );
}

export async function toggleDepositSchemeStatus(
  schemeId: number,
  isActive: boolean,
): Promise<DepositSchemeSetup> {
  return bffMutate<DepositSchemeSetup>(
    endpoints.bff.depositSchemes,
    {
      action: "status",
      schemeId,
      isActive,
    },
    {
      invalidateKeys: [
        MASTER_CACHE_PREFIX.depositSchemes,
        MASTER_CACHE_PREFIX.depositProducts,
        MASTER_CACHE_PREFIX.depositProductSchemes,
        "master:deposit-scheme-charges:*",
      ],
    },
  );
}

function chargesQueryKey(query: DepositSchemeChargeListQuery): string {
  const params = new URLSearchParams();
  if (query.page != null) params.set("page", String(query.page));
  if (query.perPage != null) params.set("per_page", String(query.perPage));
  if (query.id != null) params.set("id", String(query.id));
  if (query.schemeId != null) params.set("scheme_id", String(query.schemeId));
  if (query.chargesId != null) params.set("charges_id", String(query.chargesId));
  if (query.isActive != null) params.set("is_active", String(query.isActive));
  if (query.includeDetails) params.set("include_details", "1");
  return params.toString() || "default";
}

export async function fetchDepositSchemeCharges(
  query: DepositSchemeChargeListQuery = {},
  signal?: AbortSignal,
): Promise<DepositSchemeChargeListResult> {
  const qs = chargesQueryKey(query);
  return bffGet<DepositSchemeChargeListResult>(
    `${endpoints.bff.depositSchemeCharges}${qs === "default" ? "" : `?${qs}`}`,
    {
      signal,
      dedupeKey: `master:deposit-scheme-charges:${qs}`,
      ttlMs: 0,
      scope: "master",
    },
  );
}

export async function saveDepositSchemeCharge(
  input: DepositSchemeChargeSaveInput,
): Promise<DepositSchemeChargeAssignResult> {
  return bffMutate<DepositSchemeChargeAssignResult>(
    endpoints.bff.depositSchemeCharges,
    {
      action: input.mode === "edit" ? "update" : "create",
      schemeId: input.schemeId,
      chargesIds: input.chargesIds,
    },
    { invalidateKeys: ["master:deposit-scheme-charges:*"] },
  );
}

export async function toggleDepositSchemeChargeStatus(
  id: number,
  isActive: boolean,
): Promise<DepositSchemeCharge> {
  return bffMutate<DepositSchemeCharge>(
    endpoints.bff.depositSchemeCharges,
    {
      action: "status",
      id,
      isActive,
    },
    { invalidateKeys: ["master:deposit-scheme-charges:*"] },
  );
}

