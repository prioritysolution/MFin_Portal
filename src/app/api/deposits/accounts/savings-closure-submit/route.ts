import { NextResponse } from "next/server";
import { savingsClosureSubmitSchema, submitSavingsClosure } from "@/features/deposits/savings/services/savings-closure-submit.service";
import { listDepositAccounts } from "@/features/deposits/savings/services/deposit-account.service";
import { SAVINGS_DEPOSIT_TYPE } from "@/features/deposits/savings/deposit-account.constants";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    const body = await request.json().catch(() => null);
    const parsed = savingsClosureSubmitSchema.safeParse(body);
    if (!parsed.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid savings closure request" });
    const accounts = await listDepositAccounts({ accountId: parsed.data.account_id, depositTypeCd: SAVINGS_DEPOSIT_TYPE, branchId: resolveBranchFilter(user, undefined), page: 1, perPage: 1 }, request.signal);
    if (!accounts.items.some((account) => account.accountId === parsed.data.account_id)) throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Savings account not found" });
    const data = await submitSavingsClosure(parsed.data, request.signal);
    return NextResponse.json({ success: true, data }, { status: 201, headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const response = toBffErrorResponse(error);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}
