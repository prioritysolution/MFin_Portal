"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, CircleDot, Eye, MinusCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import type { LoanApplicationSectionKey } from "../schemas/loan-application.schema";

export type SectionNavStatus = "completed" | "current" | "pending" | "optional";

export type LoanSectionStepItem = {
  key: LoanApplicationSectionKey;
  number: string;
  labelKey: "basic" | "charges" | "guarantor" | "mortgage" | "projects" | "liens";
  status: SectionNavStatus;
  requirement?: "required" | "optional";
  countBadge?: number | null;
};

export function LoanApplicationSteps({
  steps,
  activeSection,
  onSelectSection,
}: {
  steps: LoanSectionStepItem[];
  activeSection: LoanApplicationSectionKey;
  onSelectSection: (section: LoanApplicationSectionKey) => void;
}) {
  const t = useTranslations("los.applications.workspace.sections");
  const [viewedSections, setViewedSections] = useState<Set<LoanApplicationSectionKey>>(() => new Set([activeSection]));

  useEffect(() => {
    setViewedSections((previous) => {
      if (previous.has(activeSection)) return previous;
      return new Set(previous).add(activeSection);
    });
  }, [activeSection]);

  return (
    <nav aria-label={t("navAria")}>
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        {steps.map((step) => {
          const isCurrent = step.key === activeSection;
          const isComplete = step.status === "completed";
          const isOptional = step.status === "optional";
          const isViewed = viewedSections.has(step.key);

          const toneClass = isCurrent
            ? "border-teal-600 bg-teal-50 text-teal-900 ring-1 ring-teal-600/20 dark:border-teal-500 dark:bg-teal-950/50 dark:text-teal-100"
            : isComplete
              ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-200"
              : isOptional
                ? "border-border bg-surface text-muted hover:bg-surface-muted"
                : "border-border bg-surface text-muted hover:bg-surface-muted hover:text-foreground";

          return (
            <li key={step.key}>
              <button
                type="button"
                onClick={() => onSelectSection(step.key)}
                aria-current={isCurrent ? "step" : undefined}
                className={`flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-start text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${toneClass}`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 font-mono text-[11px] font-bold opacity-80">
                    {step.number}
                  </span>
                  <span className="truncate font-semibold">
                    {t(step.labelKey)}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {step.requirement ? <span className="text-[10px] font-medium text-muted">{t(step.requirement)}</span> : null}
                  {step.countBadge != null && step.countBadge > 0 ? (
                    <span className="rounded-full bg-background/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                      {step.countBadge}
                    </span>
                  ) : null}
                  {isViewed && !isCurrent && !isComplete ? (
                    <span className="inline-flex items-center gap-1 text-[10px] text-teal-700 dark:text-teal-300" title={t("viewed")}>
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="sr-only">{t("viewed")}</span>
                    </span>
                  ) : null}
                  {isComplete && !isCurrent ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  ) : isOptional && !isCurrent ? (
                    <MinusCircle className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
                  ) : isCurrent ? (
                    <CircleDot className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" aria-hidden="true" />
                  ) : null}
                </div>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
