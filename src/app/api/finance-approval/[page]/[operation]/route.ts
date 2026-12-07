import { proxyFinanceApproval } from "@/features/finance-approval/services/finance-approval-proxy.service";
import { isVoucherApprovalPage } from "@/features/finance-approval/types/finance-approval.types";

type Context = { params: Promise<{ page: string; operation: string }> };

function notFound() {
  return Response.json({ success: false, message: "Approval operation not found" }, { status: 404 });
}

export async function GET(request: Request, context: Context) {
  const { page, operation } = await context.params;
  if (!isVoucherApprovalPage(page) || operation !== "details") return notFound();
  return proxyFinanceApproval(request, `${page}/details`);
}

export async function POST(request: Request, context: Context) {
  const { page, operation } = await context.params;
  if (operation === "action" && (page === "membership" || page === "deposit" || isVoucherApprovalPage(page))) {
    return proxyFinanceApproval(request, `${page}/action`);
  }
  if (operation === "submit" && isVoucherApprovalPage(page)) {
    return proxyFinanceApproval(request, `${page}/submit`);
  }
  return notFound();
}
