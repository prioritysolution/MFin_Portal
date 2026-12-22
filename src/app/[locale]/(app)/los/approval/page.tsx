import { getTranslations } from "next-intl/server";
import { LosApprovalView } from "@/features/los/components/LosApprovalView";
import { getSessionUser } from "@/lib/auth/session";
import { isHeadOfficeUser } from "@/lib/permissions";

export async function generateMetadata() {
  const t = await getTranslations("loanModule.screens.approval");
  return {
    title: t("title"),
    description: t("description"),
  };
}

export default async function Page({ searchParams }: { searchParams: Promise<{ application_id?: string }> }) {
  const [user, params] = await Promise.all([getSessionUser(), searchParams]);
  const id = Number(params.application_id);
  const applicationId = Number.isSafeInteger(id) && id > 0 ? id : undefined;
  return <LosApprovalView key={applicationId ?? "queue"} isHead={user ? isHeadOfficeUser(user) : false} initialApplicationId={applicationId} />;
}
