import "server-only";
import { ApiError } from "@/lib/api/errors";
import { requireAuthSession } from "@/lib/auth/bff-scope";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";

type FinancialCapability = "savings_transaction_writes" | "td_settlement_writes" | "rd_si_collections";

/** Basundhara savings writes rely on Laravel's authenticated action and authorization checks. */
export function usesDirectSavingsWrites(orgSchema: string | null | undefined): boolean {
  return orgSchema === "priomicro_basundhara";
}

export async function requireSavingsTransactionWrites(signal?: AbortSignal): Promise<void> {
  const session = await requireAuthSession();
  if (usesDirectSavingsWrites(session.user.orgSchema)) return;
  await requireVerifiedFinancialWrites("savings_transaction_writes", signal);
}

export async function getFinancialCapabilities(signal?: AbortSignal): Promise<Record<FinancialCapability, boolean>> {
  const session = await requireAuthSession();
  const response = await api.get<unknown>(endpoints.auth.financialCapabilities, {
    accessToken: session.token,
    expectEnvelope: false,
    signal,
  });
  const payload = response && typeof response === "object" ? response as Record<string, unknown> : null;
  const data = payload?.data && typeof payload.data === "object" ? payload.data as Record<string, unknown> : null;
  const capabilities = data?.capabilities && typeof data.capabilities === "object"
    ? data.capabilities as Record<string, unknown>
    : null;
  const matches = payload?.success === true && typeof data?.orgId === "number" && data.orgId === session.user.orgId;
  return {
    savings_transaction_writes: matches && capabilities?.savings_transaction_writes === true,
    td_settlement_writes: matches && capabilities?.td_settlement_writes === true,
    rd_si_collections: matches && capabilities?.rd_si_collections === true,
  };
}

export async function financialCapabilitiesForPage(): Promise<Record<FinancialCapability, boolean>> {
  try {
    return await getFinancialCapabilities();
  } catch {
    return { savings_transaction_writes: false, td_settlement_writes: false, rd_si_collections: false };
  }
}

export async function requireVerifiedFinancialWrites(capability: FinancialCapability, signal?: AbortSignal) {
  let enabled = false;
  try {
    enabled = (await getFinancialCapabilities(signal))[capability];
  } catch (error) {
    if (signal?.aborted) throw error;
    if (error instanceof ApiError && error.isUnauthorized) throw error;
  }
  if (!enabled) {
    throw new ApiError({ status: 503, code: "SERVER", message: "This financial action is unavailable until the tenant backend release is verified." });
  }
}
