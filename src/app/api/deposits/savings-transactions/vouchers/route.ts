import { NextResponse } from "next/server";
import { postSavingsTransactionVouchers } from "@/features/deposits/savings-transaction/services/savings-transaction.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { assertDepositAccountInScope } from "@/features/deposits/savings/services/deposit-account.service";

/** Laravel: POST /api/SavingsTransactionVoucherPost */
export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    const body = (await request.json()) as { accountId?: unknown };
    const accountId = Number(body.accountId);
    if (!Number.isInteger(accountId) || accountId <= 0) {
      return NextResponse.json(
        { success: false, message: "A valid account is required" },
        { status: 422 },
      );
    }
    await assertDepositAccountInScope(accountId, resolveBranchFilter(user, undefined));
    const result = await postSavingsTransactionVouchers(accountId);
    return NextResponse.json({ success: true, message: result.message, data: result });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
