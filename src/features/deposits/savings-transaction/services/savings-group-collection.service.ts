import "server-only";
import { requireSavingsTransactionWrites } from "@/lib/api/verified-financial-writes";

import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { financeApprovalEndpoints } from "@/lib/api/finance-approval-endpoints";
import { ApiError } from "@/lib/api/errors";
import { requireAuthSession } from "@/lib/auth/bff-scope";
import { clearAuthSession } from "@/lib/auth/session";
import { isoDateToApi } from "@/lib/date-format";
import {
  mapGroupCollectionBatch,
  mapGroupCollectionBatchSummary,
  mapGroupCollectionInput,
  mapGroupCollectionMembers,
} from "../mappers/savings-group-collection.mapper";
import {
  groupCollectionBatchDecisionSchema,
  groupCollectionBatchDto,
  groupCollectionBatchListDto,
  groupCollectionBatchListQuerySchema,
  groupCollectionInputSchema,
  groupCollectionMembersDto,
} from "../schemas/savings-group-collection.schema";
import type { GroupCollectionBatchList } from "../types/savings-group-collection.types";

const paths = endpoints.savingsTransaction;

async function withToken<T>(run: (token: string) => Promise<T>) {
  const { token } = await requireAuthSession();
  try {
    return await run(token);
  } catch (error) {
    if (error instanceof ApiError && error.isUnauthorized) await clearAuthSession();
    throw error;
  }
}

function unexpected(): never {
  throw new ApiError({ status: 502, code: "SERVER", message: "Unexpected savings group collection response" });
}

export async function listGroupCollectionMembers(groupId: number, signal?: AbortSignal) {
  const response = await withToken((accessToken) => api.get<unknown>(paths.groupMembers, {
    accessToken, signal, searchParams: { group_id: groupId },
  }));
  const parsed = groupCollectionMembersDto.safeParse(response);
  if (!parsed.success || parsed.data.group_id !== groupId) return unexpected();
  return mapGroupCollectionMembers(parsed.data);
}

async function fetchBatchDetail(endpoint: string, batchId: number, signal?: AbortSignal) {
  const response = await withToken((accessToken) => api.get<unknown>(endpoint, {
    accessToken, signal, searchParams: { batch_id: batchId },
  }));
  const parsed = groupCollectionBatchDto.safeParse(response);
  if (!parsed.success || parsed.data.batch_id !== batchId) return unexpected();
  return mapGroupCollectionBatch(parsed.data);
}

export async function getGroupCollectionBatch(batchId: number, signal?: AbortSignal) {
  return fetchBatchDetail(paths.groupBatch, batchId, signal);
}

