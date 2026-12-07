import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { OpeningView } from "@/features/legacy-opening/OpeningView";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("legacyOpening");
  return { title: t("pageTitle") };
}

export default function Page() {
  return <OpeningView />;
}
