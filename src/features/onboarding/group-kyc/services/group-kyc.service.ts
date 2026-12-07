import "server-only";

import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { financeApprovalEndpoints } from "@/lib/api/finance-approval-endpoints";
import { ApiError } from "@/lib/api/errors";
import { clearAuthSession, getAccessToken } from "@/lib/auth/session";
import type { LaravelResponse } from "@/types/api";
import type {
  GroupKycDocument,
  GroupKycListQuery,
  GroupKycListResult,
  GroupKycSaveInput,
  GroupKycStatusInput,
  GroupKycVerifyInput,
} from "@/features/onboarding/group-kyc/types/group-kyc.types";
import { mapGroupKycDocument } from "../mappers/group-kyc.mapper";

type Raw = Record<string, unknown>;

async function run<T>(work: (accessToken: string) => Promise<T>): Promise<T> {
  const accessToken = await getAccessToken();
  if (!accessToken) {
    throw new ApiError({ message: "Unauthorized", status: 401, code: "UNAUTHORIZED" });
  }
  try {
    return await work(accessToken);
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) await clearAuthSession();
    throw error;
  }
}

function assertSuccess<T>(
  payload: LaravelResponse<T>,
): asserts payload is Extract<LaravelResponse<T>, { success: true }> {
  if (!payload.success) {
    throw new ApiError({
      message: payload.message || "Request failed",
      status: 422,
      code: "VALIDATION",
    });
  }
}

/** Laravel: GET /api/GroupKycList */
export async function listGroupKyc(query: GroupKycListQuery = {}, approval = false): Promise<GroupKycListResult> {
  return run(async (accessToken) => {
    const perPage = Math.min(200, Math.max(1, query.perPage ?? 50));
    const payload = await api.get<LaravelResponse<Raw[]>>(approval ? financeApprovalEndpoints.groupKyc.list : endpoints.groupKyc.list, {
      accessToken,
      expectEnvelope: false,
      searchParams: {
        page: query.page ?? 1,
        per_page: perPage,
        group_kyc_id: query.groupKycId,
        group_id: query.groupId,
        branch_id: query.branchId,
        doc_type_cd: query.docTypeCd,
        verify_status: approval ? 0 : query.verifyStatus,
        is_active: approval ? 1 : query.isActive == null ? undefined : query.isActive ? 1 : 0,
      },
    });
    assertSuccess(payload);
    const rows = Array.isArray(payload.data) ? payload.data : [];
    return { items: rows.map(mapGroupKycDocument), total: payload.meta?.total ?? rows.length };
  });
}

/** Laravel: POST /api/GroupKycAdd or /api/GroupKycEdit */
export async function saveGroupKyc(
  input: GroupKycSaveInput,
): Promise<{ message: string; item: GroupKycDocument }> {
  return run(async (accessToken) => {
    const body = {
      group_id: input.groupId,
      doc_type_cd: input.docTypeCd,
      kyc_no: input.kycNo,
      issue_date: input.issueDate,
      expiry_date: input.expiryDate,
      photo_path: input.photoPath,
      back_photo_path: input.backPhotoPath,
    };
    const payload = await api.post<LaravelResponse<Raw>>(
      input.groupKycId ? endpoints.groupKyc.edit : endpoints.groupKyc.add,
      input.groupKycId ? { ...body, group_kyc_id: input.groupKycId } : body,
      { accessToken, expectEnvelope: false },
    );
    assertSuccess(payload);
    return { message: payload.message, item: mapGroupKycDocument(payload.data ?? {}) };
  });
}

/** Laravel: POST /api/GroupKycVerify */
export async function verifyGroupKyc(
  input: GroupKycVerifyInput,
  approval = false,
): Promise<{ message: string; item: GroupKycDocument }> {
  return run(async (accessToken) => {
    const payload = await api.post<LaravelResponse<Raw>>(
      approval ? financeApprovalEndpoints.groupKyc.action : endpoints.groupKyc.verify,
      {
        group_kyc_id: input.groupKycId,
        verify_status: input.verifyStatus,
        remarks: input.remarks ?? null,
      },
      { accessToken, expectEnvelope: false },
    );
    assertSuccess(payload);
    return { message: payload.message, item: mapGroupKycDocument(payload.data ?? {}) };
  });
}

/** Laravel: POST /api/GroupKycStatus */
export async function changeGroupKycStatus(
  input: GroupKycStatusInput,
): Promise<{ message: string; item: GroupKycDocument }> {
  return run(async (accessToken) => {
    const payload = await api.post<LaravelResponse<Raw>>(
      endpoints.groupKyc.status,
      { group_kyc_id: input.groupKycId, is_active: input.isActive ? 1 : 0 },
      { accessToken, expectEnvelope: false },
    );
    assertSuccess(payload);
    return { message: payload.message, item: mapGroupKycDocument(payload.data ?? {}) };
  });
}
