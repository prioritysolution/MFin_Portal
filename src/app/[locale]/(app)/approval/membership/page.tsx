import { ApprovalQueuePage, approvalMetadata } from "@/features/finance-approval/components/ApprovalQueuePage";

export function generateMetadata() {
  return approvalMetadata("membership");
}

export default function Page() {
  return <ApprovalQueuePage page="membership" />;
}
