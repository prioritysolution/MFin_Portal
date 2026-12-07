import { approvalMetadata } from "@/features/finance-approval/components/ApprovalQueuePage";
import { LosApprovalView } from "@/features/los/components/LosApprovalView";
import { getSessionUser } from "@/lib/auth/session";
import { isHeadOfficeUser } from "@/lib/permissions";

export function generateMetadata() {
  return approvalMetadata("loan");
}

export default async function Page() {
  const user = await getSessionUser();
  return <LosApprovalView approvalQueue isHead={user ? isHeadOfficeUser(user) : false} />;
}
