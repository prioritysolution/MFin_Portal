import { endpoints } from "@/lib/api/endpoints";
import { bffGet, bffMutate } from "@/lib/client";
import { clearDedupe, dedupeRequest } from "@/lib/client/request-dedupe";
import { LOAN_FEE_READ_KEYS } from "@/features/los/utils/loan-fees";
import type { GroupCollectionBatch, GroupCollectionBatchDecisionInput, GroupCollectionBatchList, GroupCollectionBatchListQuery, GroupCollectionInput, GroupCollectionMember } from "../types/savings-group-collection.types";
import type {
  SavingsAccountBalance,
  SavingsCustomerListResult,
  SavingsTransaction,
  SavingsTransactionAddInput,
  SavingsTransactionApproveInput,
  SavingsTransactionListQuery,
  SavingsTransactionListResult,
  SavingsTransactionResult,
} from "../types/savings-transaction.types";

export type SavingsTransactionClientError = {
  status: number;
  message: string;
  details?: unknown;
};

type Envelope<T> = {
  success?: boolean;
  message?: string;
  data?: T;
  errors?: unknown;
};

async function readEnvelope<T>(response: Response): Promise<Envelope<T>> {
  let payload: Envelope<T> = {};
  try {
    payload = (await response.json()) as Envelope<T>;
  } catch {
    payload = {};
  }
  if (!response.ok || payload?.success !== true) {
    const error: SavingsTransactionClientError = {
      status: response.status || 500,
      message: payload?.message || `Request failed (${response.status})`,
      details: payload?.errors,
    };
    throw error;
  }
  return payload;
}

async function groupCollectionRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    credentials: "same-origin",
    cache: "no-store",
    ...init,
    headers: { Accept: "application/json", ...init?.headers },
  });
  const envelope = await readEnvelope<T>(response);
  if (envelope.data == null) {
    throw { status: 502, message: "Savings group collection response was incomplete" };
  }
  return envelope.data;
}

export function fetchGroupCollectionMembers(groupId: number, signal?: AbortSignal) {
  const url = `${endpoints.bff.savingsGroupCollection}?group_id=${groupId}`;
  return dedupeRequest(
    `deposits:savings-group-members:${groupId}`,
    (upstreamSignal) =>
      groupCollectionRequest<GroupCollectionMember[]>(url, {
        signal: upstreamSignal,
      }),
    { signal, ttlMs: 0, scope: "auth" },
  );
}

export function fetchGroupCollectionBatch(batchId: number, signal?: AbortSignal) {
  const url = `${endpoints.bff.savingsGroupCollection}?batch_id=${batchId}`;
  return dedupeRequest(
    `deposits:savings-group-batch:${batchId}`,
    (upstreamSignal) =>
      groupCollectionRequest<GroupCollectionBatch>(url, {
        signal: upstreamSignal,
      }),
    { signal, ttlMs: 0, scope: "auth" },
  );
}

export function fetchGroupCollectionBatchByRequestId(requestId: string, signal?: AbortSignal) {
  const query = new URLSearchParams({ request_id: requestId });
  return bffGet<GroupCollectionBatch>(`${endpoints.bff.savingsGroupCollection}?${query}`, {
    signal, dedupeKey: `deposits:savings-group-batch-request:${requestId}`, ttlMs: 0, scope: "auth",
  });
}

export function fetchGroupCollectionBatches(query: GroupCollectionBatchListQuery, signal?: AbortSignal) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries({
    group_id: query.groupId,
    trans_type_cd: query.transactionType,
    keyword: query.keyword,
    from_date: query.fromDate,
    to_date: query.toDate,
    page: query.page,
    per_page: query.perPage,
  })) {
    if (value != null && value !== "") params.set(key, String(value));
  }
  const qs = params.toString();
  const url = `${endpoints.bff.savingsGroupCollection}/batches?${qs}`;
  return dedupeRequest(
    `deposits:savings-group-batches:${qs}`,
    (upstreamSignal) =>
      groupCollectionRequest<GroupCollectionBatchList>(url, {
        signal: upstreamSignal,
      }),
    { signal, ttlMs: 0, scope: "auth" },
  );
}

export async function postGroupCollectionBatch(input: GroupCollectionInput) {
  const result = await bffMutate<{ batch: GroupCollectionBatch; message: string }>(
    endpoints.bff.savingsGroupCollection,
    input,
    {
      // Allow the BFF to finish its upstream timeout and request-ID confirmation.
      timeoutMs: 50_000,
      invalidateKeys: [
        `deposits:savings-group-members:${input.groupId}`,
        "deposits:savings-group-batches:*",
        "deposits:savings-transactions:*",
      ],
    },
  );
  if (!result?.batch) {
    throw { status: 502, message: "Savings group collection response was incomplete" };
  }
  return result;
}

export function approveGroupCollectionBatch(input: GroupCollectionBatchDecisionInput) {
  return groupCollectionRequest<{ batch: GroupCollectionBatch; message: string }>(
    endpoints.bff.savingsGroupCollectionBatchApprove,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        batch_id: input.batchId,
        approve: input.approve,
        ...(input.remarks ? { remarks: input.remarks } : {}),
      }),
    },
  );
}

export function isSavingsTransactionClientError(
  value: unknown,
): value is SavingsTransactionClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "message" in value &&
    typeof (value as SavingsTransactionClientError).message === "string"
  );
}

