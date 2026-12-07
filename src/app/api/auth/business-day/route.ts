import { NextResponse } from "next/server";
import { fetchBusinessDayFromLaravel } from "@/features/auth/services/auth-service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { isApiError } from "@/lib/api/errors";
import { clearAuthSession } from "@/lib/auth/session";

/** Laravel: GET /api/auth/business-day */
export async function GET() {
  try {
    const data = await fetchBusinessDayFromLaravel();
    return NextResponse.json({
      success: true,
      message: "Business day retrieved successfully",
      data,
    });
  } catch (error) {
    if (isApiError(error) && error.isUnauthorized) await clearAuthSession();
    return toBffErrorResponse(error);
  }
}
