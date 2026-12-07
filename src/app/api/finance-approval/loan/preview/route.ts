import { proxyFinanceApproval } from "@/features/finance-approval/services/finance-approval-proxy.service";

export function GET(request: Request) {
  return proxyFinanceApproval(request, "loan/preview");
}
