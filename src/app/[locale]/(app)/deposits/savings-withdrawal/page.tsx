import { getTranslations } from "next-intl/server";
import { SavingsTransactionPage, type SavingsTransactionPageProps } from "@/features/deposits/savings-transaction/components/SavingsTransactionPage";

export async function generateMetadata() {
  const t = await getTranslations("deposits.savingsTransaction");
  return { title: t("pages.withdrawal") };
}

export default function Page(props: SavingsTransactionPageProps) {
  return <SavingsTransactionPage {...props} transactionType={2} />;
}
