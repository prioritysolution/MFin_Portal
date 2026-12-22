/**
 * Standardized browser-side BFF fetch utilities.
 * Handles query construction, envelope parsing, normalized errors, timeouts,
 * AbortSignal forwarding, safe GET deduplication, and cache invalidation.
 */

import { clearDedupe, dedupeRequest, type DedupeScope } from "./request-dedupe";

export type BffErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "VALIDATION"
  | "NOT_FOUND"
  | "TIMEOUT"
  | "NETWORK"
  | "SERVER"
  | "CONFIG"
  | "UNEXPECTED";

export type BffClientError = {
  status: number;
  message: string;
  code: BffErrorCode;
  details?: unknown;
};

export type BffEnvelope<T> = {
  success?: boolean;
  message?: string;
  code?: string;
  data?: T;
  meta?: unknown;
  errors?: unknown;
};

export type NormalizedPaginationMeta = {
  total: number;
  page: number;
  perPage: number;
  lastPage: number;
  hasMore: boolean;
};

const DEFAULT_BFF_TIMEOUT_MS = 30_000;

export function isBffClientError(value: unknown): value is BffClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as BffClientError).message === "string"
  );
}

export function isBffAbortError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === "AbortError") {
    return true;
  }
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: unknown }).name === "AbortError"
  );
}

export function buildBffSearchParams(
  entries: Record<string, string | number | boolean | null | undefined>,
): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(entries)) {
    if (value === undefined || value === null || value === "") continue;
    params.set(key, String(value));
  }
  return params;
}

export function parsePaginationMeta(
  rawMeta: unknown,
  fallback: { total: number; page: number; perPage: number },
): NormalizedPaginationMeta {
  const record =
    rawMeta && typeof rawMeta === "object"
      ? (rawMeta as Record<string, unknown>)
      : {};

  const num = (value: unknown): number | undefined => {
    const parsed = typeof value === "number" ? value : Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  };

  const total = Math.max(0, num(record.total) ?? fallback.total);
  const page = Math.max(
    1,
    num(record.page ?? record.currentPage ?? record.current_page) ?? fallback.page,
  );
  const perPage = Math.max(
    1,
    num(record.perPage ?? record.per_page) ?? fallback.perPage,
  );
  const lastPage = Math.max(
    1,
    num(record.lastPage ?? record.last_page) ?? Math.ceil(total / perPage),
  );
  const hasMore =
    typeof record.hasMore === "boolean"
      ? record.hasMore
      : typeof record.has_more === "boolean"
        ? record.has_more
        : page < lastPage;

  return { total, page, perPage, lastPage, hasMore };
}

const KNOWN_BFF_ERROR_CODES = new Set<BffErrorCode>([
  "UNAUTHORIZED",
  "FORBIDDEN",
  "VALIDATION",
  "NOT_FOUND",
  "TIMEOUT",
  "NETWORK",
  "SERVER",
  "CONFIG",
  "UNEXPECTED",
]);

function mapBffErrorCode(status: number, payloadCode?: string): BffErrorCode {
  if (payloadCode && KNOWN_BFF_ERROR_CODES.has(payloadCode as BffErrorCode)) {
    return payloadCode as BffErrorCode;
  }
  if (status === 401) return "UNAUTHORIZED";
  if (status === 403) return "FORBIDDEN";
  if (status === 422) return "VALIDATION";
  if (status === 404) return "NOT_FOUND";
  if (status === 408 || status === 504) return "TIMEOUT";
  if (status === 502 || status === 503) return "SERVER";
  if (status === 0) return "NETWORK";
  return "UNEXPECTED";
}

async function readBffEnvelope<T>(response: Response): Promise<BffEnvelope<T>> {
  let payload: BffEnvelope<T> = {};
  try {
    payload = ((await response.json()) as BffEnvelope<T> | null) ?? {};
  } catch {
    payload = {};
  }

  if (!response.ok || payload.success === false) {
    throw {
      status: response.status || 500,
      message: payload.message || `Request failed (${response.status})`,
      details: payload.errors ?? null,
      code: mapBffErrorCode(response.status, payload.code),
    } satisfies BffClientError;
  }

  return payload;
}

