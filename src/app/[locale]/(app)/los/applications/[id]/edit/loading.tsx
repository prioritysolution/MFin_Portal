import { useTranslations } from "next-intl";
import { PageFormSkeleton } from "@/components/shared/skeletons/PageFormSkeleton";

export default function Loading() {
  const t = useTranslations("ui");
  return (
    <div aria-label={t("loading")}>
      <PageFormSkeleton fields={10} />
    </div>
  );
}
