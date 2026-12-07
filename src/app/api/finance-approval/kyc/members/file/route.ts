import { proxyFinanceApproval } from "@/features/finance-approval/services/finance-approval-proxy.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const memberId = Number(params.get("member_id"));
    const path = params.get("path") ?? "";
    const match = /^kyc\/([1-9]\d*)\/[A-Za-z0-9._-]+\.(jpg|jpeg|png|pdf)$/i.exec(path);
    if (!Number.isSafeInteger(memberId) || memberId <= 0 || !match || Number(match[1]) !== memberId || path.includes("..")) {
      throw new ApiError({ message: "Invalid KYC file", status: 404, code: "NOT_FOUND" });
    }

    const extension = match[2].toLowerCase();
    const fileType = extension === "pdf" ? "application/pdf" : extension === "png" ? "image/png" : "image/jpeg";
    return await proxyFinanceApproval(request, "kyc/members/file", fileType);
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
