import "server-only";

import { toBffErrorResponse } from "@/lib/api/bff-response";
import { financeApprovalBffPath, financeApprovalEndpoints as approval } from "@/lib/api/finance-approval-endpoints";
import { ApiError, toNetworkApiError, toTimeoutApiError } from "@/lib/api/errors";
import { requireAuthSession } from "@/lib/auth/bff-scope";
import { clearAuthSession, getAccessToken } from "@/lib/auth/session";
import { env } from "@/lib/config/env";
import { requireSavingsTransactionWrites, requireVerifiedFinancialWrites } from "@/lib/api/verified-financial-writes";
import { approvalQueueEnvelopeSchema } from "../schemas/finance-approval.schema";
import { laravelProxyHeaders } from "@/lib/api/laravel-proxy-key";
import type { FinanceApprovalPage, VoucherApprovalPage } from "../types/finance-approval.types";

type Queue = FinanceApprovalPage | "loan" | "kyc/members" | "kyc/groups";
type ApprovalPath = `${Queue}/action` | `${VoucherApprovalPage}/details` | `${VoucherApprovalPage}/submit`
  | "loan/preview" | "kyc/members/file";

const queueEndpoints = {
  "kyc/members": approval.memberKyc.list,
  "kyc/groups": approval.groupKyc.list,
  membership: approval.membershipList,
  deposit: approval.depositList,
  loan: approval.loan.list,
  voucher: approval.voucher.list,
  banking: approval.banking.list,
  investment: approval.investment.list,
  borrowings: approval.borrowings.list,
} satisfies Record<Queue, string>;

const fileTypes = new Set(["image/jpeg", "image/png", "application/pdf"]);
const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

function approvalUpstreamUrl(baseUrl: string, endpoint: string, search: string): URL {
  const base = new URL(baseUrl);
  if ((base.protocol !== "http:" && base.protocol !== "https:") || base.username || base.password) {
    throw new Error("Invalid Laravel base URL");
  }
  const deployment = base.pathname.replace(/\/+$/, "").replace(/\/api$/i, "");
  base.pathname = deployment + endpoint;
  base.search = search;
  base.hash = "";
  return base;
}

function queueError(status: number, code: string, message: string) {
  return Response.json({ success: false, message, code, errors: null, data: null }, {
    status,
    headers: privateHeaders,
  });
}

export async function proxyApprovalQueue(request: Request, queue: string): Promise<Response> {
  if (!Object.hasOwn(queueEndpoints, queue)) {
    return queueError(404, "UNKNOWN_APPROVAL_QUEUE", "Approval queue not found");
  }
  const endpoint = queueEndpoints[queue as Queue];

  try {
    const accessToken = await getAccessToken();
    if (!accessToken) return queueError(401, "UNAUTHENTICATED", "Sign in to view approvals");

    const incoming = new URL(request.url);
    let url: URL;
    try {
      url = approvalUpstreamUrl(env.NEXT_PUBLIC_API_BASE_URL, endpoint, incoming.search);
      if (url.href === incoming.href) throw new Error("Laravel approval upstream points to the portal");
    } catch {
      return queueError(502, "APPROVAL_UPSTREAM_CONFIG", "The Laravel base URL is invalid");
    }

    let upstream: Response;
    try {
      upstream = await fetch(url, {
        headers: laravelProxyHeaders({ Accept: "application/json", Authorization: `Bearer ${accessToken}` }),
        credentials: "omit",
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(10_000)]),
      });
    } catch (error) {
      console.error("Approval queue connection failed", { endpoint, name: error instanceof Error ? error.name : "Unknown" });
      return queueError(502, "APPROVAL_UPSTREAM_CONNECTION", "Could not reach the Laravel approval API");
    }

    if (upstream.status === 401) await clearAuthSession();
    let body: unknown;
    try {
      body = await upstream.json();
    } catch {
      console.error("Approval queue returned a non-JSON response", { endpoint, status: upstream.status });
      return queueError(502, "APPROVAL_UPSTREAM_RESPONSE", `Laravel returned HTTP ${upstream.status} without JSON`);
    }
    if (upstream.ok && !approvalQueueEnvelopeSchema.safeParse(body).success) {
      return queueError(502, "APPROVAL_UPSTREAM_PAYLOAD", "Laravel returned an invalid approval list");
    }

    return Response.json(body, { status: upstream.status, headers: privateHeaders });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}

