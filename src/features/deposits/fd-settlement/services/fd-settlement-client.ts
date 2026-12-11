import { endpoints } from "@/lib/api/endpoints";
import { bffGet, bffMutate } from "@/lib/client";
import type {
  ListResult,
  SettlementAccount,
  SettlementAccountDetail,
  SettlementAccountQuery,
  SettlementActionInput,
  SettlementCalculateInput,
  SettlementQuote,
  SettlementRequest,
  SettlementRequestQuery,
  SettlementSaveInput,
} from "../types/fd-settlement.types";

export type FdSettlementClientError = {
  status: number;
  message: string;
  details?: unknown;
};

export function isFdSettlementClientError(value: unknown): value is FdSettlementClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as FdSettlementClientError).message === "string"
  );
}

function withQuery(path: string, values: Record<string, string | number | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value != null && value !== "") params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `${path}?${text}` : path;
}

function getSettlementData<T>(url: string, signal?: AbortSignal): Promise<T> {
  return bffGet<T>(url, { signal, scope: "auth", dedupeKey: url });
}

export async function fetchSettlementAccounts(
  query: SettlementAccountQuery,
  signal?: AbortSignal,
): Promise<ListResult<SettlementAccount>> {
  return getSettlementData(
    withQuery(endpoints.bff.fdSettlementAccounts, {
      page: query.page,
      per_page: query.perPage,
      scheme: query.scheme,
      section: query.section,
      prod_type_cd: query.productTypeCd,
      scheme_id: query.schemeId,
      cust_type_cd: query.customerTypeCd,
      keyword: query.keyword,
      branch_id: query.branchId,
      status: query.status,
    }),
    signal,
  );
}

export function fetchSettlementAccount(accountId: number, signal?: AbortSignal): Promise<SettlementAccountDetail> {
  return getSettlementData(withQuery(endpoints.bff.fdSettlementAccount, { account_id: accountId }), signal);
}

export function calculateSettlement(input: SettlementCalculateInput, signal?: AbortSignal): Promise<SettlementQuote> {
  return getSettlementData(
    withQuery(endpoints.bff.fdSettlementCalculate, {
      account_id: input.accountId,
      settlement_type: input.settlementType,
      settlement_date: input.settlementDate,
      penalty_rate_override: input.penaltyRateOverride,
    }),
    signal,
  );
}

export async function fetchSettlementRequests(
  query: SettlementRequestQuery,
): Promise<ListResult<SettlementRequest>> {
  return getSettlementData(
    withQuery(endpoints.bff.fdSettlements, {
      page: query.page,
      per_page: query.perPage,
      view: query.view,
      branch_id: query.branchId,
    }),
  );
}

export async function saveSettlement(
  input: SettlementSaveInput,
  document: File | null,
): Promise<{ item: SettlementRequest }> {
  const body = new FormData();
  body.set("payload", JSON.stringify(input));
  if (document) body.set("document", document, document.name);
  return { item: await bffMutate<SettlementRequest>(endpoints.bff.fdSettlements, body) };
}

export async function runSettlementAction(
  input: SettlementActionInput,
): Promise<{ item: SettlementRequest }> {
  return { item: await bffMutate<SettlementRequest>(endpoints.bff.fdSettlementActions, input) };
}
