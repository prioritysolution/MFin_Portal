import "server-only";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { clearAuthSession, getAccessToken } from "@/lib/auth/session";
import {
  bandListQuerySchema,
  bandResultSchema,
  bandRowSchema,
  bandWriteSchema,
} from "../schemas/deposit-charge-band.schema";
import { z } from "zod";

const metaNumber = z.preprocess(
  (v) => (typeof v === "string" ? Number(v) : v),
  z.number().int().nonnegative(),
);
const metaPage = z.preprocess(
  (v) => (typeof v === "string" ? Number(v) : v),
  z.number().int().positive(),
);

const listResponse = z.object({
  success: z.literal(true),
  data: z.array(bandRowSchema),
  meta: z.object({
    total: metaNumber,
    page: metaPage.default(1),
    per_page: metaNumber.default(50),
    last_page: metaNumber.default(1),
    has_more: z.boolean().optional(),
  }),
});

async function authorized<T>(fn: (token: string) => Promise<T>): Promise<T> {
  const token = await getAccessToken();
  if (!token) {
    throw new ApiError({
      message: "Unauthorized",
      status: 401,
      code: "UNAUTHORIZED",
    });
  }
  try {
    return await fn(token);
  } catch (error) {
    if (error instanceof ApiError && error.isUnauthorized) {
      await clearAuthSession();
    }
    throw error;
  }
}

function invalid(error: z.ZodError): never {
  throw new ApiError({
    message: "Validation failed",
    status: 422,
    code: "VALIDATION",
    details: error.flatten(),
  });
}

export async function listChargeBands(input: unknown) {
  const query = bandListQuerySchema.safeParse(input);
  if (!query.success) return invalid(query.error);
  return authorized(async (token) => {
    const response = await api.get<unknown>(endpoints.depositSlabCharges.list, {
      accessToken: token,
      searchParams: query.data,
      expectEnvelope: false,
    });
    const parsed = listResponse.safeParse(response);
    if (!parsed.success) {
      throw new ApiError({
        message: "Unexpected charge band response",
        status: 502,
        code: "SERVER",
      });
    }
    return { items: parsed.data.data, meta: parsed.data.meta };
  });
}

export async function writeChargeBand(input: unknown) {
  const validated = bandWriteSchema.safeParse(input);
  if (!validated.success) return invalid(validated.error);
  const { action, ...body } = validated.data;
  return authorized(async (token) => {
    const path =
      action === "add"
        ? endpoints.depositSlabCharges.add
        : action === "edit"
          ? endpoints.depositSlabCharges.edit
          : endpoints.depositSlabCharges.status;
    const response = await api.post<unknown>(path, body, {
      accessToken: token,
      expectEnvelope: true,
    });
    const parsed = bandResultSchema.safeParse(response);
    if (!parsed.success) {
      throw new ApiError({
        message: "Unexpected charge band result",
        status: 502,
        code: "SERVER",
      });
    }
    return parsed.data;
  });
}
