"use client";

import { memo } from "react";
import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/Skeleton";
import type { KycCounts, TabId } from "../utils/customer-kyc-utils";

type CustomerKycSummaryCardsProps = {
  tab: TabId;
  counts: KycCounts;
  countsLoading: boolean;
  countsError: boolean;
  onRetryCounts: () => void;
  onSelectTab: (next: TabId) => void;
};

const TABS: TabId[] = ["pending", "verified", "rejected", "all"];

export const CustomerKycSummaryCards = memo(function CustomerKycSummaryCards({
  tab,
  counts,
  countsLoading,
  countsError,
  onRetryCounts,
  onSelectTab,
}: CustomerKycSummaryCardsProps) {
  const t = useTranslations("onboarding.customerKyc");
  const common = useTranslations("common");
  const errors = useTranslations("errors");

  return (
    <div className="mb-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
      {countsError && <div role="alert" className="col-span-full text-sm">{errors("unexpected")} <button type="button" className="underline" onClick={onRetryCounts}>{common("retry")}</button></div>}
      {TABS.map((item) => {
        const active = tab === item;
        const showSkeleton = item !== "all" && countsLoading;
        return (
          <button
            key={item}
            type="button"
            onClick={() => onSelectTab(item)}
            className={`rounded-2xl border px-3 py-3 text-start text-sm ${
              active ? "border-brand bg-brand text-white" : "border-border bg-white"
            }`}
          >
            <span className="block font-medium">{t(`tabs.${item}`)}</span>
            {showSkeleton ? (
              <Skeleton className="mt-1 h-6 w-12" />
            ) : (
              <span className="text-lg font-semibold">{item === "all" || countsError ? "—" : counts[item]}</span>
            )}
          </button>
        );
      })}
    </div>
  );
});
