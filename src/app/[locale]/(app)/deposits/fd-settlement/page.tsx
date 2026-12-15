import { getTranslations } from "next-intl/server";
import { FdSettlementView } from "@/features/deposits/fd-settlement/components/FdSettlementView";
import { getSessionUser } from "@/lib/auth/session";
import { isHeadOfficeUser } from "@/lib/permissions";
import { financialCapabilitiesForPage } from "@/lib/api/verified-financial-writes";

export async function generateMetadata() {
  const t = await getTranslations("deposits.fdSettlement");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
  };
}

export default async function Page() {
  const user = await getSessionUser();
  const capabilities = user ? await financialCapabilitiesForPage() : null;
  return <FdSettlementView canPickBranch={user ? isHeadOfficeUser(user) : false} writesEnabled={capabilities?.td_settlement_writes === true} />;
}
