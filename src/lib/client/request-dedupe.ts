/**
 * Scope-aware in-flight GET deduplication & short/medium-TTL in-memory cache
 * with independent per-subscriber cancellation.
 */

export type DedupeScope = "master" | "auth" | "global";

export type DedupeOptions = {
  ttlMs?: number;
  signal?: AbortSignal;
  scope?: DedupeScope;
  /** Return a defensive clone of cached/resolved values so caller mutations do not pollute cache. */
  clone?: boolean;
};

type StoreEntry<T> = {
  inflight: Promise<T> | null;
  upstreamController: AbortController | null;
  subscribers: Set<AbortController>;
  generation: number;
  cache: { at: number; value: T } | null;
};

const stores = new Map<string, StoreEntry<unknown>>();
let globalEpoch = 0;
let lastIdentitySignature = "";

function readAuthScope(): { signature: string; valid: boolean } {
  if (typeof window === "undefined" || typeof window.localStorage === "undefined") {
    return { signature: "", valid: false };
  }
  try {
    const raw = window.localStorage.getItem("mfin.auth.user.v1");
    if (!raw) return { signature: "", valid: false };
    const user = JSON.parse(raw) as Record<string, unknown> | null;
    if (
      user &&
      typeof user.userId === "number" &&
      typeof user.orgId === "number"
    ) {
      const signature = JSON.stringify([
        user.orgId,
        user.userId,
        user.branchId ?? null,
        user.roleId ?? null,
        Boolean(user.isAdmin),
        Boolean(user.isHead),
        Array.isArray(user.roles) ? user.roles : [],
      ]);
      return { signature, valid: true };
    }
    return { signature: "", valid: false };
  } catch {
    return { signature: "", valid: false };
  }
}

function resolveScope(
  key: string,
  requestedScope?: DedupeScope,
): { scopedKey: string; allowTtl: boolean } {
  const scopeMode: DedupeScope =
    requestedScope ?? (key.startsWith("master:") ? "master" : "auth");
  if (scopeMode === "global") {
    return { scopedKey: key, allowTtl: true };
  }
  const { signature, valid } = readAuthScope();
  if (lastIdentitySignature && signature !== lastIdentitySignature) {
    // Auth context changed without explicit clearDedupe(); drop previous session cache.
    clearDedupe();
  }
  lastIdentitySignature = signature;
  if (!valid) {
    return { scopedKey: `anon:${key}`, allowTtl: false };
  }
  return { scopedKey: `${signature}:${key}`, allowTtl: true };
}

function maybeClone<T>(value: T, clone: boolean): T {
  if (!clone || value == null || typeof value !== "object") return value;
  try {
    return structuredClone(value);
  } catch {
    return value;
  }
}

function makeAbortError(reason?: unknown): DOMException {
  if (reason instanceof DOMException && reason.name === "AbortError") {
    return reason;
  }
  return new DOMException("Aborted", "AbortError");
}

function getOrCreateEntry<T>(scopedKey: string): StoreEntry<T> {
  let entry = stores.get(scopedKey) as StoreEntry<T> | undefined;
  if (!entry) {
    entry = {
      inflight: null,
      upstreamController: null,
      subscribers: new Set(),
      generation: 0,
      cache: null,
    };
    stores.set(scopedKey, entry as StoreEntry<unknown>);
  }
  return entry;
}

/**
 * Deduplicate identical concurrent GET requests and optionally serve from
 * scope-isolated in-memory TTL cache.
 *
 * - Each caller may pass an independent `AbortSignal`.
 * - Aborting one subscriber rejects only that subscriber.
 * - The underlying request aborts only when all active subscribers have aborted.
 * - Rejected or fully cancelled operations are never cached.
 */
