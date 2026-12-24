import "server-only";

import { z } from "zod";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { requireAuthSession, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { clearAuthSession } from "@/lib/auth/session";
import {
  openingLedgerAddSchema,
  openingLedgerDeleteSchema,
  openingLedgerEditSchema,
  openingLedgerListQuerySchema,
  openingLedgerMetaSchema,
  openingLedgerRowSchema,
  openingLedgerSaveInputSchema,
} from "./opening-ledger.schemas";

async function withAuth<T>(
  run: (ctx: { token: string; user: Awaited<ReturnType<typeof requireAuthSession>>["user"] }) => Promise<T>,
): Promise<T> {
  const session = await requireAuthSession();
  try {
    return await run({ token: session.token, user: session.user });
  } catch (error) {
    if (error instanceof ApiError && error.isUnauthorized) await clearAuthSession();
    throw error;
  }
}

const listEnvelopeSchema = z.object({
  success: z.literal(true),
  data: z.array(openingLedgerRowSchema),
  meta: openingLedgerMetaSchema,
});
const savedRowSchema = openingLedgerRowSchema.extend({ id: z.coerce.number().int().positive(), year_id: z.coerce.number().int().positive(), branch_id: z.coerce.number().int().positive() });

export async function listOpeningLedgerBalances(raw: unknown, signal?: AbortSignal) {
  const parsed = openingLedgerListQuerySchema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError({
      message: parsed.error.issues[0]?.message || "Invalid GL opening balance filters",
      status: 422,
      code: "VALIDATION",
      details: parsed.error.flatten(),
    });
  }
  return withAuth(async ({ token, user }) => {
    const scopedBranchId = resolveBranchFilter(user, parsed.data.branch_id);
    const payload = await api.get<unknown>(endpoints.openingLedgerBalance.list, {
      accessToken: token,
      expectEnvelope: false,
      signal,
      searchParams: {
        ...parsed.data,
        branch_id: scopedBranchId,
      },
    });
    const checked = listEnvelopeSchema.safeParse(payload);
    if (!checked.success) {
      throw new ApiError({
        message: "Unexpected GL opening balance response",
        status: 502,
        code: "UNEXPECTED",
      });
    }
    return {
      items: checked.data.data,
      meta: checked.data.meta,
    };
  });
}

export async function addOpeningLedgerBalance(raw: unknown) {
  const parsed = openingLedgerAddSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError({
      message: parsed.error.issues[0]?.message || "Invalid GL opening balance entry",
      status: 422,
      code: "VALIDATION",
      details: parsed.error.flatten(),
    });
  }
  return withAuth(async ({ token, user }) => {
    const scopedBranchId = resolveBranchFilter(user, parsed.data.branch_id);
    const body = {
      ...(parsed.data.year_id != null ? { year_id: parsed.data.year_id } : {}),
      ...(scopedBranchId != null ? { branch_id: scopedBranchId } : {}),
      ledger_id: parsed.data.ledger_id,
      ...(parsed.data.subledg_id !== undefined ? { subledg_id: parsed.data.subledg_id } : {}),
      open_balance: parsed.data.open_balance,
      ...(parsed.data.balance_type != null ? { balance_type: parsed.data.balance_type } : {}),
    };
    const result = await api.post<unknown>(endpoints.openingLedgerBalance.add, body, {
      accessToken: token,
    });
    const saved = savedRowSchema.safeParse(result);
    if (!saved.success) {
      throw new ApiError({
        message: "Unexpected GL opening save response",
        status: 502,
        code: "UNEXPECTED",
      });
    }
    return saved.data;
  });
}

export async function editOpeningLedgerBalance(raw: unknown) {
  const parsed = openingLedgerEditSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError({
      message: parsed.error.issues[0]?.message || "Invalid GL opening balance update",
      status: 422,
      code: "VALIDATION",
      details: parsed.error.flatten(),
    });
  }
  return withAuth(async ({ token, user }) => {
    const scopedBranchId = resolveBranchFilter(user, parsed.data.branch_id);
    const body = {
      id: parsed.data.id,
      ...(parsed.data.year_id != null ? { year_id: parsed.data.year_id } : {}),
      ...(scopedBranchId != null ? { branch_id: scopedBranchId } : {}),
      ledger_id: parsed.data.ledger_id,
      subledg_id: parsed.data.subledg_id ?? null,
      open_balance: parsed.data.open_balance,
      ...(parsed.data.balance_type != null ? { balance_type: parsed.data.balance_type } : {}),
    };
    const result = await api.post<unknown>(endpoints.openingLedgerBalance.edit, body, {
      accessToken: token,
    });
    const saved = savedRowSchema.safeParse(result);
    if (!saved.success) {
      throw new ApiError({
        message: "Unexpected GL opening update response",
        status: 502,
        code: "UNEXPECTED",
      });
    }
    return saved.data;
  });
}

