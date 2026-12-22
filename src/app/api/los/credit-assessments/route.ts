import { NextResponse } from "next/server";
import { createCreditAssessment, getLoanApplication, listCreditAssessments } from "@/features/los/services/los.service";
import { creditAssessmentRequestSchema } from "@/features/los/schemas/credit-assessment.schema";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { requireSessionUser } from "@/lib/auth/bff-scope";
import { withRequestSessionCache } from "@/lib/auth/session";
import type { AuthUser } from "@/features/auth/types/auth";

async function scopedApplication(user: AuthUser, id: number, signal: AbortSignal) {
  const detail = await getLoanApplication(id, signal);
  if (detail.application_id !== id || (!user.isHead && !user.isAdmin && (user.branchId == null || detail.branch_id !== user.branchId))) {
    throw new ApiError({ status: 403, code: "FORBIDDEN", message: "Forbidden" });
  }
  return detail;
}

export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      const user = await requireSessionUser();
      const query = new URL(request.url).searchParams;
      const id = Number(query.get("application_id"));
      const page = Number(query.get("page") || 1);
      const perPage = Number(query.get("per_page") || 50);
      if (![id, page, perPage].every((n) => Number.isInteger(n) && n > 0) || perPage > 200) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid assessment history query" });
      await scopedApplication(user, id, request.signal);
      const data = await listCreditAssessments(id, page, perPage, request.signal);
      return NextResponse.json({ success: true, data });
    } catch (error) { return toBffErrorResponse(error); }
  });
}

export async function POST(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      const user = await requireSessionUser();
      const parsed = creditAssessmentRequestSchema.safeParse(await request.json().catch(() => null));
      if (!parsed.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid credit assessment", details: parsed.error.flatten() });
      const detail = await scopedApplication(user, parsed.data.application_id, request.signal);
      const appliedAmount = Number(detail.appl_amount);
      if (!Number.isFinite(appliedAmount) || appliedAmount <= 0 || (parsed.data.recommended_amount != null && parsed.data.recommended_amount > appliedAmount)) throw new ApiError({ status: 422, code: "VALIDATION", message: "Recommended amount exceeds or cannot be compared with the application amount" });
      // Laravel checks the assessment edit grant and tenant scope.
      const data = await createCreditAssessment(parsed.data, request.signal);
      return NextResponse.json({ success: true, data }, { status: 201 });
    } catch (error) { return toBffErrorResponse(error); }
  });
}