function mediaType(value: string | null) {
  return value?.split(";")[0].trim().toLowerCase() || "";
}

function jsonType(value: string) {
  return value === "application/json" || /^application\/[a-z0-9.+-]+\+json$/.test(value);
}

export async function proxyFinanceApproval(request: Request, path: ApprovalPath, fileType?: string): Promise<Response> {
  try {
    const session = await requireAuthSession();
    const incoming = new URL(request.url);
    const url = approvalUpstreamUrl(env.NEXT_PUBLIC_API_BASE_URL, financeApprovalBffPath + "/" + path, incoming.search);
    if (url.href === incoming.href) {
      throw new ApiError({ message: "Laravel approval upstream points to the portal", status: 502, code: "UNEXPECTED" });
    }

    const headers = laravelProxyHeaders({
      Authorization: "Bearer " + session.token,
      Accept: "application/json",
    });
    let body: string | undefined;
    if (request.method === "POST") {
      if (!jsonType(mediaType(request.headers.get("content-type")))) {
        return Response.json({ success: false, message: "Content-Type must be application/json" }, { status: 415 });
      }
      headers.set("Content-Type", "application/json");
      body = await request.text();
      if (path === "deposit/action") {
        let decision: unknown;
        try {
          decision = JSON.parse(body);
        } catch {
          throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid deposit approval decision" });
        }
        const itemType = decision && typeof decision === "object" && !Array.isArray(decision)
          ? (decision as Record<string, unknown>).item_type
          : undefined;
        if (itemType !== "deposit_account" && itemType !== "savings_transaction" && itemType !== "td_settlement" && itemType !== "savings_closure") {
          throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid deposit approval item type" });
        }
        if (itemType === "savings_transaction") await requireSavingsTransactionWrites();
        if (itemType === "td_settlement") await requireVerifiedFinancialWrites("td_settlement_writes");
      }
    }

    const timeout = AbortSignal.timeout(30_000);
    let upstream: Response;
    try {
      upstream = await fetch(url, {
        method: request.method === "POST" ? "POST" : "GET",
        headers,
        body,
        credentials: "omit",
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.any([request.signal, timeout]),
      });
    } catch (error) {
      throw timeout.aborted ? toTimeoutApiError(error) : toNetworkApiError(error);
    }
    if (upstream.status === 401) await clearAuthSession();

    const responseHeaders = new Headers(privateHeaders);
    const status = upstream.status;
    if (status === 204 || status === 205 || status === 304) {
      return new Response(null, { status, headers: responseHeaders });
    }

    const type = mediaType(upstream.headers.get("content-type"));
    if (jsonType(type) && (!fileType || !upstream.ok)) {
      responseHeaders.set("Content-Type", type);
      return new Response(upstream.body, { status, headers: responseHeaders });
    }

    const safeFileType = fileTypes.has(type) ? type : type === "application/octet-stream" || type === "" ? fileType : null;
    if (upstream.ok && fileType && safeFileType) {
      responseHeaders.set("Content-Type", safeFileType);
      return new Response(upstream.body, { status, headers: responseHeaders });
    }

    await upstream.body?.cancel().catch(() => undefined);
    return Response.json(
      { success: false, message: upstream.ok ? "Unexpected Laravel approval response" : "Laravel approval request failed" },
      { status: upstream.ok ? 502 : status, headers: responseHeaders },
    );
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
