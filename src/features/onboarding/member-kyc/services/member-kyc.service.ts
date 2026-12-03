import "server-only";

import { api } from "@/lib/api/client";
import { endpoints, joinApiUrl } from "@/lib/api/endpoints";
import {
  ApiError,
  mapStatusToApiErrorCode,
  toNetworkApiError,
  toTimeoutApiError,
} from "@/lib/api/errors";
import { env } from "@/lib/config/env";
import { clearAuthSession, getAccessToken } from "@/lib/auth/session";
import { apiDateToIso, isoDateToApi } from "@/lib/date-format";
import type { LaravelResponse } from "@/types/api";
import type {
  KycAddInput,
  KycEditInput,
  KycStatusInput,
  KycVerifyInput,
  KycVerifyStatus,
  MemberKycDocument,
  MemberKycListQuery,
  MemberKycListResult,
} from "@/features/onboarding/member-kyc/types/member-kyc.types";

type Raw = Record<string, unknown>;

function getField(row: Raw, ...aliases: string[]): unknown {
  for (const alias of aliases) {
    if (row[alias] !== undefined && row[alias] !== null) return row[alias];
  }
  const targets = new Set(aliases.map((alias) => alias.toLowerCase().replace(/_/g, "")));
  for (const [key, value] of Object.entries(row)) {
    if (value == null) continue;
    if (targets.has(key.toLowerCase().replace(/_/g, ""))) return value;
  }
  return undefined;
}

function text(row: Raw, ...keys: string[]): string | null {
  const value = getField(row, ...keys);
  if (value == null) return null;
  const next = String(value).trim();
  return next === "" ? null : next;
}

function numberValue(row: Raw, ...keys: string[]): number | null {
  const value = getField(row, ...keys);
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function boolValue(row: Raw, ...keys: string[]): boolean {
  const value = getField(row, ...keys);
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  if (typeof value === "string") return value === "1" || value.toLowerCase() === "true";
  return false;
}

function mapDocument(row: Raw): MemberKycDocument {
  const verify = numberValue(row, "verify_status") ?? 0;
  return {
    memberKycId: numberValue(row, "member_kyc_id") ?? 0,
    memberId: numberValue(row, "member_id") ?? 0,
    memberCode: text(row, "member_code"),
    refCode: text(row, "ref_code"),
    memberName: text(row, "member_name") ?? "",
    mobileNo: text(row, "mobile_no"),
    memberStatusCd: numberValue(row, "member_status_cd"),
    memberStatusDesc: text(row, "member_status_desc"),
    branchId: numberValue(row, "branch_id"),
    branchCode: text(row, "branch_code"),
    branchName: text(row, "branch_name"),
    docTypeCd: numberValue(row, "doc_type_cd") ?? 0,
    docTypeDesc: text(row, "doc_type_desc"),
    kycNo: text(row, "kyc_no") ?? "",
    kycNoMasked: text(row, "kyc_no_masked"),
    issueDate: apiDateToIso(text(row, "issue_date")),
    expiryDate: apiDateToIso(text(row, "expiry_date")),
    isExpired: boolValue(row, "is_expired"),
    verifyStatus: (verify === 1 || verify === 2 ? verify : 0) as KycVerifyStatus,
    verifyStatusDesc: text(row, "verify_status_desc"),
    verifyRemarks: text(row, "verify_remarks"),
    verifiedBy: text(row, "verified_by"),
    verifiedByName: text(row, "verified_by_name"),
    verifiedAt: apiDateToIso(text(row, "verified_at")),
    photoPath: text(row, "photo_path"),
    backPhotoPath: text(row, "back_photo_path"),
    isActive: boolValue(row, "is_active"),
    createdBy: text(row, "created_by"),
    createdByName: text(row, "created_by_name"),
    createdAt: apiDateToIso(text(row, "created_at")),
    updatedBy: text(row, "updated_by"),
    updatedAt: apiDateToIso(text(row, "updated_at")),
  };
}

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

export async function listMemberKyc(query: MemberKycListQuery = {}): Promise<MemberKycListResult> {
  return run(async (accessToken) => {
    const perPage = Math.min(200, Math.max(1, query.perPage ?? 50));
    const payload = await api.get<LaravelResponse<Raw[]>>(endpoints.memberKyc.list, {
      accessToken,
      expectEnvelope: false,
      searchParams: {
        page: query.page ?? 1,
        per_page: perPage,
        member_kyc_id: query.memberKycId,
        member_id: query.memberId,
        branch_id: query.branchId,
        doc_type_cd: query.docTypeCd,
        verify_status: query.verifyStatus,
        is_active: query.isActive == null ? undefined : query.isActive ? 1 : 0,
        keyword: query.keyword,
      },
    });
    assertSuccess(payload);
    const rows = Array.isArray(payload.data) ? payload.data : [];
    const meta = payload.meta;
    return {
      items: rows.map(mapDocument),
      meta: {
        total: meta?.total ?? rows.length,
        page: meta?.page ?? query.page ?? 1,
        perPage: meta?.per_page ?? perPage,
        lastPage: meta?.last_page ?? 1,
        hasMore: meta?.has_more ?? false,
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
    return { message: payload.message, items: rows.map(mapDocument) };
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
    return { message: payload.message, item: mapDocument(payload.data ?? {}) };
  });
}

export async function verifyMemberKyc(
  input: KycVerifyInput,
): Promise<{ message: string; items: MemberKycDocument[] }> {
  return run(async (accessToken) => {
    const payload = await api.post<LaravelResponse<Raw | Raw[]>>(
      endpoints.memberKyc.verify,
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
    return { message: payload.message, items: rows.map(mapDocument) };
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
    return { message: payload.message, item: mapDocument(payload.data ?? {}) };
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
): Promise<{
  body: ReadableStream<Uint8Array> | ArrayBuffer;
  contentType: string;
}> {
  return run(async (accessToken) => {
    const url = new URL(
      joinApiUrl(env.NEXT_PUBLIC_API_BASE_URL, endpoints.memberKyc.fileGet),
    );
    url.searchParams.set("member_id", String(memberId));
    url.searchParams.set("path", filePath);

    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "image/jpeg,image/png,application/pdf,*/*",
        },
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
          path: endpoints.memberKyc.fileGet,
          method: "GET",
        });
      }
      throw toNetworkApiError(error, {
        path: endpoints.memberKyc.fileGet,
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
          path: endpoints.memberKyc.fileGet,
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
