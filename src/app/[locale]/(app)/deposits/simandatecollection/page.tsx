import { getSessionUser } from "@/lib/auth/session";
import { financialCapabilitiesForPage } from "@/lib/api/verified-financial-writes";
import { isHeadOfficeUser } from "@/lib/permissions";
import { SiMandateView } from "@/features/deposits/si-mandate/SiMandateView";

export default async function Page() {
  const user = await getSessionUser();
  const capabilities = user ? await financialCapabilitiesForPage() : null;
  return <SiMandateView enabled={capabilities?.rd_si_collections === true} canPickBranch={Boolean(user && isHeadOfficeUser(user))} />;
}
