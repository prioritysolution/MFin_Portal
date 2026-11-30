/**
 * Short-lived GET dedupe for client BFF calls.
 * Stops React Strict Mode double-mount from aborting/reissuing the same request.
 */

type StoreEntry<T> = {
  inflight: Promise<T> | null;
  cache: { at: number; value: T } | null;
};

const stores = new Map<string, StoreEntry<unknown>>();

export function dedupeRequest<T>(
  key: string,
  factory: () => Promise<T>,
  ttlMs = 5_000,
): Promise<T> {
  // Master data is tenant and permission scoped. Do not retain it without a
  // known identity, and do not reuse it after a user or role changes.
  let scope = "";
  if (key.startsWith("master:")) {
    try {
      const user = JSON.parse(window.localStorage.getItem("mfin.auth.user.v1") ?? "null");
      if (user && typeof user.userId === "number" && typeof user.orgId === "number") {
        scope = JSON.stringify([user.orgId, user.userId, user.branchId, user.roleId, user.isAdmin, user.isHead, user.roles]);
      } else {
        ttlMs = 0;
      }
    } catch {
      ttlMs = 0;
    }
  }
  const scopedKey = scope ? scope + ":" + key : key;
  let entry = stores.get(scopedKey) as StoreEntry<T> | undefined;
  if (!entry) {
    entry = { inflight: null, cache: null };
    stores.set(scopedKey, entry as StoreEntry<unknown>);
  }

  if (entry.cache && Date.now() - entry.cache.at < ttlMs) {
    return Promise.resolve(entry.cache.value);
  }

  if (!entry.inflight) {
    entry.inflight = factory()
      .then((value) => {
        entry!.cache = { at: Date.now(), value };
        return value;
      })
      .catch((error: unknown) => {
        entry!.inflight = null;
        throw error;
      })
      .finally(() => {
        entry!.inflight = null;
      });
  }

  return entry.inflight;
}

export function clearDedupe(key?: string): void {
  if (key) {
    for (const storedKey of stores.keys()) {
      if (storedKey === key || storedKey.endsWith(":" + key)) stores.delete(storedKey);
    }
    return;
  }
  stores.clear();
}
