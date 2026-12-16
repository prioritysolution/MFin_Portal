import { CustomerReportView } from "@/features/mis/customer-reports/CustomerReportView";
import { getSessionUser } from "@/lib/auth/session";
import { isHeadOfficeUser } from "@/lib/permissions";

export default async function Page() {
  const user = await getSessionUser();
  return <CustomerReportView kind="collection-summary" canPickBranch={Boolean(user && isHeadOfficeUser(user))} />;
}
