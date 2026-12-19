import { getTranslations } from "next-intl/server";
import { LmsLoanBookView } from "@/features/lms/loan-book/components/LmsLoanBookView";
import { getSessionUser } from "@/lib/auth/session";
import { isHeadOfficeUser } from "@/lib/permissions";

export async function generateMetadata() {
  const t = await getTranslations("loanModule.screens.loanBook");
  return {
    title: t("title"),
    description: t("description"),
  };
}

export default async function Page() {
  const user = await getSessionUser();

  return (
    <LmsLoanBookView
      isHead={user ? isHeadOfficeUser(user) : false}
      branchId={user?.branchId ?? null}
    />
  );
}
