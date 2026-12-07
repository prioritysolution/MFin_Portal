import "server-only";

import { z } from "zod";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { requireAuthSession } from "@/lib/auth/bff-scope";
import { clearAuthSession } from "@/lib/auth/session";
import {
  mapGroupCollectionBatch,
  mapGroupCollectionInput,
  mapGroupCollectionMembers,
} from "../mappers/savings-group-collection.mapper";
import {
  groupCollectionBatchDto,
  groupCollectionInputSchema,
  groupCollectionMembersDto,
} from "../schemas/savings-group-collection.schema";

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

export async function listGroupCollectionMembers(groupId: number) {
  const response = await withToken((accessToken) => api.get<unknown>(paths.groupMembers, {
    accessToken, searchParams: { group_id: groupId },
  }));
  const parsed = groupCollectionMembersDto.safeParse(response);
  if (!parsed.success || parsed.data.group_id !== groupId) return unexpected();
  return mapGroupCollectionMembers(parsed.data);
}

export async function getGroupCollectionBatch(batchId: number) {
  const response = await withToken((accessToken) => api.get<unknown>(paths.groupBatch, {
    accessToken, searchParams: { batch_id: batchId },
  }));
  const parsed = groupCollectionBatchDto.safeParse(response);
  if (!parsed.success || parsed.data.batch_id !== batchId) return unexpected();
  return mapGroupCollectionBatch(parsed.data);
}

export async function submitGroupCollectionBatch(body: unknown) {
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
  const response = await withToken((accessToken) => api.post<unknown>(
    path, mapGroupCollectionInput(input), { accessToken, expectEnvelope: false },
  ));
  const saved = z.object({ success: z.literal(true), message: z.string(), data: groupCollectionBatchDto }).safeParse(response);
  if (!saved.success) return unexpected();
  const batch = mapGroupCollectionBatch(saved.data.data);

  const requested = new Map(input.items.map((item) => [item.memberId, item]));
  if (batch.groupId !== input.groupId || batch.transactionType !== input.transactionType ||
      batch.items.length !== requested.size ||
      new Set(batch.items.map((item) => item.memberId)).size !== requested.size ||
      batch.items.some((item) => {
        const original = requested.get(item.memberId);
        return !original || original.accountId !== item.accountId || Number(original.amount) !== item.amount;
      })) {
    return unexpected();
  }
  return { batch, message: saved.data.message };
}
