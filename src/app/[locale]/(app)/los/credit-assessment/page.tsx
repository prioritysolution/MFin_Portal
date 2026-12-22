import { getTranslations } from "next-intl/server";
import { LosCreditAssessmentView } from "@/features/los/components/LosCreditAssessmentView";
import { getSessionUser } from "@/lib/auth/session";
import { isHeadOfficeUser } from "@/lib/permissions";

export async function generateMetadata() {
  const t = await getTranslations("loanModule.screens.creditAssessment");
  return {
    title: t("title"),
    description: t("description"),
  };
}

export default async function Page() {
  const user = await getSessionUser();
  return <LosCreditAssessmentView actorId={user?.userId ?? null} isHead={user ? isHeadOfficeUser(user) : false} />;
}
