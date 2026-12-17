/**
 * Browser-safe charge setup helpers — BFF only.
 */

import { endpoints } from "@/lib/api/endpoints";
import {
  bffGet,
  bffMutate,
  buildBffSearchParams,
  isBffClientError,
} from "@/lib/client";
import type {
  ChargeKind,
  ChargeSetup,
  ChargeSetupListQuery,
  ChargeSetupListResult,
  ChargeSetupSaveInput,
} from "../types/charges-setup.types";

export type ChargesSetupClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

const CHARGES_INVALIDATION_KEYS = ["master:charges-setup:*"];

function bffPath(kind: ChargeKind): string {
  return kind === "deposit"
    ? endpoints.bff.depositCharges
    : endpoints.bff.loanCharges;
}

function toClientError(error: unknown): ChargesSetupClientError {
  if (isBffClientError(error)) {
    return {
      status: error.status,
      message: error.message,
      code: error.code,
      details: error.details,
    };
  }
  if (isChargesSetupClientError(error)) {
    return error;
  }
  return {
    status: 500,
    message: error instanceof Error ? error.message : "Request failed",
    code: "UNEXPECTED",
  };
}

export function isChargesSetupClientError(
  value: unknown,
): value is ChargesSetupClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as ChargesSetupClientError).status === "number" &&
    typeof (value as ChargesSetupClientError).message === "string"
  );
}

export async function fetchChargeSetups(
  kind: ChargeKind,
  query: ChargeSetupListQuery = {},
  signal?: AbortSignal,
): Promise<ChargeSetupListResult> {
  const duringKey =
    kind === "deposit" ? "charges_during_cd" : "deduct_during_cd";
  const qs = buildBffSearchParams({
    page: query.page,
    per_page: query.perPage,
    charge_id: query.chargeId,
    keyword: query.search,
    figure_cd: query.figureCd,
    [duringKey]: query.duringCd,
    is_refundable:
      kind === "loan" && query.isRefundable != null
        ? query.isRefundable
          ? 1
          : 0
        : undefined,
    is_active: query.isActive,
  }).toString();

  const url = qs ? `${bffPath(kind)}?${qs}` : bffPath(kind);

  try {
    return await bffGet<ChargeSetupListResult>(url, {
      dedupeKey: `master:charges-setup:${kind}:${qs || "default"}`,
      ttlMs: 0,
      scope: "master",
      clone: true,
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw toClientError(error);
  }
}

export async function saveChargeSetup(
  kind: ChargeKind,
  input: ChargeSetupSaveInput,
): Promise<ChargeSetup> {
  try {
    return await bffMutate<ChargeSetup>(
      bffPath(kind),
      {
        action: input.chargeId ? "update" : "create",
        ...input,
      },
      { invalidateKeys: CHARGES_INVALIDATION_KEYS },
    );
  } catch (error) {
    throw toClientError(error);
  }
}

export async function toggleChargeSetupStatus(
  kind: ChargeKind,
  chargeId: number,
  isActive: boolean,
): Promise<ChargeSetup> {
  try {
    return await bffMutate<ChargeSetup>(
      bffPath(kind),
      {
        action: "status",
        chargeId,
        isActive,
      },
      { invalidateKeys: CHARGES_INVALIDATION_KEYS },
    );
  } catch (error) {
    throw toClientError(error);
  }
}
