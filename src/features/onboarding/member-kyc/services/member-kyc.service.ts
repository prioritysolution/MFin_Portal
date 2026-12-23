import "server-only";

import { api } from "@/lib/api/client";
import { laravelProxyHeaders } from "@/lib/api/laravel-proxy-key";
import { endpoints, joinApiUrl } from "@/lib/api/endpoints";
import { financeApprovalEndpoints } from "@/lib/api/finance-approval-endpoints";
import {
  ApiError,
  mapStatusToApiErrorCode,
  toNetworkApiError,
  toTimeoutApiError,
} from "@/lib/api/errors";
import { env } from "@/lib/config/env";
import { clearAuthSession, getAccessToken } from "@/lib/auth/session";
import { isoDateToApi } from "@/lib/date-format";
import type { LaravelResponse } from "@/types/api";
import type {
  KycAddInput,
  KycEditInput,
  KycStatusInput,
  KycVerifyInput,
  MemberKycDocument,
  MemberKycListQuery,
  MemberKycListResult,
} from "@/features/onboarding/member-kyc/types/member-kyc.types";
import { mapMemberKycDocument } from "../mappers/member-kyc.mapper";
import { parseKycCounts } from "./kyc-counts";

type Raw = Record<string, unknown>;

async function token(): Promise<string> {
  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new ApiError({ message: "Unauthorized", status: 401, code: "UNAUTHORIZED" });
  }
  return accessToken;
}

async function run<T>(work: (accessToken: string) => Promise<T>): Promise<T> {
  const accessToken = await token();
  try {
    return await work(accessToken);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) await clearAuthSession();
    throw error;
  }
}

function assertSuccess<T>(payload: LaravelResponse<T>): asserts payload is Extract<LaravelResponse<T>, { success: true }> {
  if (!payload.success) {
    throw new ApiError({
      message: payload.message || "Request failed",
      status: 422,
      code: "VALIDATION",
      details: "errors" in payload ? payload.errors : undefined,
    });
  }
}

export async function listMemberKyc(
  query: MemberKycListQuery = {},
  approval = false,
  signal?: AbortSignal,
): Promise<MemberKycListResult> {
  return run(async (accessToken) => {
    const perPage = Math.min(200, Math.max(1, query.perPage ?? 50));
    const payload = await api.get<LaravelResponse<Raw[]>>(approval ? financeApprovalEndpoints.memberKyc.list : endpoints.memberKyc.list, {
      accessToken,
      expectEnvelope: false,
      signal,
      searchParams: {
        page: query.page ?? 1,
        per_page: perPage,
        member_kyc_id: query.memberKycId,
        member_id: query.memberId,
        branch_id: query.branchId,
        doc_type_cd: query.docTypeCd,
        verify_status: approval ? 0 : query.verifyStatus,
        is_active: approval ? 1 : query.isActive == null ? undefined : query.isActive ? 1 : 0,
        keyword: query.keyword,
        include_status_counts: query.includeStatusCounts && !approval ? 1 : undefined,
      },
    });
    assertSuccess(payload);
    const rows = Array.isArray(payload.data) ? payload.data : [];
    const meta = payload.meta;
    const rawCounts = (meta as (typeof meta & { counts?: unknown }))?.counts;
    const counts = parseKycCounts(rawCounts);
    return {
      items: rows.map(mapMemberKycDocument),
      meta: {
        total: meta?.total ?? rows.length,
        page: meta?.page ?? query.page ?? 1,
        perPage: meta?.per_page ?? perPage,
        lastPage: meta?.last_page ?? 1,
        hasMore: meta?.has_more ?? false,
        ...(counts ? { counts } : {}),
      },
    };
  });
}

