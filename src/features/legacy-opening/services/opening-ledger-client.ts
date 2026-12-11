import { endpoints } from "@/lib/api/endpoints";
import { clearDedupe, dedupeRequest } from "@/lib/client/request-dedupe";
import type {
  OpeningLedgerAddInput,
  OpeningLedgerEditInput,
  OpeningLedgerListQuery,
  OpeningLedgerMeta,
  OpeningLedgerRow,
  OpeningLedgerSaveInput,
} from "./opening-ledger.schemas";

export type OpeningLedgerListResult = {
  items: OpeningLedgerRow[];
  meta: OpeningLedgerMeta;
};

export type OpeningLedgerClientError = {
  status: number;
  message: string;
  details?: unknown;
};

type Envelope<T> = {
  success?: boolean;
  message?: string;
  data?: T;
  errors?: unknown;
};

async function readEnvelope<T>(response: Response): Promise<T> {
  let payload: Envelope<T> = {};
  try {
    payload = (await response.json()) as Envelope<T>;
  } catch {
    payload = {};
  }
  if (!response.ok || payload.success !== true || payload.data == null) {
    const error: OpeningLedgerClientError = {
      status: response.status || 500,
      message: payload.message || `Request failed (${response.status})`,
      details: payload.errors,
    };
    throw error;
  }
  return payload.data;
}

export function isOpeningLedgerClientError(
  value: unknown,
): value is OpeningLedgerClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as OpeningLedgerClientError).message === "string"
  );
}

function listParams(query: OpeningLedgerListQuery): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value != null && value !== "") {
      params.set(key, String(value));
    }
  }
  return params.toString();
}

export function fetchOpeningLedgerBalances(
  query: OpeningLedgerListQuery = {},
  signal?: AbortSignal,
): Promise<OpeningLedgerListResult> {
  const qs = listParams(query);
  return dedupeRequest(
    `opening:ledger-balances:${qs || "default"}`,
    async (upstreamSignal) => {
      const response = await fetch(
        `${endpoints.bff.openingLedgerBalances}${qs ? `?${qs}` : ""}`,
        {
          method: "GET",
          headers: { Accept: "application/json" },
          credentials: "same-origin",
          cache: "no-store",
          signal: upstreamSignal,
        },
      );
      return readEnvelope<OpeningLedgerListResult>(response);
    },
    { signal, ttlMs: 0, scope: "auth" },
  );
}

export async function addOpeningLedgerBalance(
  input: OpeningLedgerAddInput,
): Promise<OpeningLedgerRow> {
  const response = await fetch(endpoints.bff.openingLedgerBalances, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    credentials: "same-origin",
    body: JSON.stringify({ action: "add", ...input }),
  });
  const saved = await readEnvelope<OpeningLedgerRow>(response);
  clearDedupe();
  return saved;
}

export async function editOpeningLedgerBalance(
  input: OpeningLedgerEditInput,
): Promise<OpeningLedgerRow> {
  const response = await fetch(endpoints.bff.openingLedgerBalances, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    credentials: "same-origin",
    body: JSON.stringify({ action: "edit", ...input }),
  });
  const saved = await readEnvelope<OpeningLedgerRow>(response);
  clearDedupe();
  return saved;
}

export async function saveOpeningLedgerBalances(
  input: OpeningLedgerSaveInput,
): Promise<{ items: OpeningLedgerRow[]; count: number }> {
  const response = await fetch(endpoints.bff.openingLedgerBalances, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    credentials: "same-origin",
    body: JSON.stringify({ action: "save", ...input }),
  });
  const saved = await readEnvelope<{ items: OpeningLedgerRow[]; count: number }>(
    response,
  );
  clearDedupe();
  return saved;
}

export async function deleteOpeningLedgerBalances(
  ids: number[],
): Promise<{ ids: number[]; deleted_count: number }> {
  const response = await fetch(endpoints.bff.openingLedgerBalances, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    credentials: "same-origin",
    body: JSON.stringify({
      action: "delete",
      ...(ids.length === 1 ? { id: ids[0] } : { ids }),
    }),
  });
  const result = await readEnvelope<{ ids: number[]; deleted_count: number }>(
    response,
  );
  clearDedupe();
  return result;
}
