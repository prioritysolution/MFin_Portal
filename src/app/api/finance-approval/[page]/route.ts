import { NextResponse } from "next/server";
import { proxyApprovalQueue } from "@/features/finance-approval/services/finance-approval-proxy.service";
import { actOnFinanceApproval } from "@/features/finance-approval/services/finance-approval.service";
import { isVoucherApprovalPage } from "@/features/finance-approval/types/finance-approval.types";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { requireSessionUser } from "@/lib/auth/bff-scope";

type Context = { params: Promise<{ page: string }> };

function readPage(page: string) {
  if (page === "membership" || page === "deposit" || isVoucherApprovalPage(page)) return page;
  throw new ApiError({ message: "Approval queue not found", status: 404, code: "NOT_FOUND" });
}

export async function GET(request: Request, context: Context) {
  return proxyApprovalQueue(request, (await context.params).page);
}

export async function POST(request: Request, context: Context) {
  try {
    const approvalPage = readPage((await context.params).page);
    await requireSessionUser();
    const result = await actOnFinanceApproval(await request.json().catch(() => null), approvalPage);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