export async function addMemberKyc(input: KycAddInput): Promise<{ message: string; items: MemberKycDocument[] }> {
  return run(async (accessToken) => {
    const payload = await api.post<LaravelResponse<Raw[]>>(
      endpoints.memberKyc.add,
      {
        member_id: input.memberId,
        documents: input.documents.map((document) => ({
          doc_type_cd: document.docTypeCd,
          kyc_no: document.kycNo,
          issue_date: isoDateToApi(document.issueDate) ?? undefined,
          expiry_date: isoDateToApi(document.expiryDate) ?? undefined,
          photo_path: document.photoPath,
          back_photo_path: document.backPhotoPath,
        })),
      },
      { accessToken, expectEnvelope: false },
    );
    assertSuccess(payload);
    const rows = Array.isArray(payload.data) ? payload.data : [];
    return { message: payload.message, items: rows.map(mapMemberKycDocument) };
  });
}

export async function editMemberKyc(input: KycEditInput): Promise<{ message: string; item: MemberKycDocument }> {
  return run(async (accessToken) => {
    const body: Record<string, unknown> = { member_kyc_id: input.memberKycId };
    if (input.docTypeCd != null) body.doc_type_cd = input.docTypeCd;
    if (input.kycNo != null) body.kyc_no = input.kycNo;
    if ("issueDate" in input) body.issue_date = input.issueDate ? isoDateToApi(input.issueDate) : null;
    if ("expiryDate" in input) body.expiry_date = input.expiryDate ? isoDateToApi(input.expiryDate) : null;
    if ("photoPath" in input) body.photo_path = input.photoPath ?? null;
    if ("backPhotoPath" in input) body.back_photo_path = input.backPhotoPath ?? null;
    const payload = await api.post<LaravelResponse<Raw>>(endpoints.memberKyc.edit, body, {
      accessToken,
      expectEnvelope: false,
    });
    assertSuccess(payload);
    return { message: payload.message, item: mapMemberKycDocument(payload.data ?? {}) };
  });
}

export async function verifyMemberKyc(
  input: KycVerifyInput,
  approval = false,
): Promise<{ message: string; items: MemberKycDocument[] }> {
  return run(async (accessToken) => {
    const payload = await api.post<LaravelResponse<Raw | Raw[]>>(
      approval ? financeApprovalEndpoints.memberKyc.action : endpoints.memberKyc.verify,
      {
        member_kyc_id: input.memberKycId,
        member_kyc_ids: input.memberKycIds,
        verify_status: input.verifyStatus,
        remarks: input.remarks,
      },
      { accessToken, expectEnvelope: false },
    );
    assertSuccess(payload);
    const rows = Array.isArray(payload.data) ? payload.data : payload.data ? [payload.data] : [];
    return { message: payload.message, items: rows.map(mapMemberKycDocument) };
  });
}

export async function changeMemberKycStatus(
  input: KycStatusInput,
): Promise<{ message: string; item: MemberKycDocument }> {
  return run(async (accessToken) => {
    const payload = await api.post<LaravelResponse<Raw>>(
      endpoints.memberKyc.status,
      { member_kyc_id: input.memberKycId, is_active: input.isActive },
      { accessToken, expectEnvelope: false },
    );
    assertSuccess(payload);
    return { message: payload.message, item: mapMemberKycDocument(payload.data ?? {}) };
  });
}

const UPLOAD_SCAN_UNAVAILABLE_MESSAGE =
  "Document security scan service is currently unavailable. Please try again shortly.";

const ALLOWED_UPLOAD_SCAN_STATUSES = new Set(["not_scanned", "no_threat_detected"]);

function sanitizeScannerUnavailableMessage(message: string | undefined): string {
  const trimmed = message?.trim().replace(/\s+/g, " ") ?? "";
  if (
    !trimmed ||
    trimmed.length > 120 ||
    /[\\{}$<>]/.test(trimmed) ||
    trimmed.includes("/") ||
    /https?:\/\//i.test(trimmed)
  ) {
    return UPLOAD_SCAN_UNAVAILABLE_MESSAGE;
  }
  return trimmed;
}

/**
 * Forward multipart KYC file upload to Laravel `POST /api/MemberKycFileUpload`.
 */
