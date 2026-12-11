/**
 * Browser-safe Loan Schemes helpers — BFF only.
 */

import { endpoints } from "@/lib/api/endpoints";
import {
  bffGet,
  bffMutate,
  MASTER_CACHE_PREFIX,
  MASTER_CACHE_TTL,
} from "@/lib/client";
import type {
  LoanSchemeCharge,
  LoanSchemeChargeAssignResult,
  LoanSchemeChargeListQuery,
  LoanSchemeChargeListResult,
  LoanSchemeChargeSaveInput,
  LoanSchemeListQuery,
  LoanSchemeListResult,
  LoanSchemeSetup,
  LoanSchemeSetupSaveInput,
} from "../types/loan-schemes.types";

export type LoanSchemesClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

export function isLoanSchemesClientError(
  value: unknown,
): value is LoanSchemesClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as LoanSchemesClientError).message === "string"
  );
}

function listQueryKey(query: LoanSchemeListQuery): string {
  const params = new URLSearchParams();
  if (query.page != null) params.set("page", String(query.page));
  if (query.perPage != null) params.set("per_page", String(query.perPage));
  if (query.schemeId != null) params.set("scheme_id", String(query.schemeId));
  if (query.search) params.set("search", query.search);
  if (query.productTypeCd != null) {
    params.set("product_type_cd", String(query.productTypeCd));
  }
  if (query.repayTypeCd != null) {
    params.set("repay_type_cd", String(query.repayTypeCd));
  }
  if (query.isActive != null) params.set("is_active", String(query.isActive));
  return params.toString() || "default";
}

export async function fetchLoanSchemeSetups(
  query: LoanSchemeListQuery = {},
  signal?: AbortSignal,
): Promise<LoanSchemeListResult> {
  const qs = listQueryKey(query);
  return bffGet<LoanSchemeListResult>(
    `${endpoints.bff.loanSchemes}${qs === "default" ? "" : `?${qs}`}`,
    {
      signal,
      dedupeKey: `master:loan-schemes:${qs}`,
      ttlMs: MASTER_CACHE_TTL.loanSchemes,
      scope: "master",
      clone: true,
    },
  );
}

export async function getAllLoanSchemeSetups(): Promise<
  { id: number; schemeName: string }[]
> {
  const items: { id: number; schemeName: string }[] = [];
  let page = 1;
  let lastPage = 1;
  do {
    const result = await fetchLoanSchemeSetups({
      page,
      perPage: 200,
      isActive: 1,
    });
    for (const scheme of result.items) {
      items.push({ id: scheme.id, schemeName: scheme.schemeName });
    }
    if (!result.meta && result.items.length === 200) throw new Error("Scheme pagination is missing");
    lastPage = result.meta?.lastPage ?? 1;
    page += 1;
  } while (page <= lastPage);
  return items;
}

export async function saveLoanSchemeSetup(
  input: LoanSchemeSetupSaveInput,
): Promise<LoanSchemeSetup> {
  const isUpdate = Boolean(input.schemeId);
  return bffMutate<LoanSchemeSetup>(
    endpoints.bff.loanSchemes,
    {
      action: isUpdate ? "update" : "create",
      ...input,
    },
    {
      invalidateKeys: [
        MASTER_CACHE_PREFIX.loanSchemes,
        MASTER_CACHE_PREFIX.loanSchemeCharges,
      ],
    },
  );
}

export async function toggleLoanSchemeStatus(
  schemeId: number,
  isActive: boolean,
): Promise<LoanSchemeSetup> {
  return bffMutate<LoanSchemeSetup>(
    endpoints.bff.loanSchemes,
    {
      action: "status",
      schemeId,
      isActive,
    },
    {
      invalidateKeys: [
        MASTER_CACHE_PREFIX.loanSchemes,
        MASTER_CACHE_PREFIX.loanSchemeCharges,
      ],
    },
  );
}

function chargesQueryKey(query: LoanSchemeChargeListQuery): string {
  const params = new URLSearchParams();
  if (query.page != null) params.set("page", String(query.page));
  if (query.perPage != null) params.set("per_page", String(query.perPage));
  if (query.id != null) params.set("id", String(query.id));
  if (query.schemeId != null) params.set("scheme_id", String(query.schemeId));
  if (query.chargeId != null) params.set("charge_id", String(query.chargeId));
  if (query.isActive != null) params.set("is_active", String(query.isActive));
  return params.toString() || "default";
}

export async function fetchLoanSchemeCharges(
  query: LoanSchemeChargeListQuery = {},
  signal?: AbortSignal,
): Promise<LoanSchemeChargeListResult> {
  const qs = chargesQueryKey(query);
  return bffGet<LoanSchemeChargeListResult>(
    `${endpoints.bff.loanSchemeCharges}${qs === "default" ? "" : `?${qs}`}`,
    {
      signal,
      dedupeKey: `master:loan-scheme-charges:${qs}`,
      ttlMs: 0,
      scope: "master",
    },
  );
}

export async function saveLoanSchemeCharge(
  input: LoanSchemeChargeSaveInput,
): Promise<LoanSchemeChargeAssignResult> {
  return bffMutate<LoanSchemeChargeAssignResult>(
    endpoints.bff.loanSchemeCharges,
    {
      action: input.mode === "edit" ? "update" : "create",
      schemeId: input.schemeId,
      chargeIds: input.chargeIds,
    },
    { invalidateKeys: [MASTER_CACHE_PREFIX.loanSchemeCharges] },
  );
}

export async function toggleLoanSchemeChargeStatus(
  id: number,
  isActive: boolean,
): Promise<LoanSchemeCharge> {
  return bffMutate<LoanSchemeCharge>(
    endpoints.bff.loanSchemeCharges,
    {
      action: "status",
      id,
      isActive,
    },
    { invalidateKeys: [MASTER_CACHE_PREFIX.loanSchemeCharges] },
  );
}
