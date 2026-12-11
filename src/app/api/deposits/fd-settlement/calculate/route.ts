import { NextResponse } from "next/server";
import { calculateSettlement } from "@/features/deposits/fd-settlement/services/fd-settlement.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { ApiError } from "@/lib/api/errors";

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const { searchParams } = new URL(request.url);
    const override = searchParams.get("penalty_rate_override");
    if (override != null && !user.isAdmin) throw new ApiError({ message: "Forbidden", status: 403, code: "FORBIDDEN" });
    const quote = await calculateSettlement(
      {
        accountId: Number(searchParams.get("account_id")),
        settlementType: searchParams.get("settlement_type"),
        settlementDate: searchParams.get("settlement_date") ?? undefined,
        penaltyRateOverride: override == null ? undefined : Number(override),
      },
      { branchId: resolveBranchFilter(user, undefined) },
      request.signal,
    );
    return NextResponse.json({ success: true, message: "Settlement calculated", data: quote });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
