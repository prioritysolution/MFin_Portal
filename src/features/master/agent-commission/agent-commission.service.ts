import "server-only";
import { z } from "zod";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError, isApiError } from "@/lib/api/errors";
import { requireAuthSession } from "@/lib/auth/bff-scope";
import { clearAuthSession } from "@/lib/auth/session";
import { isProductionEnv } from "@/lib/config/env";
import { isoDateToApi } from "@/lib/date-format";
import { agentCommissionEditSchema, agentCommissionRowSchema, type AgentCommissionList } from "./agent-commission.schema";

const querySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  per_page: z.coerce.number().int().positive().max(200).default(50),
  setup_id: z.coerce.number().int().positive().optional(),
});

const metaSchema = z.object({
  total: z.coerce.number().int().nonnegative().optional(),
  page: z.coerce.number().int().positive().optional(),
  per_page: z.coerce.number().int().positive().optional(),
  last_page: z.coerce.number().int().nonnegative().optional(),
});

const envelope = z.object({
  success: z.literal(true),
  data: z.array(agentCommissionRowSchema),
  meta: metaSchema.nullish(),
});

async function withUnauthorizedClear<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (isApiError(error) && error.isUnauthorized) {
      await clearAuthSession();
    }
    throw error;
  }
}

export async function listAgentCommissions(input: unknown, signal: AbortSignal): Promise<AgentCommissionList> {
  const query = querySchema.safeParse(input);
  if (!query.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid commission filters" });

  return withUnauthorizedClear(async () => {
    const { token } = await requireAuthSession();
    const response = await api.get<unknown>(endpoints.agentCommission.list, {
      accessToken: token,
      signal,
      expectEnvelope: false,
      searchParams: query.data,
    });

    if (response && typeof response === "object" && "success" in response && (response as { success?: unknown }).success === false) {
      const upstreamMessage =
        "message" in response && typeof (response as { message?: unknown }).message === "string"
          ? (response as { message: string }).message
          : undefined;
      throw new ApiError({
        status: 502,
        code: "UNEXPECTED",
        message: upstreamMessage || "Failed to load commission setups",
        upstream: {
          path: endpoints.agentCommission.list,
          method: "GET",
          status: 200,
          message: upstreamMessage ?? "success: false",
        },
      });
    }

    const result = envelope.safeParse(response);
    if (!result.success) {
      const issues = result.error.issues.map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`).join("; ");
      if (!isProductionEnv()) {
        console.error(`[agent-commission] Unexpected list response: ${issues}`);
      }
      throw new ApiError({
        status: 502,
        code: "UNEXPECTED",
        message: "Unexpected commission setup response",
        upstream: {
          path: endpoints.agentCommission.list,
          method: "GET",
          status: 200,
          message: issues,
        },
      });
    }

    const page = result.data.meta?.page ?? query.data.page;
    const perPage = result.data.meta?.per_page ?? query.data.per_page;
    const total = result.data.meta?.total ?? result.data.data.length;
    const lastPage = Math.max(1, result.data.meta?.last_page ?? Math.ceil(total / perPage));
    return { items: result.data.data, meta: { total, page, perPage, lastPage } };
  });
}

export async function editAgentCommission(input: unknown, signal: AbortSignal) {
  const parsed = agentCommissionEditSchema.safeParse(input);
  if (!parsed.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid commission setup values", details: parsed.error.flatten() });

  return withUnauthorizedClear(async () => {
    const { token } = await requireAuthSession();
    const response = await api.post<unknown>(endpoints.agentCommission.edit, { ...parsed.data, effective_from: isoDateToApi(parsed.data.effective_from) }, { accessToken: token, signal });
    const row = agentCommissionRowSchema.safeParse(response);
    if (!row.success || row.data.setup_id !== parsed.data.setup_id) {
      const issues = row.success
        ? `setup_id mismatch (${row.data.setup_id} !== ${parsed.data.setup_id})`
        : row.error.issues.map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`).join("; ");
      if (!isProductionEnv()) {
        console.error(`[agent-commission] Unexpected update response: ${issues}`);
      }
      throw new ApiError({
        status: 502,
        code: "UNEXPECTED",
        message: "Unexpected commission update response",
        upstream: {
          path: endpoints.agentCommission.edit,
          method: "POST",
          status: 200,
          message: issues,
        },
      });
    }
    return row.data;
  });
}
