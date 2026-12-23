import "server-only";

import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { clearAuthSession, getAccessToken } from "@/lib/auth/session";
import type { LaravelResponse } from "@/types/api";
import type {
  Group,
  GroupListQuery,
  GroupListResult,
  GroupSaveInput,
  GroupStatus,
  GroupAdmissionFeeOptions,
} from "@/features/onboarding/group-management/types/group.types";

type RawGroup = Record<string, unknown>;

function getField(row: RawGroup, ...aliases: string[]): unknown {
  if (!row || typeof row !== "object") return undefined;
  for (const a of aliases) {
    if (row[a] !== undefined && row[a] !== null) return row[a];
  }
  const targets = new Set(aliases.map((a) => a.toLowerCase().replace(/_/g, "")));
  for (const [k, v] of Object.entries(row)) {
    if (v !== undefined && v !== null) {
      if (targets.has(k.toLowerCase().replace(/_/g, ""))) return v;
    }
  }
  return undefined;
}

function text(row: RawGroup, ...keys: string[]): string | null {
  const value = getField(row, ...keys);
  if (value == null) return null;
  if (typeof value === "string") return value.trim() !== "" ? value.trim() : null;
  if (typeof value === "number") return String(value);
  return null;
}

function numberValue(row: RawGroup, ...keys: string[]): number | null {
  const value = getField(row, ...keys);
  if (value == null) return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function bool(row: RawGroup, ...keys: string[]): boolean {
  const value = getField(row, ...keys);
  return value === true || value === 1 || value === "1" || value === "true";
}

function mapGroup(row: unknown): Group | null {
  if (!row || typeof row !== "object") return null;
  const raw = row as RawGroup;
  const groupId = numberValue(raw, "group_id", "groupId", "Group_Id");
  const branchId = numberValue(raw, "branch_id", "branchId", "Branch_Id");
  const groupName = text(raw, "group_name", "groupName", "Group_Name");
  if (groupId == null || branchId == null || !groupName) return null;

  const rawCode = getField(raw, "group_code", "groupCode", "Group_Code");

  return {
    groupId,
    groupCode: rawCode != null && String(rawCode).trim() !== "" ? String(rawCode).trim() : String(groupId),
    refCode: text(raw, "ref_code", "refCode", "Ref_Code"),
    groupName,
    branchId,
    branchCode: text(raw, "branch_code", "branchCode", "Branch_Code"),
    branchName: text(raw, "branch_name", "branchName", "Branch_Name") ?? "—",
    centerId: numberValue(raw, "center_id", "centerId", "Center_Id"),
    centerName: text(raw, "center_name", "centerName", "Center_Name"),
    formationDate: text(raw, "formation_date", "formationDate", "Formation_Date"),
    registrationNo: text(raw, "registration_no", "registrationNo", "Registration_No"),
    registrationDate: text(raw, "registration_date", "registrationDate", "Registration_Date"),
    memberNo: numberValue(raw, "member_no", "memberNo", "Member_No"),
    activeMembers: numberValue(raw, "active_members", "activeMembers", "Active_Members") ?? 0,
    groupTypeCd: numberValue(raw, "group_type_cd", "groupTypeCd", "Group_Type_Cd") ?? 1,
    groupTypeDesc: text(raw, "group_type_desc", "groupTypeDesc", "Group_Type_Desc") ?? "SHG",
    groupGenderCd: numberValue(raw, "group_gender_cd", "groupGenderCd", "Group_Gender_Cd"),
    groupGenderDesc: text(raw, "group_gender_desc", "groupGenderDesc", "Group_Gender_Desc"),
    meetingFrequencyCd: numberValue(raw, "meeting_frequency_cd", "meetingFrequencyCd", "Meeting_Frequency_Cd"),
    meetingFrequencyDesc: text(raw, "meeting_frequency_desc", "meetingFrequencyDesc", "Meeting_Frequency_Desc"),
    meetingDayCd: numberValue(raw, "meeting_day_cd", "meetingDayCd", "Meeting_Day_Cd"),
    meetingDayDesc: text(raw, "meeting_day_desc", "meetingDayDesc", "Meeting_Day_Desc"),
    meetingTime: text(raw, "meeting_time", "meetingTime", "Meeting_Time"),
    villageName: text(raw, "village_name", "villageName", "Village_Name"),
    gpName: text(raw, "gp_name", "gpName", "Gp_Name"),
    blockName: text(raw, "block_name", "blockName", "Block_Name"),
    districtName: text(raw, "district_name", "districtName", "District_Name"),
    stateCd: numberValue(raw, "state_cd", "stateCd", "State_Cd"),
    stateName: text(raw, "state_name", "stateName", "State_Name"),
    pinCode: text(raw, "pin_code", "pinCode", "Pin_Code"),
    presidentMemberId: numberValue(raw, "president_member_id", "presidentMemberId", "President_Member_Id"),
    presidentName: text(raw, "president_name", "presidentName", "President_Name"),
    secretaryMemberId: numberValue(raw, "secretary_member_id", "secretaryMemberId", "Secretary_Member_Id"),
    secretaryName: text(raw, "secretary_name", "secretaryName", "Secretary_Name"),
    treasurerMemberId: numberValue(raw, "treasurer_member_id", "treasurerMemberId", "Treasurer_Member_Id"),
    treasurerName: text(raw, "treasurer_name", "treasurerName", "Treasurer_Name"),
    bankName: text(raw, "bank_name", "bankName", "Bank_Name"),
    bankBranch: text(raw, "bank_branch", "bankBranch", "Bank_Branch"),
    bankAccountNo: text(raw, "bank_account_no", "bankAccountNo", "Bank_Account_No"),
    ifscCode: text(raw, "ifsc_code", "ifscCode", "Ifsc_Code"),
    savingsAmount: numberValue(raw, "savings_amount", "savingsAmount", "Savings_Amount"),
    internalLending: bool(raw, "internal_lending", "internalLending", "Internal_Lending"),
    grade: text(raw, "grade", "Grade"),
    gradeDate: text(raw, "grade_date", "gradeDate", "Grade_Date"),
    foId: numberValue(raw, "fo_id", "foId", "Fo_Id"),
    foCode: text(raw, "fo_code", "foCode", "Fo_Code"),
    foName: text(raw, "fo_name", "foName", "Fo_Name"),
    admFees: numberValue(raw, "adm_fees", "admFees", "Adm_Fees"),
    admFeePayModeCd: numberValue(raw, "adm_fee_pay_mode_cd", "admFeePayModeCd"),
    admFeeVoucherId: numberValue(raw, "adm_fee_voucher_id", "admFeeVoucherId"),
    admFeeVoucherNo: text(raw, "adm_fee_voucher_no", "admFeeVoucherNo"),
    remarks: text(raw, "remarks", "Remarks"),
    kycCount: numberValue(raw, "kyc_count", "kycCount", "Kyc_Count") ?? 0,
    kycVerifiedCount: numberValue(raw, "kyc_verified_count", "kycVerifiedCount", "Kyc_Verified_Count") ?? 0,
    kycPendingCount: numberValue(raw, "kyc_pending_count", "kycPendingCount", "Kyc_Pending_Count") ?? 0,
    statusCd: (numberValue(raw, "status_cd", "statusCd", "Status_Cd") ?? 1) as GroupStatus,
    statusDesc: text(raw, "status_desc", "statusDesc", "Status_Desc") ?? "Active",
    isActive: bool(raw, "is_active", "isActive", "Is_Active"),
    createdBy: (getField(raw, "created_by", "createdBy", "Created_By") as number | string | null) ?? null,
    createdByName: text(raw, "created_by_name", "createdByName"),
    createdAt: text(raw, "created_at", "createdAt", "Created_At"),
    updatedBy: (getField(raw, "updated_by", "updatedBy", "Updated_By") as number | string | null) ?? null,
    updatedByName: text(raw, "updated_by_name", "updatedByName"),
    updatedAt: text(raw, "updated_at", "updatedAt", "Updated_At"),
  };
}

export async function fetchGroupAdmissionFeeOptions(signal?: AbortSignal): Promise<GroupAdmissionFeeOptions> {
  return run(async (accessToken) => {
    const payload = await api.get<LaravelResponse<{ default_amount: number | string; payment_modes: { code: number | string; label: string }[] }>>(endpoints.group.admissionFeeOptions, { accessToken, expectEnvelope: false, signal });
    if (!payload?.success || !payload.data || !Array.isArray(payload.data.payment_modes)) {
      throw new ApiError({ message: "Unable to load group admission fee options", status: 502, code: "UNEXPECTED" });
    }
    const defaultAmount = Number(payload.data.default_amount);
    if (!Number.isFinite(defaultAmount) || defaultAmount < 0 || defaultAmount > 9999.99) throw new ApiError({ message: "Invalid group admission fee default", status: 502, code: "UNEXPECTED" });
    return { defaultAmount, paymentModes: payload.data.payment_modes.map((mode) => ({ code: Number(mode.code), label: String(mode.label) })).filter((mode) => [1, 3].includes(mode.code)) };
  });
}

async function token(): Promise<string> {
  const value = await getAccessToken();
  if (!value) throw new ApiError({ message: "Unauthorized", status: 401, code: "UNAUTHORIZED" });
  return value;
}

async function run<T>(callback: (accessToken: string) => Promise<T>): Promise<T> {
  try {
    return await callback(await token());
  } catch (error) {
    if (error instanceof ApiError && error.isUnauthorized) await clearAuthSession();
    throw error;
  }
}

export async function listGroups(
  query: GroupListQuery = {},
  signal?: AbortSignal,
): Promise<GroupListResult> {
  return run(async (accessToken) => {
    const payload = await api.get<LaravelResponse<RawGroup[]>>(endpoints.group.list, {
      accessToken,
      expectEnvelope: false,
      signal,
      searchParams: {
        page: query.page ?? 1,
        per_page: query.perPage ?? 50,
        group_id: query.groupId,
        keyword: query.keyword,
        exact_code: query.exactCode,
        match_mode: query.exactCode ? "exact" : undefined,
        branch_id: query.branchId,
        center_id: query.centerId,
        fo_id: query.foId,
        group_type_cd: query.groupTypeCd,
        status_cd: query.statusCd,
      },
    });
    if (payload?.success !== true || !Array.isArray(payload.data)) {
      throw new ApiError({ message: "Unexpected group list response", status: 502, code: "UNEXPECTED" });
    }
    if (query.exactCode && !payload.meta) {
      throw new ApiError({ message: "Exact group lookup pagination is unavailable", status: 502, code: "UNEXPECTED" });
    }
    const items = Array.isArray(payload?.data)
      ? payload.data.flatMap((row) => {
          const group = mapGroup(row);
          return group ? [group] : [];
        })
      : [];
    if (query.exactCode && items.length !== payload.data.length) {
      throw new ApiError({ message: "Unexpected exact group lookup response", status: 502, code: "UNEXPECTED" });
    }
    const rawMeta = payload?.success === true ? payload.meta : undefined;
    const total = numberValue(rawMeta ?? {}, "total") ?? items.length;
    const page = numberValue(rawMeta ?? {}, "page") ?? query.page ?? 1;
    const perPage = numberValue(rawMeta ?? {}, "per_page", "perPage") ?? query.perPage ?? 50;
    return {
      items,
      meta: {
        total,
        page,
        perPage,
        lastPage: numberValue(rawMeta ?? {}, "last_page", "lastPage") ?? Math.max(1, Math.ceil(total / perPage)),
        hasMore: bool(rawMeta ?? {}, "has_more", "hasMore"),
      },
    };
  });
}

function addField(
  target: Record<string, unknown>,
  snakeKey: string,
  value: unknown,
  includeNull = false,
) {
  if (value === undefined) return;
  if (value === null && !includeNull) return;
  target[snakeKey] = value;
}

export async function saveGroup(
  input: GroupSaveInput,
): Promise<{ item: Group | null; message: string }> {
  return run(async (accessToken) => {
    const { groupId, ...body } = input;
    const isEdit = groupId != null;

    const requestBody: Record<string, unknown> = {
      ...(isEdit ? { group_id: groupId } : {}),
      group_name: body.groupName,
      branch_id: body.branchId,
      group_type_cd: body.groupTypeCd,
    };

    const optionalFields: Array<[string, unknown]> = [
      ["ref_code", body.refCode],
      ["center_id", body.centerId],
      ["formation_date", body.formationDate],
      ["registration_no", body.registrationNo],
      ["registration_date", body.registrationDate],
      ["member_no", body.memberNo],
      ["group_gender_cd", body.groupGenderCd],
      ["meeting_frequency_cd", body.meetingFrequencyCd],
      ["meeting_day_cd", body.meetingDayCd],
      ["meeting_time", body.meetingTime],
      ["village_name", body.villageName],
      ["gp_name", body.gpName],
      ["block_name", body.blockName],
      ["district_name", body.districtName],
      ["state_cd", body.stateCd],
      ["pin_code", body.pinCode],
      ["fo_id", body.foId],
      ["bank_name", body.bankName],
      ["bank_branch", body.bankBranch],
      ["bank_account_no", body.bankAccountNo],
      ["ifsc_code", body.ifscCode ? body.ifscCode.toUpperCase() : body.ifscCode],
      ["savings_amount", body.savingsAmount],
      ["grade", body.grade ? body.grade.toUpperCase() : body.grade],
      ["grade_date", body.gradeDate],
      ["adm_fees", body.admFees],
      ["adm_fee_pay_mode_cd", body.admFeePayModeCd],
      ["remarks", body.remarks],
    ];

    for (const [key, val] of optionalFields) {
      addField(requestBody, key, val, isEdit);
    }

    if (body.internalLending !== undefined) {
      requestBody.internal_lending = Boolean(body.internalLending);
    }

    if (isEdit) {
      addField(requestBody, "president_member_id", body.presidentMemberId, true);
      addField(requestBody, "secretary_member_id", body.secretaryMemberId, true);
      addField(requestBody, "treasurer_member_id", body.treasurerMemberId, true);
    } else {
      if (body.statusCd != null) requestBody.status_cd = body.statusCd;
      if (body.isActive != null) requestBody.is_active = body.isActive;
    }

    const endpoint = isEdit ? endpoints.group.edit : endpoints.group.add;
    const payload = await api.post<LaravelResponse<RawGroup>>(endpoint, requestBody, {
      accessToken,
      expectEnvelope: false,
    });
    if (!payload?.success) {
      throw new ApiError({
        message: payload?.message || "Failed to save group",
        status: 422,
        code: "VALIDATION",
      });
    }
    return {
      item: mapGroup(payload.data),
      message:
        payload.message ||
        (isEdit ? "Group updated successfully" : "Group created successfully"),
    };
  });
}

export async function changeGroupStatus(
  groupId: number,
  statusCd: GroupStatus,
): Promise<{ item: Group | null; message: string }> {
  return run(async (accessToken) => {
    const payload = await api.post<LaravelResponse<RawGroup>>(
      endpoints.group.status,
      {
        group_id: groupId,
        status_cd: statusCd,
      },
      { accessToken, expectEnvelope: false },
    );
    if (!payload?.success) {
      throw new ApiError({
        message: payload?.message || "Unable to change group status",
        status: 422,
        code: "VALIDATION",
      });
    }
    return {
      item: mapGroup(payload.data),
      message: payload.message || "Group status updated successfully",
    };
  });
}
