import { endpoints } from "@/lib/api/endpoints";
import { dedupeRequest } from "@/lib/client/request-dedupe";
import type { AuthUser } from "@/features/auth/types/auth";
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
