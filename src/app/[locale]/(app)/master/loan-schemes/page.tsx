import { LoanSchemesView } from "@/features/master/loan-schemes";
import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";

type PageProps = {
  searchParams: Promise<{ tab?: string }>;
};

export default async function Page({ searchParams }: PageProps) {
  const params = await searchParams;
  if (params.tab === "charges") redirect({ href: "/master/loan-roi-slabs?tab=charges", locale: await getLocale() });
  return <LoanSchemesView />;
}
