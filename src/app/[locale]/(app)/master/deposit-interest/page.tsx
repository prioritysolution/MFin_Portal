import { DepositInterestView } from "@/features/master/deposit-interest";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  if ((await searchParams).tab === "charges") {
    redirect({ href: "/master/deposit-schemes?tab=charges", locale: await getLocale() });
  }
  return <DepositInterestView />;
}
