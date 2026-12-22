import { getLoanApprovalList, postLoanApproval } from "@/features/los/services/loan-approval-route";

export function GET(request: Request) {
  return getLoanApprovalList(request, true);
}

export function POST(request: Request) {
  return postLoanApproval(request, true);
}
