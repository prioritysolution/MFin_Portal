import { NextResponse } from "next/server";
import { getLoanApplicationBatch } from "@/features/los/services/los.service";
import { loanBatchLookupSchema } from "@/features/los/schemas/loan-batch-recovery.schema";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const params = new URL(request.url).searchParams;
    const rawBatch = params.get("batch_id");
    const rawBranch = params.get("branch_id");
    const parsed = loanBatchLookupSchema.safeParse({
      request_id: params.get("request_id") || undefined,
      batch_id: rawBatch ? Number(rawBatch) : undefined,
      branch_id: rawBranch ? Number(rawBranch) : undefined,
    });
    if (!parsed.success) return NextResponse.json({ success: false, message: "Invalid batch lookup", data: null }, { status: 422 });
    const branch_id = resolveBranchFilter(user, parsed.data.branch_id);
    const data = await getLoanApplicationBatch({ ...parsed.data, branch_id }, request.signal);
    if ((branch_id != null && data.branch_id !== branch_id) || (parsed.data.batch_id != null && data.batch_id !== parsed.data.batch_id) || (parsed.data.request_id != null && data.request_id !== parsed.data.request_id)) {
      return NextResponse.json({ success: false, message: "Loan application batch not found", data: null }, { status: 404 });
    }
    return NextResponse.json({ success: true, message: "Batch retrieved", data });
  } catch (error) { return toBffErrorResponse(error); }
}