export async function saveOpeningLedgerBalances(raw: unknown) {
  const parsed = openingLedgerSaveInputSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError({
      message: parsed.error.issues[0]?.message || "Invalid GL opening balance save request",
      status: 422,
      code: "VALIDATION",
      details: parsed.error.flatten(),
    });
  }
  return withAuth(async ({ token, user }) => {
    const data = parsed.data;
    if ("items" in data) {
      const scopedBranchId = resolveBranchFilter(user, data.branch_id);
      const body = {
        ...(data.year_id != null ? { year_id: data.year_id } : {}),
        ...(scopedBranchId != null ? { branch_id: scopedBranchId } : {}),
        items: data.items.map((item) => {
          const itemBranchId = resolveBranchFilter(user, item.branch_id ?? scopedBranchId);
          return {
            ...(item.id != null ? { id: item.id } : {}),
            ...(item.year_id != null ? { year_id: item.year_id } : {}),
            ...(itemBranchId != null && itemBranchId !== scopedBranchId ? { branch_id: itemBranchId } : {}),
            ledger_id: item.ledger_id,
            ...(item.subledg_id !== undefined ? { subledg_id: item.subledg_id } : {}),
            open_balance: item.open_balance,
            ...(item.balance_type != null ? { balance_type: item.balance_type } : {}),
          };
        }),
      };
      const result = await api.post<unknown>(endpoints.openingLedgerBalance.save, body, {
        accessToken: token,
      });
      const checked = z
        .object({
          items: z.array(savedRowSchema),
          count: z.coerce.number().int(),
        })
        .safeParse(result);
      if (!checked.success) {
        throw new ApiError({
          message: "Unexpected GL opening bulk save response",
          status: 502,
          code: "UNEXPECTED",
        });
      }
      return checked.data;
    }

    const scopedBranchId = resolveBranchFilter(user, data.branch_id);
    const body = {
      ...(data.id != null ? { id: data.id } : {}),
      ...(data.year_id != null ? { year_id: data.year_id } : {}),
      ...(scopedBranchId != null ? { branch_id: scopedBranchId } : {}),
      ledger_id: data.ledger_id,
      ...(data.subledg_id !== undefined ? { subledg_id: data.subledg_id } : {}),
      open_balance: data.open_balance,
      ...(data.balance_type != null ? { balance_type: data.balance_type } : {}),
    };
    const result = await api.post<unknown>(endpoints.openingLedgerBalance.save, body, {
      accessToken: token,
    });
    const checked = savedRowSchema.safeParse(result);
    if (!checked.success) {
      throw new ApiError({
        message: "Unexpected GL opening save response",
        status: 502,
        code: "UNEXPECTED",
      });
    }
    return { items: [checked.data], count: 1 };
  });
}

export async function deleteOpeningLedgerBalances(raw: unknown) {
  const parsed = openingLedgerDeleteSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError({
      message: parsed.error.issues[0]?.message || "Select 1 to 200 rows to delete",
      status: 422,
      code: "VALIDATION",
    });
  }
  const ids = parsed.data;
  return withAuth(async ({ token }) => {
    const result = await api.post<unknown>(
      endpoints.openingLedgerBalance.delete,
      ids.length === 1 ? { id: ids[0] } : { ids },
      { accessToken: token },
    );
    const checked = z
      .object({
        ids: z.array(z.number().int().positive()),
        deleted_count: z.number().int(),
      })
      .safeParse(result);
    if (
      !checked.success ||
      checked.data.deleted_count !== ids.length ||
      checked.data.ids.length !== ids.length
    ) {
      throw new ApiError({
        message: "Unexpected GL opening delete response",
        status: 502,
        code: "UNEXPECTED",
      });
    }
    return checked.data;
  });
}
