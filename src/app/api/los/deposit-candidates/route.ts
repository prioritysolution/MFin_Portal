import { NextResponse } from "next/server";
import { listLoanApplicationDepositCandidates } from "@/features/los/services/los.service";
import { depositCandidateQuerySchema } from "@/features/los/schemas/loan-deposit-freeze.schema";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const { searchParams } = new URL(request.url);
    const query = depositCandidateQuerySchema.safeParse(Object.fromEntries(
      ["member_id", "branch_id", "deposit_type_cd", "page", "per_page"]
        .filter((key) => searchParams.has(key))
        .map((key) => [key, Number(searchParams.get(key))]),
    ));
    if (!query.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid deposit candidate query", details: query.error.flatten() });
    const data = await listLoanApplicationDepositCandidates({
      ...query.data,
      branch_id: resolveBranchFilter(user, query.data.branch_id),
    }, request.signal);
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
