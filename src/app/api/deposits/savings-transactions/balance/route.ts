import { NextResponse } from "next/server";
import { getSavingsAccountBalance } from "@/features/deposits/savings-transaction/services/savings-transaction.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { assertDepositAccountInScope } from "@/features/deposits/savings/services/deposit-account.service";

/** Laravel: GET /api/SavingsAccountBalance */
export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const accountId = Number(new URL(request.url).searchParams.get("account_id"));
    if (!Number.isInteger(accountId) || accountId <= 0) {
      return NextResponse.json(
        { success: false, message: "A valid account is required" },
        { status: 422 },
      );
    }
    await assertDepositAccountInScope(accountId, resolveBranchFilter(user, undefined));
    const data = await getSavingsAccountBalance(accountId, request.signal);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