export async function uploadMemberKycFile(
  memberId: number,
  file: File,
): Promise<{ message: string; path: string; url?: string; scanStatus?: string }> {
  return run(async (accessToken) => {
    const form = new FormData();
    form.set("member_id", String(memberId));
    form.set("file", file, file.name || "document");

    let payload: LaravelResponse<{
      path?: unknown;
      url?: unknown;
      scan_status?: unknown;
    }>;
    try {
      payload = await api.post<
        LaravelResponse<{ path?: unknown; url?: unknown; scan_status?: unknown }>
      >(endpoints.memberKyc.fileUpload, form, {
        accessToken,
        expectEnvelope: false,
      });
    } catch (error) {
      if (error instanceof ApiError && error.status === 503) {
        throw new ApiError({
          message: sanitizeScannerUnavailableMessage(error.message),
          status: 503,
          code: "NETWORK",
          upstream: error.upstream,
        });
      }
      throw error;
    }

    assertSuccess(payload);

    const filePath =
      typeof payload.data?.path === "string" ? payload.data.path.trim() : "";
    const scanStatus =
      typeof payload.data?.scan_status === "string"
        ? payload.data.scan_status.trim()
        : undefined;
    const rawUrl =
      typeof payload.data?.url === "string" ? payload.data.url.trim() : "";
    const fileUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : undefined;

    if (!filePath || (scanStatus && !ALLOWED_UPLOAD_SCAN_STATUSES.has(scanStatus))) {
      throw new ApiError({
        message: "Unexpected upload response",
        status: 502,
        code: "UNEXPECTED",
      });
    }

    return {
      message: payload.message || "Image uploaded",
      path: filePath,
      url: fileUrl,
      scanStatus,
    };
  });
}

const ALLOWED_FILE_CONTENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "application/pdf",
]);

function fallbackContentTypeForPath(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".pdf")) return "application/pdf";
  return "image/jpeg";
}

/**
 * Fetch private KYC file stream from Laravel `GET /api/MemberKycFileGet`.
 */
export async function getMemberKycFile(
  memberId: number,
  filePath: string,
  approval = false,
): Promise<{
  body: ReadableStream<Uint8Array> | ArrayBuffer;
  contentType: string;
}> {
  return run(async (accessToken) => {
    const endpoint = approval ? financeApprovalEndpoints.memberKyc.file : endpoints.memberKyc.fileGet;
    const url = new URL(
      joinApiUrl(env.NEXT_PUBLIC_API_BASE_URL, endpoint),
    );
    url.searchParams.set("member_id", String(memberId));
    url.searchParams.set("path", filePath);

    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers: laravelProxyHeaders({
          Authorization: `Bearer ${accessToken}`,
          Accept: "image/jpeg,image/png,application/pdf,*/*",
        }),
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(20_000),
      });
    } catch (error) {
      if (
        error instanceof DOMException &&
        (error.name === "TimeoutError" || error.name === "AbortError")
      ) {
        throw toTimeoutApiError(error, {
          path: endpoint,
          method: "GET",
        });
      }
      throw toNetworkApiError(error, {
        path: endpoint,
        method: "GET",
      });
    }

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as
        | { message?: unknown; errors?: unknown }
        | null;
      const message =
        typeof payload?.message === "string" && payload.message.trim()
          ? payload.message.trim()
          : response.status === 404
            ? "File not found"
            : `Request failed with status ${response.status}`;

      throw new ApiError({
        message,
        status: response.status,
        code: mapStatusToApiErrorCode(response.status),
        details: payload?.errors,
        upstream: {
          path: endpoint,
          method: "GET",
          status: response.status,
          message,
        },
      });
    }

    const rawType = (response.headers.get("content-type") ?? "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    const contentType = ALLOWED_FILE_CONTENT_TYPES.has(rawType)
      ? rawType
      : rawType === "application/octet-stream" || rawType === ""
        ? fallbackContentTypeForPath(filePath)
        : "";

    if (!contentType) {
      throw new ApiError({
        message: "Unexpected file response",
        status: 502,
        code: "UNEXPECTED",
      });
    }

    return {
      body: response.body ?? (await response.arrayBuffer()),
      contentType,
    };
  });
}
