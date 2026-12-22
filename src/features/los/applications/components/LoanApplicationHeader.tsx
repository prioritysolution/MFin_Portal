"use client";

import { ArrowLeft, Landmark, User, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import {
  APPL_STATUS_APPROVED,
  APPL_STATUS_REJECTED,
  APPL_STATUS_RESUBMISSION,
  APPL_STATUS_SUBMITTED,
  applStatusKey,
} from "../../los-application.constants";
import type { LoanApplicationMode } from "../schemas/loan-application.schema";

type LoanApplicationHeaderProps = {
  mode: "create" | "edit";
  appMode: LoanApplicationMode;
  onChangeAppMode: (next: LoanApplicationMode) => void;
  applicationNo: string | null;
  applStatusCd: number | null;
  applStatusLabel: string | null;
  hasUnsavedChanges: boolean;
  saving: boolean;
  onBack: () => void;
  onRecoverBatch?: () => void;
  showModeSelector?: boolean;
};

function statusTone(cd: number | null): "info" | "success" | "danger" | "warning" | "neutral" {
  switch (cd) {
    case APPL_STATUS_SUBMITTED:
      return "info";
    case APPL_STATUS_APPROVED:
      return "success";
    case APPL_STATUS_REJECTED:
      return "danger";
    case APPL_STATUS_RESUBMISSION:
      return "warning";
    default:
      return "neutral";
  }
}

export function LoanApplicationHeader({
  mode,
  appMode,
  onChangeAppMode,
  applicationNo,
  applStatusCd,
  applStatusLabel,
  hasUnsavedChanges,
  saving,
  onBack,
  onRecoverBatch,
  showModeSelector = true,
}: LoanApplicationHeaderProps) {
  const t = useTranslations("los.applications.workspace");
  const tRoot = useTranslations("los.applications");

  const statusKey = applStatusCd != null ? applStatusKey(applStatusCd) : null;
  const resolvedStatus =
    applStatusCd != null
      ? applStatusLabel?.trim() || (statusKey ? tRoot(`applStatus.${statusKey}`) : `#${applStatusCd}`)
      : t("header.unsavedLocalDraft");

  return (
    <div className="space-y-3">
      {/* Compact Breadcrumb */}
      <nav aria-label={t("header.breadcrumbLabel")} className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <Link href="/los/applications" className="hover:text-foreground hover:underline">
          {tRoot("title")}
        </Link>
        <span aria-hidden="true">/</span>
        <span className="font-medium text-foreground">
          {mode === "edit" && applicationNo
            ? applicationNo
            : t(mode === "edit" ? "header.editShort" : "header.newShort")}
        </span>
      </nav>

      {/* Main Header Row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={ArrowLeft}
            onClick={onBack}
            disabled={saving}
            aria-label={t("header.backAria")}
          >
            {t("header.back")}
          </Button>
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand-ink">
            <Landmark className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-semibold text-foreground">
                {mode === "edit" ? t("header.editTitle") : t("header.newTitle")}
              </h1>
              {applicationNo ? (
                <Badge tone="neutral">{applicationNo}</Badge>
              ) : null}
              <Badge tone={statusTone(applStatusCd)}>{resolvedStatus}</Badge>
              {hasUnsavedChanges ? (
                <Badge tone="warning">{t("header.unsavedBadge")}</Badge>
              ) : null}
            </div>
            <p className="mt-0.5 text-xs text-muted">{t("header.subtitle")}</p>
          </div>
        </div>
        {onRecoverBatch ? <Button type="button" variant="secondary" size="sm" disabled={saving} onClick={onRecoverBatch}>{t("memberBatch.recoverTitle")}</Button> : null}
      </div>

      {/* Individual vs Group Loan Mode Cards */}
      {showModeSelector ? <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={mode === "edit" || saving}
          onClick={() => onChangeAppMode("individual")}
          aria-pressed={appMode === "individual"}
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
            appMode === "individual"
              ? "border-brand bg-brand-soft text-brand-ink"
              : "border-border bg-surface hover:bg-surface-muted"
          } ${mode === "edit" ? "cursor-not-allowed opacity-80" : "cursor-pointer"}`}
        >
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
              appMode === "individual"
                ? "bg-brand text-white"
                : "bg-surface-muted text-muted"
            }`}
          >
            <User className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-foreground">
                {t("modes.individual.title")}
              </span>
            </div>
            <p className="mt-0.5 hidden text-xs text-muted lg:block">
              {t("modes.individual.description")}
            </p>
          </div>
        </button>

        <button
          type="button"
          disabled={mode === "edit" || saving}
          onClick={() => onChangeAppMode("group")}
          aria-pressed={appMode === "group"}
          className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${
            appMode === "group"
              ? "border-brand bg-brand-soft text-brand-ink"
              : "border-border bg-surface hover:bg-surface-muted"
          } ${mode === "edit" ? "cursor-not-allowed opacity-80" : "cursor-pointer"}`}
        >
          <span
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
              appMode === "group"
                ? "bg-brand text-white"
                : "bg-surface-muted text-muted"
            }`}
          >
            <Users className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-foreground">
                {t("modes.group.title")}
              </span>
            </div>
            <p className="mt-0.5 hidden text-xs text-muted lg:block">
              {t("modes.group.description")}
            </p>
          </div>
        </button>
      </div> : null}
    </div>
  );
}
