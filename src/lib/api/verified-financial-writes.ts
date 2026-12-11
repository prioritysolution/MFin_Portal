import "server-only";
import { ApiError } from "@/lib/api/errors";
import { requireSessionUser } from "@/lib/auth/bff-scope";
import { hasApiCapability } from "@/lib/api/server-capabilities";

export async function requireVerifiedFinancialWrites(capability: "savings_transaction_writes" | "td_settlement_writes") {
  const user = await requireSessionUser();
  if (!hasApiCapability(user, capability)) {
    throw new ApiError({ status: 503, code: "SERVER", message: "This financial action is unavailable until the tenant backend release is verified." });
  }
}
