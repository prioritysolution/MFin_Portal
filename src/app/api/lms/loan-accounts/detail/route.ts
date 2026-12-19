import { NextResponse } from "next/server";
import { withRequestSessionCache } from "@/lib/auth/session";
import { fetchLoanAccountDetailServer } from "@/features/lms/loan-book/services/loan-book.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { requireSessionUser } from "@/lib/auth/bff-scope";

export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      const user = await requireSessionUser();
      const { searchParams } = new URL(request.url);
      const loanAccountId = Number(searchParams.get("loan_account_id"));

      if (!Number.isInteger(loanAccountId) || loanAccountId < 1) {
        throw new ApiError({
          message: "loan_account_id query parameter is required",
          status: 422,
          code: "VALIDATION",
        });
      }

      const asOnDate = searchParams.get("as_on_date")?.trim() || undefined;
      const detail = await fetchLoanAccountDetailServer(
        loanAccountId,
        asOnDate,
        request.signal,
      );

      if (
        !user.isHead &&
        !user.isAdmin &&
        user.branchId != null &&
        detail.branch_id != null &&
        detail.branch_id !== user.branchId
      ) {
        throw new ApiError({
          message: "Forbidden",
          status: 403,
          code: "FORBIDDEN",
        });
      }

      return NextResponse.json({
        success: true,
        message: "Loan account retrieved successfully",
        data: detail,
      });
    } catch (error) {
      return toBffErrorResponse(error);
    }
  });
}
