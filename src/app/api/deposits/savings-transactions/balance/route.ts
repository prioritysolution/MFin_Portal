import { NextResponse } from "next/server";
import { getSavingsAccountBalance } from "@/features/deposits/savings-transaction/services/savings-transaction.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { assertDepositAccountInScope } from "@/features/deposits/savings/services/deposit-account.service";

/** Laravel: GET /api/SavingsAccountBalance */
export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const params = new URL(request.url).searchParams;
    const accountId = Number(params.get("account_id"));
    const savingsOnly = params.get("savings_only") === "1";
    if (!Number.isInteger(accountId) || accountId <= 0) {
      return NextResponse.json(
        { success: false, message: "A valid account is required" },
        { status: 422 },
      );
    }
    if (!savingsOnly) await assertDepositAccountInScope(accountId, resolveBranchFilter(user, undefined));
    const data = await getSavingsAccountBalance(accountId, request.signal, savingsOnly);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
