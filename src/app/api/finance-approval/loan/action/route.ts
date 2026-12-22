import { postLoanApproval } from "@/features/los/services/loan-approval-route";

export function POST(request: Request) {
  return postLoanApproval(request, true);
}
