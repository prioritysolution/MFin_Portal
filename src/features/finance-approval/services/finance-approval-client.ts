import { financeApprovalBffPath } from "@/lib/api/finance-approval-endpoints";
import { bffGet, clearDedupe } from "@/lib/client";
import { LOAN_FEE_READ_KEYS } from "@/features/los/utils/loan-fees";
import { mapFinanceApprovalItem, mapFinanceApprovalMeta } from "../mappers/finance-approval.mapper";
import { mapVoucherApprovalDetails } from "../mappers/voucher-approval.mapper";
import {
  approvalQueuePaginationSchema,
  financeApprovalItemDtoSchema,
  financeApprovalMetaDtoSchema,
} from "../schemas/finance-approval.schema";
import { isVoucherApprovalPage } from "../types/finance-approval.types";
import type {
  GroupCollectionBatch,
  GroupCollectionBatchDecisionInput,
} from "@/features/deposits/savings-transaction/types/savings-group-collection.types";
import type {
  FinanceApprovalActionResult,
  FinanceApprovalListQuery,
  FinanceApprovalListResult,
  FinanceApprovalPage,
  VoucherApprovalPage,
} from "../types/finance-approval.types";

export type FinanceApprovalClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

type Envelope<T> = {
  success?: boolean;
  message?: string;
  data?: T;
  code?: string;
  errors?: unknown;
  meta?: unknown;
};

export async function readApprovalEnvelope<T>(response: Response): Promise<Envelope<T>> {
  let payload: Envelope<T> = {};
  try {
    payload = ((await response.json()) as Envelope<T> | null) ?? {};
  } catch {
    payload = {};
  }
  if (!response.ok || payload.success !== true) {
    throw {
      status: response.status || 500,
      message: typeof payload.message === "string" && payload.message.trim()
        ? payload.message
        : `Request failed (${response.status})`,
      code: payload.code,
      details: payload.errors,
    } satisfies FinanceApprovalClientError;
  }
  return payload;
}

export function isFinanceApprovalClientError(
  value: unknown,
): value is FinanceApprovalClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    typeof value.status === "number" &&
    "message" in value &&
    typeof value.message === "string"
  );
}

export async function readApprovalData<T>(response: Response): Promise<T> {
  const payload = await readApprovalEnvelope<T>(response);
  if (payload.data === undefined) throw new Error("Approval response did not contain data");
  return payload.data;
}

export async function readApprovalList<T>(response: Response) {
  const { data, meta } = await readApprovalEnvelope<T[]>(response);
  const pagination = approvalQueuePaginationSchema.safeParse(meta);
  if (!Array.isArray(data) || !pagination.success) throw new Error("Unexpected approval queue response");
  return { items: data, meta: pagination.data };
}

function withQuery(query: FinanceApprovalListQuery, page: FinanceApprovalPage): string {
  const params = new URLSearchParams();
  const values: Record<string, string | number | undefined> = {
    item_type: query.itemType,
    branch_id: query.branchId,
    keyword: query.keyword,
    exclude_batched: page === "deposit" && query.excludeBatched ? 1 : undefined,
    page: query.page,
    per_page: query.perPage,
  };
  for (const [key, value] of Object.entries(values)) {
    if (value != null && value !== "") params.set(key, String(value));
  }
  const text = params.toString();
  const url = `${financeApprovalBffPath}/${page}`;
  return text ? `${url}?${text}` : url;
}

export async function fetchFinanceApprovals(
  query: FinanceApprovalListQuery,
  page: FinanceApprovalPage,
): Promise<FinanceApprovalListResult> {
  const response = await fetch(withQuery(query, page), {
    method: "GET",
    headers: { Accept: "application/json" },
    credentials: "same-origin",
    cache: "no-store",
  });
  const { items, meta } = await readApprovalList<unknown>(response);
  const pagination = items.length === 0 && meta.total === 0
    ? { page: query.page ?? 1, per_page: query.perPage ?? 50, last_page: 1, ...meta }
    : meta;
  const parsedMeta = financeApprovalMetaDtoSchema.safeParse(pagination);
  if (!parsedMeta.success) throw new Error("Unexpected approval pagination response");
  return {
    items: items.map((row) => {
      const parsed = financeApprovalItemDtoSchema.safeParse(row);
      if (!parsed.success) throw new Error("Unexpected approval queue row");
      return mapFinanceApprovalItem(parsed.data);
    }),
    meta: mapFinanceApprovalMeta(parsedMeta.data),
  };
}

export async function submitFinanceApprovalAction(
  input: { itemType: string; recordId: number; approve: boolean; remarks?: string },
  page: FinanceApprovalPage,
): Promise<FinanceApprovalActionResult> {
  const { recordId, approve, itemType, remarks } = input;
  const decision = { record_id: recordId, approve };
  const body = isVoucherApprovalPage(page)
    ? { ...decision, ...(remarks ? { remarks } : {}) }
    : { ...decision, item_type: itemType, remarks: remarks || null };
  const response = await fetch(`${financeApprovalBffPath}/${page}/action`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(body),
  });
  const payload = await readApprovalEnvelope<unknown>(response);
  if (itemType === "savings_transaction") {
    LOAN_FEE_READ_KEYS.forEach(clearDedupe);
  }
  return {
    message: payload.message || "Finance approval updated successfully",
    data: payload.data,
  };
}

export async function fetchVoucherApprovalDetails(page: VoucherApprovalPage, recordId: number, signal: AbortSignal) {
  const response = await fetch(`${financeApprovalBffPath}/${page}/details?record_id=${recordId}`, { cache: "no-store", signal });
  return mapVoucherApprovalDetails(await readApprovalData<unknown>(response));
}

export async function fetchDepositBatchDetails(
  batchId: number,
  signal?: AbortSignal,
): Promise<GroupCollectionBatch> {
  const url = `${financeApprovalBffPath}/deposit/batch/details?batch_id=${batchId}`;
  const batch = await bffGet<GroupCollectionBatch>(url, {
    signal,
    dedupeKey: `approval:deposit-batch:${batchId}`,
    scope: "auth",
  });
  if (!batch) throw new Error("Approval batch details returned no data");
  return batch;
}

export async function submitDepositBatchAction(
  input: GroupCollectionBatchDecisionInput,
): Promise<{ message: string; data: GroupCollectionBatch }> {
  const response = await fetch(`${financeApprovalBffPath}/deposit/batch/action`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify({
      batch_id: input.batchId,
      approve: input.approve,
      ...(input.remarks ? { remarks: input.remarks } : {}),
    }),
  });
  const payload = await readApprovalEnvelope<GroupCollectionBatch>(response);
  if (!payload.data) throw new Error("Approval batch action returned no data");
  clearDedupe(`approval:deposit-batch:${input.batchId}`);
  clearDedupe(`deposits:savings-group-batch:${input.batchId}`);
  clearDedupe("deposits:savings-group-batches:*");
  return {
    message: payload.message || "Group deposit batch updated successfully",
    data: payload.data,
  };
}
