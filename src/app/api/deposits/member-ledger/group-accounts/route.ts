import { NextResponse } from "next/server";
import { z } from "zod";
import { getGroupLedgerAccounts } from "@/features/deposits/member-ledger/services/member-ledger.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";

const querySchema = z.object({
  group_id: z.coerce.number().int().positive(), branch_id: z.coerce.number().int().positive().optional(),
  deposit_type_cd: z.coerce.number().int().refine((value) => value === 1 || value === 2),
  account_state: z.enum(["all", "open", "closed"]), scheme_id: z.coerce.number().int().positive().optional(),
  keyword: z.string().trim().max(150).optional(), page: z.coerce.number().int().positive(), per_page: z.coerce.number().int().min(1).max(200),
});

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const params = new URL(request.url).searchParams;
    const parsed = querySchema.safeParse(Object.fromEntries(params));
    if (!parsed.success) return NextResponse.json({ success: false, message: "Invalid group ledger filters", errors: parsed.error.flatten(), data: null }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
    const q = parsed.data;
    const data = await getGroupLedgerAccounts({ groupId: q.group_id, branchId: resolveBranchFilter(user, q.branch_id), depositTypeCd: q.deposit_type_cd as 1 | 2, accountState: q.account_state, schemeId: q.scheme_id, keyword: q.keyword, page: q.page, perPage: q.per_page }, request.signal);
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) { return toBffErrorResponse(error); }
}
