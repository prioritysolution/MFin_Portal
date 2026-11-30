import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { FinanceApprovalView } from "@/features/finance-approval/components/FinanceApprovalView";
import { getSessionUser } from "@/lib/auth/session";
import { isHeadOfficeUser } from "@/lib/permissions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("financeApproval");
  return {
    title: t("title"),
    description: t("description"),
  };
}

export default async function ApprovalPage() {
  const user = await getSessionUser();
  return (
    <FinanceApprovalView
      isHead={user ? isHeadOfficeUser(user) : false}
      branchId={user?.branchId ?? null}
      branchName={user?.branchName ?? ""}
    />
  );
}
