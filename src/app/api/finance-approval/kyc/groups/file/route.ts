import { listGroupKyc } from "@/features/onboarding/group-kyc/services/group-kyc.service";
import { GROUP_KYC_FILE_PATH, readGroupKycFile } from "@/features/onboarding/group-kyc/services/group-kyc-file.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const params = new URL(request.url).searchParams;
    const id = Number(params.get("group_kyc_id"));
    const path = params.get("path") ?? "";
    const groupId = Number(GROUP_KYC_FILE_PATH.exec(path)?.[1]);
    if (!Number.isSafeInteger(id) || id <= 0 || !Number.isSafeInteger(groupId)) {
      throw new ApiError({ message: "Invalid KYC file", status: 404, code: "NOT_FOUND" });
    }
    const result = await listGroupKyc({
      groupKycId: id,
      groupId,
      branchId: resolveBranchFilter(user, undefined),
      perPage: 1,
    }, true);
    const row = result.items.find((item) => item.groupKycId === id && item.groupId === groupId);
    if (!row?.isActive || row.verifyStatus !== 0 || (row.photoPath !== path && row.backPhotoPath !== path)) {
      throw new ApiError({ message: "KYC file not found", status: 404, code: "NOT_FOUND" });
    }
    return await readGroupKycFile(path);
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
