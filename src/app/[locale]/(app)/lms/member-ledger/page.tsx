import { getTranslations } from "next-intl/server";
import { LmsMemberLedgerView } from "@/features/lms/loan-book/components/LmsMemberLedgerView";

export async function generateMetadata() {
  const t = await getTranslations("loanModule.screens.memberLedger");
  return {
    title: t("title"),
    description: t("description"),
  };
}

export default function Page() {
  return <LmsMemberLedgerView />;
}
