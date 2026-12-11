/**
 * Browser-safe Account Ledger helpers — BFF only.
 */

import { endpoints } from "@/lib/api/endpoints";
import {
  bffGet,
  bffMutate,
  MASTER_CACHE_PREFIX,
} from "@/lib/client";
import type {
  AcctLedger,
  AcctLedgerCreateInput,
  AcctLedgerListQuery,
  AcctLedgerListResult,
  AcctLedgerUpdateInput,
} from "@/features/master/acct-ledger/types/acct-ledger.types";

export type AcctLedgerClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

export function isAcctLedgerClientError(
  value: unknown,
): value is AcctLedgerClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as AcctLedgerClientError).message === "string"
  );
}

function listQueryKey(query: AcctLedgerListQuery): string {
  const params = new URLSearchParams();
  if (query.page != null) params.set("page", String(query.page));
  if (query.perPage != null) params.set("per_page", String(query.perPage));
  if (query.ledgerId != null) params.set("ledger_id", String(query.ledgerId));
  if (query.mainhdId != null) params.set("mainhd_id", String(query.mainhdId));
  if (query.keyword) params.set("keyword", query.keyword);
  if (query.ledgerType) params.set("ledger_type", query.ledgerType);
  if (query.categName) params.set("categ_name", query.categName);
  if (query.categId != null) params.set("categ_id", String(query.categId));
  if (query.isActive != null) params.set("is_active", String(query.isActive));
  return params.toString() || "default";
}

export async function fetchAcctLedgerList(
  query: AcctLedgerListQuery = {},
  signal?: AbortSignal,
): Promise<AcctLedgerListResult> {
  const qs = listQueryKey(query);
  return bffGet<AcctLedgerListResult>(
    `${endpoints.bff.acctLedger}${qs === "default" ? "" : `?${qs}`}`,
    {
      signal,
      dedupeKey: `master:acct-ledger:${qs}`,
      ttlMs: 0,
      scope: "master",
    },
  );
}

export async function createAcctLedger(
  input: AcctLedgerCreateInput,
): Promise<AcctLedger> {
  return bffMutate<AcctLedger>(
    endpoints.bff.acctLedger,
    { action: "create", ...input },
    { invalidateKeys: [MASTER_CACHE_PREFIX.acctLedger] },
  );
}

export async function updateAcctLedger(
  input: AcctLedgerUpdateInput,
): Promise<AcctLedger> {
  return bffMutate<AcctLedger>(
    endpoints.bff.acctLedger,
    { action: "update", ...input },
    { invalidateKeys: [MASTER_CACHE_PREFIX.acctLedger] },
  );
}
