import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { LoanApplicationWorkspace } from "@/features/los/applications/components/LoanApplicationWorkspace";
import { getSessionUser } from "@/lib/auth/session";
import { isHeadOfficeUser } from "@/lib/permissions";

export async function generateMetadata() {
  const t = await getTranslations("los.applications.workspace");
  return {
    title: t("header.editTitle"),
    description: t("header.subtitle"),
  };
}

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const applicationId = Number(id);
  if (!Number.isFinite(applicationId) || applicationId <= 0) {
    notFound();
  }

  const user = await getSessionUser();

  return (
    <LoanApplicationWorkspace
      key={applicationId}
      mode="edit"
      applicationId={applicationId}
      isHead={user ? isHeadOfficeUser(user) : false}
      defaultBranchId={user?.branchId ?? null}
      defaultBranchName={user?.branchName ?? ""}
      recoveryScope={user ? `${user.orgId}:${user.userId}` : null}
      canApproveProject={Boolean(user?.isActive && user.isAdmin)}
    />
  );
}
