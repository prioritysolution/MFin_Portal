import "server-only";
import type { AuthUser } from "@/features/auth/types/auth";
import { env } from "@/lib/config/env";
import { isConfiguredCapabilityEnabled, type ApiCapability } from "./capability-config";

/** Only call with the authenticated session user, never a user supplied by the browser. */
export function hasApiCapability(user: AuthUser, capability: ApiCapability): boolean {
  return isConfiguredCapabilityEnabled(process.env.MFIN_VERIFIED_API_CAPABILITIES, env.NEXT_PUBLIC_API_BASE_URL, user.orgId, capability);
}
