import { DepositSchemesView } from "@/features/master/deposit-schemes";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";

type PageProps = {
  searchParams: Promise<{ tab?: string }>;
};

export default async function Page({ searchParams }: PageProps) {
  const params = await searchParams;
  if (params.tab === "charges") {
    redirect({ href: "/master/deposit-interest?tab=charges", locale: await getLocale() });
  }
  return <DepositSchemesView />;
}
