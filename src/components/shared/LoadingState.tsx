"use client";

import { useTranslations } from "next-intl";
import { DashboardSkeleton } from "@/components/shared/skeletons/DashboardSkeleton";
import { PageFormSkeleton } from "@/components/shared/skeletons/PageFormSkeleton";
import { PageListSkeleton } from "@/components/shared/skeletons/PageListSkeleton";

export type LoadingStateVariant = "form" | "list" | "dashboard";

type LoadingStateProps = {
  /** Visual skeleton layout matching the target page structure. */
  variant?: LoadingStateVariant;
  /** Kept for callers / a11y; visually covered by the skeleton. */
  title?: string;
  message?: string;
  className?: string;
  fields?: number;
  showChecks?: boolean;
  tabs?: number;
  activeTab?: number;
  filterFields?: number;
  tableRows?: number;
  tableColumns?: number;
};

/**
 * Default page loading state — skeleton-only placeholder.
 * Prefer dedicated skeletons (DataTableSkeleton, SidebarNavSkeleton, DepositAccountDetailSkeleton)
 * when a bespoke layout shape is needed.
 */
export function LoadingState({
  variant = "form",
  title,
  message,
  className = "",
  fields,
  showChecks,
  tabs,
  activeTab,
  filterFields,
  tableRows,
  tableColumns,
}: LoadingStateProps) {
  const t = useTranslations("ui");
  const label = title ?? t("loadingTitle");
  const detail = message ?? t("loadingMessage");

  let skeleton = <PageFormSkeleton fields={fields} showChecks={showChecks} />;
  if (variant === "list") {
    skeleton = (
      <PageListSkeleton
        tabs={tabs}
        activeTab={activeTab}
        filterFields={filterFields}
        tableRows={tableRows}
        tableColumns={tableColumns}
      />
    );
  } else if (variant === "dashboard") {
    skeleton = <DashboardSkeleton />;
  }

  return (
    <div className={className} aria-label={`${label}. ${detail}`}>
      {skeleton}
      <span className="sr-only">
        {label}. {detail}
      </span>
    </div>
  );
}
