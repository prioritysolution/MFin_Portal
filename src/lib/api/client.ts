import { env, isProductionEnv } from "@/lib/config/env";
import { joinApiUrl, toApiPath } from "@/lib/api/endpoints";
import {
  ApiError,
  mapStatusToApiErrorCode,
  toNetworkApiError,
  toTimeoutApiError,
} from "@/lib/api/errors";
import type { LaravelResponse } from "@/types/api";
import { convertApiDates, convertApiFormDates } from "@/lib/api/api-dates";
import { laravelProxyHeaders } from "@/lib/api/laravel-proxy-key";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type ApiSearchParams = Record<
  string,
  string | number | boolean | readonly (string | number | boolean)[] | null | undefined
>;

export type ApiRequestOptions = {
  method?: HttpMethod;
  body?: unknown;
  headers?: HeadersInit;
  signal?: AbortSignal;
  searchParams?: ApiSearchParams;
  /** Override default timeout in milliseconds. Set `false` to disable. */
  timeoutMs?: number | false;
  /** Override configured public API base URL (tests / advanced use). */
  baseUrl?: string;
  /**
   * Bearer token for Laravel Authorization header.
   * Prefer passing from server-side session helpers — never from localStorage.
   */
  accessToken?: string | null;
  /** When false, skip Laravel envelope unwrapping and return raw JSON. */
  expectEnvelope?: boolean;
  /** Return an export or authenticated specimen image as bytes. */
  responseType?: "binary" | "image";
  /** Include upstream Retry-After when consuming a successful JSON envelope. */
  includeRetryAfter?: boolean;
  /** Return the upstream HTTP status with a successful JSON result. */
  includeStatus?: boolean;
};

const DEFAULT_TIMEOUT_MS = 30_000;

function buildUrl(
  path: string,
  searchParams: ApiSearchParams | undefined,
  baseUrl: string,
): string {
  const url = new URL(joinApiUrl(baseUrl, toApiPath(path)));

  if (searchParams) {
    for (const [key, value] of Object.entries(searchParams)) {
      if (value === undefined || value === null) continue;
      if (Array.isArray(value)) {
        for (const item of value) url.searchParams.append(key, String(convertApiDates(item, "out", key)));
      } else {
        url.searchParams.set(key, String(convertApiDates(value, "out", key)));
      }
    }
  }

  return url.toString();
}

async function parseResponseBody(response: Response): Promise<unknown> {
  if (response.status === 204) {
    return undefined;
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      return await response.json();
    } catch {
      return undefined;
    }
  }

  const text = await response.text();
  return text.length > 0 ? text : undefined;
}

function createAbortSignal(
  timeoutMs: number | false | undefined,
  external?: AbortSignal,
): { signal: AbortSignal | undefined; cleanup: () => void } {
  if (timeoutMs === false && !external) {
    return { signal: undefined, cleanup: () => undefined };
  }

  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;

  const onExternalAbort = () => {
    controller.abort(external?.reason);
  };

  if (external) {
    if (external.aborted) {
      controller.abort(external.reason);
    } else {
      external.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  if (timeoutMs !== false) {
    const ms = timeoutMs ?? DEFAULT_TIMEOUT_MS;
    timeoutId = setTimeout(() => {
      controller.abort(new DOMException("Request timed out", "TimeoutError"));
    }, ms);
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      if (timeoutId) clearTimeout(timeoutId);
      if (external) external.removeEventListener("abort", onExternalAbort);
    },
  };
}

function isLaravelEnvelope(value: unknown): value is LaravelResponse<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    "success" in value &&
    typeof (value as { success: unknown }).success === "boolean" &&
    "message" in value &&
    typeof (value as { message: unknown }).message === "string"
  );
}

function extractMessage(payload: unknown, fallback: string): string {
  if (isLaravelEnvelope(payload) && typeof payload.message === "string") {
    return payload.message;
  }
  if (
    typeof payload === "object" &&
    payload !== null &&
    "message" in payload &&
    typeof (payload as { message: unknown }).message === "string"
  ) {
    return (payload as { message: string }).message;
  }
  return fallback;
}

function logLaravelFailure(info: {
  method: string;
  path: string;
  status?: number;
  message?: string;
}): void {
  if (isProductionEnv()) return;
  console.error(
    `[laravel] ${info.method} ${info.path}` +
      (info.status != null ? ` → ${info.status}` : "") +
      (info.message ? ` — ${info.message}` : ""),
  );
}

/**
 * Central HTTP client for Laravel backend communication.
 *
 * Intended call chain:
 * Feature UI → Feature service → apiClient → Laravel
 *
 * Does not store secrets. Auth tokens must be supplied from server session / BFF.
 */