export async function getGroupCollectionBatchByRequestId(requestId: string, signal?: AbortSignal) {
  const id = z.uuid().safeParse(requestId);
  if (!id.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Supply a valid request ID." });
  const response = await withToken((accessToken) => api.get<unknown>(paths.groupBatch, {
    accessToken, signal, searchParams: { request_id: id.data.toLowerCase() },
  }));
  const parsed = groupCollectionBatchDto.safeParse(response);
  if (!parsed.success) return unexpected();
  return mapGroupCollectionBatch(parsed.data);
}

/** Laravel: GET /api/ApprovalDepositBatchDetails */
export async function getDepositApprovalBatchDetails(batchId: number, signal?: AbortSignal) {
  return fetchBatchDetail(financeApprovalEndpoints.depositBatchDetails, batchId, signal);
}

async function postBatchDecision(endpoint: string, body: unknown) {
  await requireSavingsTransactionWrites();
  const raw =
    body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  const normalized = raw
    ? {
        batchId: raw.batchId ?? raw.batch_id,
        approve: raw.approve,
        remarks: raw.remarks,
      }
    : null;
  const parsed = groupCollectionBatchDecisionSchema.safeParse(normalized);
  if (!parsed.success) {
    throw new ApiError({
      status: 422,
      code: "VALIDATION",
      message: parsed.error.issues[0]?.message || "Invalid batch decision",
      details: parsed.error.flatten(),
    });
  }
  const { batchId, approve, remarks } = parsed.data;
  const payload: Record<string, unknown> = { batch_id: batchId, approve };
  if (remarks) payload.remarks = remarks;
  const response = await withToken((accessToken) =>
    api.post<unknown>(endpoint, payload, { accessToken, expectEnvelope: false }),
  );
  const saved = z
    .object({
      success: z.literal(true),
      message: z.string(),
      data: groupCollectionBatchDto,
    })
    .safeParse(response);
  if (!saved.success || saved.data.data.batch_id !== batchId) return unexpected();
  return { batch: mapGroupCollectionBatch(saved.data.data), message: saved.data.message };
}

/** Laravel: POST /api/SavingsGroupCollectionBatchApprove */
export async function approveGroupCollectionBatch(body: unknown) {
  return postBatchDecision(paths.groupBatchApprove, body);
}

/** Laravel: POST /api/ApprovalDepositBatchAction */
export async function approveDepositApprovalBatch(body: unknown) {
  return postBatchDecision(financeApprovalEndpoints.depositBatchAction, body);
}

/** Laravel: GET /api/SavingsGroupCollectionBatchList */
export async function listGroupCollectionBatches(input: unknown, signal?: AbortSignal): Promise<GroupCollectionBatchList> {
  const parsed = groupCollectionBatchListQuerySchema.safeParse(input);
  if (!parsed.success) {
    throw new ApiError({
      status: 422,
      code: "VALIDATION",
      message: "Invalid savings group batch filters",
      details: parsed.error.flatten(),
    });
  }
  const query = parsed.data;
  const page = query.page ?? 1;
  const perPage = query.per_page ?? 50;
  const response = await withToken((accessToken) => api.get<unknown>(paths.groupBatchList, {
    accessToken,
    expectEnvelope: false,
    signal,
    searchParams: {
      ...query,
      from_date: query.from_date ? (isoDateToApi(query.from_date) ?? query.from_date) : undefined,
      to_date: query.to_date ? (isoDateToApi(query.to_date) ?? query.to_date) : undefined,
      page,
      per_page: perPage,
    },
  }));
  const result = groupCollectionBatchListDto.safeParse(response);
  if (!result.success || result.data.data.some((row) =>
    (query.group_id != null && row.group_id !== query.group_id) ||
    (query.trans_type_cd != null && row.trans_type_cd !== query.trans_type_cd)
  )) {
    throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Unexpected savings group batch list response" });
  }

  const { data, meta } = result.data;
  const currentPage = meta.page ?? page;
  const size = meta.per_page ?? perPage;
  const lastPage = Math.max(1, meta.last_page ?? Math.ceil(meta.total / size));
  return {
    items: data.map(mapGroupCollectionBatchSummary),
    meta: {
      total: meta.total,
      page: currentPage,
      perPage: size,
      lastPage,
      hasMore: meta.has_more == null ? currentPage < lastPage : Boolean(meta.has_more),
    },
  };
}

export async function submitGroupCollectionBatch(body: unknown, signal?: AbortSignal) {
  await requireSavingsTransactionWrites(signal);
  signal?.throwIfAborted();
  const parsed = groupCollectionInputSchema.safeParse(body);
  if (!parsed.success) {
    throw new ApiError({
      status: 422,
      code: "VALIDATION",
      message: "Invalid group savings batch",
      details: Object.fromEntries(parsed.error.issues.map((issue) => [issue.path.join("."), [issue.message]])),
    });
  }
  const input = parsed.data;
  const path = input.transactionType === 1 ? paths.groupDeposit : paths.groupWithdrawal;
  const payload = mapGroupCollectionInput(input);
  const receipt = z.object({ success: z.literal(true), message: z.string(), data: groupCollectionBatchDto });
  const requested = new Map(input.items.map((item) => [item.memberId, item]));
  function confirm(response: unknown) {
    const saved = receipt.safeParse(response);
    if (!saved.success) return null;
    const batch = mapGroupCollectionBatch(saved.data.data);
    if (batch.groupId !== input.groupId || batch.transactionType !== input.transactionType ||
        batch.items.length !== requested.size ||
        new Set(batch.items.map((item) => item.memberId)).size !== requested.size ||
        batch.items.some((item) => {
          const original = requested.get(item.memberId);
          return !original || original.accountId !== item.accountId || Number(original.amount) !== item.amount;
        })) return null;
    return { batch, message: saved.data.message };
  }

  const requestId = input.requestId.toLowerCase();
  try {
    const response = await withToken((accessToken) => api.post<unknown>(path, payload, { accessToken, expectEnvelope: false, signal }));
    const result = confirm(response);
    if (result) return result;
    console.warn("Savings group submission returned an invalid receipt", { requestId });
  } catch (error) {
    if (signal?.aborted || !(error instanceof ApiError) ||
        (error.code !== "NETWORK" && error.code !== "TIMEOUT" && error.status < 500)) throw error;
    console.warn("Savings group submission response failed", { requestId, status: error.status, code: error.code });
  }

  for (const waitMs of [0, 500]) {
    if (waitMs) await delay(waitMs, undefined, { signal });
    signal?.throwIfAborted();
    try {
      const response = await withToken((accessToken) => api.get<unknown>(paths.groupBatch, {
        accessToken, expectEnvelope: false, signal, timeoutMs: 4000, searchParams: { request_id: requestId },
      }));
      const result = confirm(response);
      if (result) return { ...result, message: "Savings collection batch saved" };
      console.warn("Savings group confirmation returned an invalid receipt", { requestId });
      break;
    } catch (error) {
      if (signal?.aborted) throw error;
      if (!(error instanceof ApiError)) throw error;
      console.warn("Savings group confirmation request failed", { requestId, status: error.status, code: error.code });
      if (error.status !== 404 && error.code !== "NETWORK" && error.code !== "TIMEOUT" && error.status < 500) break;
    }
  }
  throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Savings batch outcome could not be confirmed. Retry the same batch with its original request ID." });
}
