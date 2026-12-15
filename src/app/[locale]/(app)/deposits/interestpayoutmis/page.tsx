import { getSessionUser } from "@/lib/auth/session";
import { isHeadOfficeUser } from "@/lib/permissions";
import { InterestPayoutView } from "@/features/deposits/interest-payout/InterestPayoutView";

export default async function Page() {
  const user = await getSessionUser();
  return <InterestPayoutView canPickBranch={Boolean(user && isHeadOfficeUser(user))} />;
}