export async function apiClient<TResponse>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<TResponse> {
  const {
    method = "GET",
    body,
    headers,
    signal,
    searchParams,
    timeoutMs,
    baseUrl = env.NEXT_PUBLIC_API_BASE_URL,
    accessToken,
    expectEnvelope = true,
    responseType,
    includeRetryAfter,
    includeStatus,
  } = options;

  const laravelPath = toApiPath(path);
  const url = buildUrl(path, searchParams, baseUrl);
  const { signal: requestSignal, cleanup } = createAbortSignal(
    timeoutMs,
    signal,
  );

  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  const isLaravel = options.baseUrl === undefined;
  const requestHeaders = isLaravel ? laravelProxyHeaders(headers) : new Headers(headers);
  if (body !== undefined && !isFormData && !requestHeaders.has("Content-Type")) {
    requestHeaders.set("Content-Type", "application/json");
  }
  if (!requestHeaders.has("Accept")) {
    requestHeaders.set("Accept", "application/json");
  }
  if (accessToken) {
    requestHeaders.set("Authorization", `Bearer ${accessToken}`);
  }

  try {
    const response = await fetch(url, {
      method,
      headers: requestHeaders,
      body: body === undefined ? undefined : isFormData ? convertApiFormDates(body) : JSON.stringify(convertApiDates(body, "out")),
      signal: requestSignal,
      // Browser never holds the Laravel token; server/BFF calls use Bearer header.
      credentials: "omit",
      cache: "no-store",
      ...(isLaravel ? { redirect: "error" as const } : {}),
    });

    const binaryType = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (response.ok && responseType === "image") {
      if (binaryType !== "image/jpeg" && binaryType !== "image/png") {
        throw new ApiError({ message: "Unexpected specimen file type", status: 502, code: "SERVER" });
      }
      return { data: await response.arrayBuffer(), contentType: binaryType } as TResponse;
    }
    if (response.ok && responseType === "binary" && (binaryType === "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" || binaryType === "application/pdf")) {
      return {
        data: await response.arrayBuffer(),
        contentDisposition: response.headers.get("content-disposition"),
        contentType: binaryType,
      } as TResponse;
    }
    const payload = convertApiDates(await parseResponseBody(response), "in");

    if (!response.ok) {
      const message = extractMessage(
        payload,
        `Request failed with status ${response.status}`,
      );
      logLaravelFailure({
        method,
        path: laravelPath,
        status: response.status,
        message,
      });
      throw new ApiError({
        message,
        status: response.status,
        code: mapStatusToApiErrorCode(response.status),
        details: isLaravelEnvelope(payload) ? payload.errors : payload,
        upstream: {
          path: laravelPath,
          method,
          status: response.status,
          message,
        },
      });
    }

    if (expectEnvelope && isLaravelEnvelope(payload)) {
      if (!payload.success) {
        logLaravelFailure({
          method,
          path: laravelPath,
          status: response.status,
          message: payload.message,
        });
        throw new ApiError({
          message: payload.message || "Request failed",
          status: response.status,
          code: mapStatusToApiErrorCode(response.status || 400),
          details: payload.errors,
          upstream: {
            path: laravelPath,
            method,
            status: response.status,
            message: payload.message,
          },
        });
      }
      if (responseType === "binary" || responseType === "image") {
        throw new ApiError({ message: responseType === "image" ? "Unexpected specimen file type" : "Unexpected export response", status: 502, code: "UNEXPECTED" });
      }
      return (includeStatus ? { data: payload.data, status: response.status } : includeRetryAfter ? { data: payload.data, retryAfter: response.headers.get("retry-after") } : payload.data) as TResponse;
    }

    if (responseType === "binary" || responseType === "image") {
      throw new ApiError({ message: responseType === "image" ? "Unexpected specimen file type" : "Unexpected export response", status: 502, code: "UNEXPECTED" });
    }
    return (includeRetryAfter ? { data: payload, retryAfter: response.headers.get("retry-after") } : payload) as TResponse;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }

    if (signal?.aborted) {
      throw error instanceof DOMException && error.name === "AbortError"
        ? error
        : new DOMException("Aborted", "AbortError");
    }

    if (
      error instanceof DOMException &&
      (error.name === "TimeoutError" || error.name === "AbortError")
    ) {
      logLaravelFailure({ method, path: laravelPath, message: "timeout" });
      throw toTimeoutApiError(error, { path: laravelPath, method });
    }

    if (error instanceof TypeError) {
      logLaravelFailure({ method, path: laravelPath, message: "network" });
      throw toNetworkApiError(error, { path: laravelPath, method });
    }

    logLaravelFailure({ method, path: laravelPath, message: "network" });
    throw toNetworkApiError(error, { path: laravelPath, method });
  } finally {
    cleanup();
  }
}

export const api = {
  get: <T>(path: string, options?: Omit<ApiRequestOptions, "method" | "body">) =>
    apiClient<T>(path, { ...options, method: "GET" }),
  post: <T>(
    path: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, "method" | "body">,
  ) => apiClient<T>(path, { ...options, method: "POST", body }),
  put: <T>(
    path: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, "method" | "body">,
  ) => apiClient<T>(path, { ...options, method: "PUT", body }),
  patch: <T>(
    path: string,
    body?: unknown,
    options?: Omit<ApiRequestOptions, "method" | "body">,
  ) => apiClient<T>(path, { ...options, method: "PATCH", body }),
  delete: <T>(
    path: string,
    options?: Omit<ApiRequestOptions, "method" | "body">,
  ) => apiClient<T>(path, { ...options, method: "DELETE" }),
};