export async function parseBffEnvelope<T>(response: Response): Promise<T> {
  return (await readBffEnvelope<T>(response)).data as T;
}

function createRequestSignal(
  external?: AbortSignal,
  timeoutMs: number | false = DEFAULT_BFF_TIMEOUT_MS,
): { signal: AbortSignal | undefined; cleanup: () => void } {
  if (timeoutMs === false && !external) {
    return { signal: undefined, cleanup: () => undefined };
  }

  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const onExternalAbort = () => {
    controller.abort(external?.reason ?? new DOMException("Aborted", "AbortError"));
  };

  if (external) {
    if (external.aborted) {
      onExternalAbort();
    } else {
      external.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  if (timeoutMs !== false) {
    timer = setTimeout(() => {
      controller.abort(new DOMException("Request timed out", "TimeoutError"));
    }, timeoutMs);
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      if (timer) clearTimeout(timer);
      if (external) external.removeEventListener("abort", onExternalAbort);
    },
  };
}

async function fetchBffJson<T>(
  url: string,
  init: RequestInit,
  externalSignal?: AbortSignal,
  timeoutMs: number | false = DEFAULT_BFF_TIMEOUT_MS,
  parse: (response: Response) => Promise<T> = parseBffEnvelope,
): Promise<T> {
  const { signal, cleanup } = createRequestSignal(externalSignal, timeoutMs);
  try {
    const response = await fetch(url, {
      credentials: "same-origin",
      cache: "no-store",
      ...init,
      headers: { Accept: "application/json", ...init.headers },
      signal,
    });
    return await parse(response);
  } catch (error) {
    if (externalSignal?.aborted || isBffAbortError(error)) {
      throw error instanceof DOMException && error.name === "AbortError"
        ? error
        : new DOMException("Aborted", "AbortError");
    }
    if (error instanceof DOMException && error.name === "TimeoutError") {
      throw {
        status: 504,
        message: "Request timed out",
        code: "TIMEOUT",
      } satisfies BffClientError;
    }
    if (isBffClientError(error)) {
      throw error;
    }
    throw {
      status: 0,
      message: "Network request failed",
      code: "NETWORK",
    } satisfies BffClientError;
  } finally {
    cleanup();
  }
}

export type BffGetOptions = {
  signal?: AbortSignal;
  timeoutMs?: number | false;
  dedupeKey?: string;
  ttlMs?: number;
  scope?: DedupeScope;
  clone?: boolean;
};

function getBffJson<T>(url: string, options: BffGetOptions, parse: (response: Response) => Promise<T>): Promise<T> {
  const { signal, timeoutMs, dedupeKey, ttlMs = 0, scope, clone } = options;
  if (dedupeKey) {
    return dedupeRequest<T>(
      dedupeKey,
      (sharedSignal) => fetchBffJson(url, { method: "GET" }, sharedSignal, timeoutMs, parse),
      { ttlMs, signal: signal, scope, clone },
    );
  }
  return fetchBffJson(url, { method: "GET" }, signal, timeoutMs, parse);
}

export function bffGet<T>(url: string, options: BffGetOptions = {}): Promise<T> {
  return getBffJson(url, options, parseBffEnvelope<T>);
}

export function bffGetEnvelope<T>(url: string, options: BffGetOptions = {}): Promise<BffEnvelope<T>> {
  return getBffJson(url, options, readBffEnvelope<T>);
}

export type BffMutateOptions = {
  method?: "POST" | "PUT" | "PATCH" | "DELETE";
  signal?: AbortSignal;
  timeoutMs?: number | false;
  invalidateKeys?: ReadonlyArray<string>;
};

export async function bffMutate<T>(
  url: string,
  body?: unknown,
  options: BffMutateOptions = {},
): Promise<T> {
  const { method = "POST", signal, timeoutMs, invalidateKeys } = options;
  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const result = await fetchBffJson<T>(
    url,
    {
      method,
      headers:
        body !== undefined && !isFormData
          ? { "Content-Type": "application/json" }
          : undefined,
      body:
        body === undefined
          ? undefined
          : isFormData
            ? body
            : JSON.stringify(body),
    },
    signal,
    timeoutMs,
  );
  if (invalidateKeys) {
    for (const key of invalidateKeys) {
      clearDedupe(key);
    }
  }
  return result;
}
