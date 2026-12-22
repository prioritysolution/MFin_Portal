import { getLoanSanctionPreview } from "@/features/los/services/loan-approval-route";

export function GET(request: Request) {
  return getLoanSanctionPreview(request, true);
}
