import { DepositInterestView } from "@/features/master/deposit-interest";

export default async function Page({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const params = await searchParams;
  return <DepositInterestView initialTab={params.tab} />;
}
