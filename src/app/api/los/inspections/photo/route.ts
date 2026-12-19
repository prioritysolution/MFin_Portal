import { NextResponse } from "next/server";
import {
  getLoanInspectionPhoto,
  listLoanInspections,
} from "@/features/los/services/los.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { withRequestSessionCache } from "@/lib/auth/session";

export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      const user = await requireSessionUser();
      const rawId = new URL(request.url).searchParams.get("inspection_id");
      const inspectionId = Number(rawId);

      if (!Number.isSafeInteger(inspectionId) || inspectionId <= 0) {
        throw new ApiError({
          message: "Valid inspection_id is required",
          status: 422,
          code: "VALIDATION",
        });
      }

      const branchId = resolveBranchFilter(user, undefined);
      const accessible = await listLoanInspections(
        {
          inspection_id: inspectionId,
          branch_id: branchId,
          page: 1,
          per_page: 1,
        },
        request.signal,
      );

      if (!accessible.items.some((item) => item.inspection_id === inspectionId)) {
        throw new ApiError({
          message: "Verification photograph not found or access denied",
          status: 404,
          code: "NOT_FOUND",
        });
      }

      const photo = await getLoanInspectionPhoto(inspectionId, request.signal);
      return new NextResponse(photo.body, {
        headers: {
          "Content-Type": photo.contentType,
          "Cache-Control": "private, no-store, max-age=0",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch (error) {
      return toBffErrorResponse(error);
    }
  });
}