function queryString(query: SavingsTransactionListQuery): string {
  const params = new URLSearchParams();
  if (query.page != null) params.set("page", String(query.page));
  if (query.perPage != null) params.set("per_page", String(query.perPage));
  if (query.transId != null) params.set("trans_id", String(query.transId));
  if (query.accountId != null) params.set("account_id", String(query.accountId));
  if (query.memberId != null) params.set("member_id", String(query.memberId));
  if (query.groupId != null) params.set("group_id", String(query.groupId));
  if (query.collectionGroupId != null) params.set("collection_group_id", String(query.collectionGroupId));
  if (query.branchId != null) params.set("branch_id", String(query.branchId));
  if (query.foId != null) params.set("fo_id", String(query.foId));
  if (query.transTypeCd != null) params.set("trans_type_cd", String(query.transTypeCd));
  if (query.transMode) params.set("trans_mode", query.transMode);
  if (query.statusCd != null) params.set("status_cd", String(query.statusCd));
  if (query.fromDate) params.set("from_date", query.fromDate);
  if (query.toDate) params.set("to_date", query.toDate);
  if (query.search) params.set("search", query.search);
  if (query.depositTypeCd != null) {
    params.set("deposit_type_cd", String(query.depositTypeCd));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

export async function fetchSavingsTransactions(
  query: SavingsTransactionListQuery = {},
  signal?: AbortSignal,
): Promise<SavingsTransactionListResult> {
  const qs = queryString(query);
  const load = async (requestSignal?: AbortSignal) => {
    const response = await fetch(
      `${endpoints.bff.savingsTransactions}${qs}`,
      {
        method: "GET",
        headers: { Accept: "application/json" },
        credentials: "same-origin",
        cache: "no-store",
        signal: requestSignal,
      },
    );
    const payload = await readEnvelope<SavingsTransactionListResult>(response);
    return payload.data ?? { items: [], meta: null };
  };
  return dedupeRequest(
    `deposits:savings-transactions:${qs}`,
    (upstreamSignal) => load(upstreamSignal),
    { signal, ttlMs: 0, scope: "auth" },
  );
}

export async function addSavingsTransaction(
  input: SavingsTransactionAddInput,
): Promise<SavingsTransactionResult> {
  const item = await bffMutate<SavingsTransaction>(endpoints.bff.savingsTransactions, { action: "add", ...input }, { invalidateKeys: ["deposits:savings-transactions:*", "deposits:accounts:*", "deposits:savings-balance:*"] });
  if (!item) throw { status: 502, message: "Transaction result could not be confirmed" };
  return { item, message: "" };
}

export async function fetchSavingsCustomers(query: {
  keyword?: string;
  exactAccountNo?: string;
  page?: number;
  perPage?: number;
} = {}, signal?: AbortSignal): Promise<SavingsCustomerListResult> {
  const params = new URLSearchParams();
  if (query.keyword) params.set("keyword", query.keyword);
  if (query.exactAccountNo) params.set("exact_account_no", query.exactAccountNo);
  if (query.page != null) params.set("page", String(query.page));
  params.set("per_page", String(query.perPage ?? 20));
  const text = params.toString();
  return dedupeRequest(
    `deposits:savings-customers:${text}`,
    async (upstreamSignal) => {
      const response = await fetch(
        `${endpoints.bff.savingsTransactionCustomers}${text ? `?${text}` : ""}`,
        {
          method: "GET",
          headers: { Accept: "application/json" },
          credentials: "same-origin",
          cache: "no-store",
          signal: upstreamSignal,
        },
      );
      const payload = await readEnvelope<SavingsCustomerListResult>(response);
      return payload.data ?? { items: [], meta: null };
    },
    { signal, ttlMs: 0, scope: "auth" },
  );
}

export async function fetchSavingsAccountBalance(
  accountId: number,
  signal?: AbortSignal,
  savingsOnly = false,
): Promise<SavingsAccountBalance> {
  const params = new URLSearchParams({ account_id: String(accountId) });
  if (savingsOnly) params.set("savings_only", "1");
  const response = await fetch(
    `${endpoints.bff.savingsTransactionBalance}?${params.toString()}`,
    {
      method: "GET",
      headers: { Accept: "application/json" },
      credentials: "same-origin",
      signal,
    },
  );
  const payload = await readEnvelope<SavingsAccountBalance>(response);
  if (!payload.data) {
    throw { status: 500, message: payload.message || "Balance could not be loaded" };
  }
  return payload.data;
}

export async function postMissingVouchers(accountId: number): Promise<{ message: string; warnings: string[] }> {
  const response = await fetch(endpoints.bff.savingsTransactionVouchers, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ accountId }),
  });
  const payload = await readEnvelope<{ message: string; warnings: string[] }>(response);
  return payload.data ?? { message: payload.message || "Vouchers posted", warnings: [] };
}

export async function approveSavingsTransaction(
  input: SavingsTransactionApproveInput,
): Promise<SavingsTransactionResult> {
  const response = await fetch(endpoints.bff.savingsTransactions, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({ action: "approve", ...input }),
  });
  const payload = await readEnvelope<SavingsTransaction>(response);
  if (!payload.data) {
    throw { status: 500, message: payload.message || "Transaction could not be updated" };
  }
  LOAN_FEE_READ_KEYS.forEach(clearDedupe);
  return { item: payload.data, message: payload.message || "" };
}
