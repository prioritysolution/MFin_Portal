import { proxyFinanceApproval } from "@/features/finance-approval/services/finance-approval-proxy.service";

type Context = { params: Promise<{ kind: string }> };

export async function POST(request: Request, context: Context) {
  const { kind } = await context.params;
  if (kind !== "members" && kind !== "groups") {
    return Response.json({ success: false, message: "KYC queue not found" }, { status: 404 });
  }
  return proxyFinanceApproval(request, `kyc/${kind}/action`);
}
