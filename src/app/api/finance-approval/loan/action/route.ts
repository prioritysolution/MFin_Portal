import { proxyFinanceApproval } from "@/features/finance-approval/services/finance-approval-proxy.service";

export function POST(request: Request) {
  return proxyFinanceApproval(request, "loan/action");
}
