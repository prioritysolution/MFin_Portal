/**
 * Browser-safe Default Accounting Settings helpers.
 * Calls Next.js BFF only — never Laravel and never the Bearer token.
 */

import { endpoints } from "@/lib/api/endpoints";
import type {
  AcctDefaultSetting,
  AcctDefaultUpdateInput,
} from "@/features/master/acct-default/types/acct-default.types";

export type AcctDefaultClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

type Envelope<T> = {
  success?: boolean;
  message?: string;
  data?: T;
  errors?: unknown;
};

async function parseEnvelope<T>(response: Response): Promise<T> {
  let payload: Envelope<T> = {};
  try {
    payload = (await response.json()) as Envelope<T>;
  } catch {
    payload = {};
  }

  if (!response.ok || payload.success === false) {
    const error: AcctDefaultClientError = {
      status: response.status || 500,
      message: payload.message || `Request failed (${response.status})`,
      details: payload.errors ?? null,
      code:
        response.status === 401
          ? "UNAUTHORIZED"
          : response.status === 403
            ? "FORBIDDEN"
            : response.status === 422
              ? "VALIDATION"
              : response.status === 404
                ? "NOT_FOUND"
                : "UNEXPECTED",
    };
    throw error;
  }

  return payload.data as T;
}

export function isAcctDefaultClientError(
  value: unknown,
): value is AcctDefaultClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as AcctDefaultClientError).message === "string"
  );
}

export async function fetchAcctDefaults(
  signal?: AbortSignal,
): Promise<AcctDefaultSetting[]> {
  const response = await fetch(endpoints.bff.acctDefault, {
    method: "GET",
    headers: { Accept: "application/json" },
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });
  const data = await parseEnvelope<AcctDefaultSetting[]>(response);
  return Array.isArray(data) ? data : [];
}

export async function updateAcctDefault(
  input: AcctDefaultUpdateInput,
): Promise<AcctDefaultSetting> {
  const response = await fetch(endpoints.bff.acctDefault, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    credentials: "same-origin",
    body: JSON.stringify(input),
  });
  return parseEnvelope<AcctDefaultSetting>(response);
}
