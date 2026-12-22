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
      const params = new URL(request.url).searchParams;
      const rawId = params.get("inspection_id");
      const inspectionId = Number(rawId);
      const rawIndex = params.get("evidence_index");
      const evidenceIndex = rawIndex === null ? undefined : Number(rawIndex);

      if (!Number.isSafeInteger(inspectionId) || inspectionId <= 0) {
        throw new ApiError({
          message: "Valid inspection_id is required",
          status: 422,
          code: "VALIDATION",
        });
      }
      if (evidenceIndex !== undefined && (!rawIndex?.match(/^\d+$/) || !Number.isSafeInteger(evidenceIndex) || evidenceIndex > 9)) {
        throw new ApiError({ message: "Invalid evidence_index", status: 422, code: "VALIDATION" });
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

      const inspection = accessible.items.find((item) => item.inspection_id === inspectionId);
      if (!inspection || (evidenceIndex !== undefined && !inspection.evidence_files?.[evidenceIndex])) {
        throw new ApiError({
          message: "Verification photograph not found or access denied",
          status: 404,
          code: "NOT_FOUND",
        });
      }

      const photo = await getLoanInspectionPhoto(inspectionId, request.signal, evidenceIndex);
      return new NextResponse(photo.body, {
        headers: {
          "Content-Type": photo.contentType,
          "Cache-Control": "private, no-store, max-age=0",
          "X-Content-Type-Options": "nosniff",
          ...(evidenceIndex !== undefined ? { "Content-Disposition": "attachment" } : {}),
        },
      });
    } catch (error) {
      return toBffErrorResponse(error);
    }
  });
}
