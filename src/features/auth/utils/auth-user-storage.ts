import { clearDedupe } from "@/lib/client/request-dedupe";
import type { AuthUser } from "@/features/auth/types/auth";

const AUTH_USER_STORAGE_KEY = "mfin.auth.user.v1";

function canUseStorage(): boolean {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function userScopeSignature(user: Partial<AuthUser> | null): string {
  if (!user || typeof user.userId !== "number" || typeof user.orgId !== "number") {
    return "";
  }
  return JSON.stringify([
    user.orgId,
    user.userId,
    user.branchId,
    user.roleId,
    user.isAdmin,
    user.isHead,
    user.roles,
  ]);
}

export function storeAuthUser(user: AuthUser): void {
  const prevSig = userScopeSignature(getStoredAuthUser());
  const nextSig = userScopeSignature(user);
  if (prevSig !== nextSig) {
    clearDedupe();
  }
  if (!canUseStorage()) return;
  try {
    window.localStorage.setItem(AUTH_USER_STORAGE_KEY, JSON.stringify(user));
  } catch {
    // Storage may be unavailable in private browsing or when quota is exceeded.
  }
}

export function getStoredAuthUser(): AuthUser | null {
  if (!canUseStorage()) return null;
  try {
    const value: unknown = JSON.parse(
      window.localStorage.getItem(AUTH_USER_STORAGE_KEY) ?? "null",
    );
    if (!value || typeof value !== "object") return null;
    const user = value as Partial<AuthUser>;
    return typeof user.userId === "number" &&
      typeof user.orgId === "number" &&
      (typeof user.branchId === "number" || user.branchId === null)
      ? (value as AuthUser)
      : null;
  } catch {
    return null;
  }
}

export function clearLoanSessionDrafts(): void {
  if (typeof window === "undefined") return;
  try {
    for (let index = window.sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = window.sessionStorage.key(index);
      if (key?.startsWith("mfin.loan.draft.v1:")) window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore storage cleanup failures during logout.
  }
}

export function clearStoredAuthUser(): void {
  clearDedupe();
  clearLoanSessionDrafts();
  if (typeof window !== "undefined" && typeof window.dispatchEvent === "function") window.dispatchEvent(new Event("mfin:logout"));
  if (!canUseStorage()) return;
  try { window.localStorage.removeItem(AUTH_USER_STORAGE_KEY); } catch { /* Storage may be unavailable. */ }
}
