import { NextResponse } from "next/server";
import { listTermDepositFundingAccounts } from "@/features/deposits/savings/services/deposit-account.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { withRequestSessionCache } from "@/lib/auth/session";

function positiveInt(raw: string | null): number | undefined {
  if (!raw) return undefined;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      const user = await requireSessionUser();
      const { searchParams } = new URL(request.url);
      const custTypeCd = positiveInt(searchParams.get("cust_type_cd"));
      const custIdPrimary = positiveInt(searchParams.get("cust_id_primary"));
      const branchId = resolveBranchFilter(
        user,
        positiveInt(searchParams.get("branch_id")),
      );
      const instRaw = searchParams.get("inst_amount")?.trim() ?? "";
      const instAmount =
        instRaw && /^\d{1,8}(?:\.\d{1,2})?$/.test(instRaw) && Number(instRaw) > 0
          ? instRaw
          : undefined;

      if (!custTypeCd || !custIdPrimary || !branchId) {
        return NextResponse.json(
          {
            success: false,
            message: "Customer type, customer, and branch are required.",
            data: null,
          },
          { status: 422 },
        );
      }

      const items = await listTermDepositFundingAccounts({
        custTypeCd,
        custIdPrimary,
        branchId,
        instAmount,
      }, request.signal);

      return NextResponse.json({
        success: true,
        message: "Funding accounts retrieved successfully",
        data: items,
      });
    } catch (error) {
      return toBffErrorResponse(error);
    }
  });
}
