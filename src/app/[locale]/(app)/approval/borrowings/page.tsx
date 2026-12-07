import { ApprovalQueuePage, approvalMetadata } from "@/features/finance-approval/components/ApprovalQueuePage";

export function generateMetadata() {
  return approvalMetadata("borrowings");
}

export default function Page() {
  return <ApprovalQueuePage page="borrowings" />;
}
