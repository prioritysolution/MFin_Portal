import { NextResponse } from "next/server";
import { z } from "zod";
import { listDepositAccounts } from "@/features/deposits/savings/services/deposit-account.service";
import { getSavingsClosureQuote } from "@/features/deposits/savings/services/savings-closure-quote.service";
import { SAVINGS_DEPOSIT_TYPE } from "@/features/deposits/savings/deposit-account.constants";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";

const paramsSchema = z.object({ account_id: z.coerce.number().int().positive(), closing_date: z.iso.date().optional() });
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const parsed = paramsSchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
    if (!parsed.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid closure preview filters" });
    const branchId = resolveBranchFilter(user, undefined);
    const accounts = await listDepositAccounts({ accountId: parsed.data.account_id, depositTypeCd: SAVINGS_DEPOSIT_TYPE, branchId, page: 1, perPage: 1 }, request.signal);
    if (!accounts.items.some((account) => account.accountId === parsed.data.account_id)) throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Savings account not found" });
    const data = await getSavingsClosureQuote(parsed.data.account_id, parsed.data.closing_date, request.signal);
    return NextResponse.json({ success: true, data }, { headers });
  } catch (error) { const response = toBffErrorResponse(error); response.headers.set("Cache-Control", "private, no-store"); return response; }
}
