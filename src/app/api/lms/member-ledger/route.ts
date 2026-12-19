import { NextResponse } from "next/server";
import { withRequestSessionCache } from "@/lib/auth/session";
import { fetchLoanMemberLedgerServer } from "@/features/lms/loan-book/services/loan-book.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { requireSessionUser } from "@/lib/auth/bff-scope";

function optNum(raw: string | null): number | undefined {
  if (raw == null || raw === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      await requireSessionUser();
      const { searchParams } = new URL(request.url);
      const loanAccountId = optNum(searchParams.get("loan_account_id"));
      const memberId = optNum(searchParams.get("member_id"));

      if (
        (!loanAccountId || loanAccountId < 1) &&
        (!memberId || memberId < 1)
      ) {
        throw new ApiError({
          message: "Either loan_account_id or member_id is required",
          status: 422,
          code: "VALIDATION",
        });
      }

      const data = await fetchLoanMemberLedgerServer(
        {
          loan_account_id: loanAccountId,
          member_id: memberId,
          from_date: searchParams.get("from_date")?.trim() || undefined,
          to_date: searchParams.get("to_date")?.trim() || undefined,
        },
        request.signal,
      );

      return NextResponse.json({
        success: true,
        message: "Member ledger retrieved successfully",
        data,
      });
    } catch (error) {
      return toBffErrorResponse(error);
    }
  });
}
