import { endpoints } from "@/lib/api/endpoints";
import type {
  FinanceApprovalActionInput,
  FinanceApprovalActionResult,
  FinanceApprovalListQuery,
  FinanceApprovalListResult,
} from "../types/finance-approval.types";

export type FinanceApprovalClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

type Envelope<T> = {
  success?: boolean;
  message?: string;
  data?: T;
  code?: string;
  errors?: unknown;
};

async function readEnvelope<T>(response: Response): Promise<Envelope<T>> {
  let payload: Envelope<T> = {};
  try {
    payload = (await response.json()) as Envelope<T>;
  } catch {
    payload = {};
  }
  if (!response.ok || payload.success === false) {
    throw {
      status: response.status || 500,
      message: payload.message || `Request failed (${response.status})`,
      code: payload.code,
      details: payload.errors,
    } satisfies FinanceApprovalClientError;
  }
  return payload;
}

export function isFinanceApprovalClientError(
  value: unknown,
): value is FinanceApprovalClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "message" in value &&
    typeof (value as FinanceApprovalClientError).message === "string"
  );
}

function withQuery(query: FinanceApprovalListQuery): string {
  const params = new URLSearchParams();
  const values: Record<string, string | number | undefined> = {
    item_type: query.itemType,
    branch_id: query.branchId,
    keyword: query.keyword,
    page: query.page,
    per_page: query.perPage,
  };
  for (const [key, value] of Object.entries(values)) {
    if (value != null && value !== "") params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `${endpoints.bff.financeApproval}?${text}` : endpoints.bff.financeApproval;
}

export async function fetchFinanceApprovals(
  query: FinanceApprovalListQuery,
): Promise<FinanceApprovalListResult> {
  const response = await fetch(withQuery(query), {
    method: "GET",
    headers: { Accept: "application/json" },
    credentials: "same-origin",
    cache: "no-store",
  });
  const payload = await readEnvelope<FinanceApprovalListResult>(response);
  return payload.data ?? {
    items: [],
    meta: {
      total: 0,
      page: query.page ?? 1,
      perPage: query.perPage ?? 50,
      lastPage: 1,
      hasMore: false,
    },
  };
}

export async function submitFinanceApprovalAction(
  input: FinanceApprovalActionInput,
): Promise<FinanceApprovalActionResult> {
  const response = await fetch(endpoints.bff.financeApproval, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    credentials: "same-origin",
    body: JSON.stringify(input),
  });
  const payload = await readEnvelope<unknown>(response);
  return {
    message: payload.message || "Finance approval updated successfully",
    data: payload.data,
  };
}
