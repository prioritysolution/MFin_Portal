import { approvalMetadata } from "@/features/finance-approval/components/ApprovalQueuePage";
import { KycApprovalView } from "@/features/finance-approval/components/KycApprovalView";
import { getSessionUser } from "@/lib/auth/session";
import { isHeadOfficeUser } from "@/lib/permissions";

export function generateMetadata() {
  return approvalMetadata("kyc");
}

export default async function Page() {
  const user = await getSessionUser();
  return <KycApprovalView isHead={user ? isHeadOfficeUser(user) : false} branchName={user?.branchName ?? ""} />;
}
