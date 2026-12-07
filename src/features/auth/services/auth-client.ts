import { endpoints } from "@/lib/api/endpoints";
import { dedupeRequest } from "@/lib/client/request-dedupe";
import type { AuthUser, BusinessDay } from "@/features/auth/types/auth";
import { clearStoredAuthUser, storeAuthUser } from "@/features/auth/utils/auth-user-storage";

export async function refreshStoredAuthUser(onUnauthorized?: () => void): Promise<AuthUser | null> {
  const result = await dedupeRequest<{ user: AuthUser | null; unauthorized: boolean }>(
    "master:auth:me",
    async () => {
      const response = await fetch(endpoints.auth.me, {
        method: "GET",
        headers: { Accept: "application/json" },
        credentials: "same-origin",
        cache: "no-store",
      });
      if (response.status === 401) {
        clearStoredAuthUser();
        return { user: null, unauthorized: true };
      }
      const payload = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        data?: { user?: AuthUser };
      };
      const user = payload.data?.user;
      if (!response.ok || payload.success === false || !user) {
        return { user: null, unauthorized: false };
      }
      storeAuthUser(user);
      return { user, unauthorized: false };
    },
    5_000,
  );
  if (result.unauthorized) {
    onUnauthorized?.();
  }
  return result.user;
}

/**
 * Fetch the authenticated tenant/branch business day (`GET /api/auth/business-day`).
 * Returns `null` when unavailable (e.g., HTTP 503 for tenants outside AUTH_BUSINESS_DAY_TENANTS)
 * so callers can safely fall back to client calendar dates.
 */
export async function fetchBusinessDay(options: {
  force?: boolean;
  onUnauthorized?: () => void;
} = {}): Promise<BusinessDay | null> {
  const { force = false, onUnauthorized } = options;
  const result = await dedupeRequest<{ businessDay: BusinessDay | null; unauthorized: boolean }>(
    "master:auth:business-day",
    async () => {
      const response = await fetch(endpoints.auth.businessDay, {
        method: "GET",
        headers: { Accept: "application/json" },
        credentials: "same-origin",
        cache: "no-store",
      });
      if (response.status === 401) {
        clearStoredAuthUser();
        return { businessDay: null, unauthorized: true };
      }
      if (!response.ok) {
        return { businessDay: null, unauthorized: false };
      }
      const payload = (await response.json().catch(() => ({}))) as {
        success?: boolean;
        data?: BusinessDay;
      };
      const businessDay = payload.data;
      if (payload.success === false || !businessDay || typeof businessDay.businessDate !== "string") {
        return { businessDay: null, unauthorized: false };
      }
      return { businessDay, unauthorized: false };
    },
    force ? 0 : 60_000,
  );
  if (result.unauthorized) {
    onUnauthorized?.();
  }
  return result.businessDay;
}
