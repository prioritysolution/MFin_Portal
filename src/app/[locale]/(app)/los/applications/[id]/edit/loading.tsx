import { useTranslations } from "next-intl";
import { LoanApplicationSkeleton } from "@/features/los/applications/components/LoanApplicationSkeleton";

export default function Loading() {
  const t = useTranslations("ui");
  return <LoanApplicationSkeleton label={t("loading")} />;
}
