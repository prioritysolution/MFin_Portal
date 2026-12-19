import { getTranslations } from "next-intl/server";
import { DepositsMemberLedgerView } from "@/features/deposits/components/DepositsMemberLedgerView";
import { getSessionUser } from "@/lib/auth/session";
import { isHeadOfficeUser } from "@/lib/permissions";

export async function generateMetadata() {
  const t = await getTranslations("deposits.memberLedger");
  return {
    title: t("metaTitle"),
    description: t("metaDescription"),
  };
}

function parsePositiveInt(raw: string | string[] | undefined): number | null {
  const single = Array.isArray(raw) ? raw[0] : raw;
  if (!single) return null;
  const parsed = Number(single);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function Page({ searchParams }: PageProps) {
  const [user, params] = await Promise.all([getSessionUser(), searchParams]);
  return (
    <DepositsMemberLedgerView
      isHead={user ? isHeadOfficeUser(user) : false}
      branchId={user?.branchId ?? null}
      branchName={user?.branchName ?? ""}
      initialMemberId={parsePositiveInt(params.member_id)}
      initialGroupId={parsePositiveInt(params.group_id)}
    />
  );
}
