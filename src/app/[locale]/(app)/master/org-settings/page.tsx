import { getTranslations } from "next-intl/server";
import { OrgSettingsView } from "@/features/master/components/OrgSettingsView";
import { getSessionUser } from "@/lib/auth/session";
import { isHeadOfficeUser } from "@/lib/permissions";

type PageProps = {
  searchParams: Promise<{ tab?: string }>;
};

export async function generateMetadata() {
  const t = await getTranslations("master.orgSettings");
  return { title: t("title"), description: t("description") };
}

export default async function Page({ searchParams }: PageProps) {
  const [params, user] = await Promise.all([searchParams, getSessionUser()]);
  return (
    <OrgSettingsView
      initialTab={params.tab ?? "global"}
      canEdit={user ? isHeadOfficeUser(user) : false}
    />
  );
}