export function dedupeRequest<T>(
  key: string,
  factory: (signal: AbortSignal) => Promise<T>,
  ttlOrOptions: number | DedupeOptions = 5_000,
): Promise<T> {
  const opts: DedupeOptions =
    typeof ttlOrOptions === "number" ? { ttlMs: ttlOrOptions } : ttlOrOptions;
  const subscriberSignal = opts.signal;

  if (subscriberSignal?.aborted) {
    return Promise.reject(makeAbortError(subscriberSignal.reason));
  }

  const { scopedKey, allowTtl } = resolveScope(key, opts.scope);
  const ttlMs = allowTtl ? Math.max(0, opts.ttlMs ?? 5_000) : 0;
  const shouldClone = opts.clone ?? ttlMs > 0;
  const entry = getOrCreateEntry<T>(scopedKey);

  if (ttlMs > 0 && entry.cache && Date.now() - entry.cache.at < ttlMs) {
    return Promise.resolve(maybeClone(entry.cache.value, shouldClone));
  }

  if (!entry.inflight) {
    const upstreamController = new AbortController();
    const runGeneration = entry.generation;
    const runEpoch = globalEpoch;
    entry.upstreamController = upstreamController;

    entry.inflight = Promise.resolve()
      .then(() => factory(upstreamController.signal))
      .then((value) => {
        if (
          ttlMs > 0 &&
          entry.generation === runGeneration &&
          globalEpoch === runEpoch &&
          !upstreamController.signal.aborted
        ) {
          entry.cache = { at: Date.now(), value: maybeClone(value, shouldClone) };
        }
        return value;
      })
      .catch((error: unknown) => {
        // Never keep rejected or cancelled entries in cache.
        if (entry.generation === runGeneration) {
          entry.cache = null;
        }
        throw error;
      })
      .finally(() => {
        if (entry.upstreamController === upstreamController) {
          entry.inflight = null;
          entry.upstreamController = null;
        }
      });
  }

  const inflight = entry.inflight;
  const subscriberController = new AbortController();
  entry.subscribers.add(subscriberController);

  return new Promise<T>((resolve, reject) => {
    let settled = false;

    const cleanup = () => {
      entry.subscribers.delete(subscriberController);
      if (subscriberSignal) {
        subscriberSignal.removeEventListener("abort", onSubscriberAbort);
      }
    };

    const onSubscriberAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (entry.subscribers.size === 0 && entry.upstreamController) {
        // Bump generation so a late resolution cannot populate cache.
        entry.generation += 1;
        entry.upstreamController.abort();
        entry.inflight = null;
        entry.upstreamController = null;
      }
      reject(makeAbortError(subscriberSignal?.reason));
    };

    if (subscriberSignal) {
      if (subscriberSignal.aborted) {
        onSubscriberAbort();
        return;
      }
      subscriberSignal.addEventListener("abort", onSubscriberAbort, { once: true });
    }

    inflight.then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(maybeClone(value, shouldClone));
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(error);
      },
    );
  });
}

/**
 * Seed an in-memory TTL entry (e.g. decomposing a batch response into single-key entries).
 */
export function primeDedupeCache<T>(
  key: string,
  value: T,
  scope?: DedupeScope,
): void {
  const { scopedKey, allowTtl } = resolveScope(key, scope);
  if (!allowTtl) return;
  const entry = getOrCreateEntry<T>(scopedKey);
  entry.cache = { at: Date.now(), value: maybeClone(value, true) };
}

/**
 * Invalidate cache entries.
 * - Omit `keyOrPattern` to clear all entries across all scopes.
 * - Suffix with `*` (e.g. `"master:branch:*"`) to clear all matching prefix entries across scopes.
 * - Otherwise clears exact matching keys across scopes.
 */
export function clearDedupe(keyOrPattern?: string): void {
  if (!keyOrPattern) {
    globalEpoch += 1;
    for (const entry of stores.values()) {
      entry.generation += 1;
      entry.cache = null;
      entry.inflight = null;
      entry.upstreamController = null;
      entry.subscribers.clear();
    }
    stores.clear();
    return;
  }

  const isPrefix = keyOrPattern.endsWith("*");
  const needle = isPrefix ? keyOrPattern.slice(0, -1) : keyOrPattern;

  for (const [storedKey, entry] of stores.entries()) {
    const matches = isPrefix
      ? storedKey.startsWith(needle) || storedKey.includes(":" + needle)
      : storedKey === needle || storedKey.endsWith(":" + needle);
    if (matches) {
      entry.generation += 1;
      entry.cache = null;
      stores.delete(storedKey);
    }
  }
}
