"use client";

import { memo } from "react";
import { useTranslations } from "next-intl";
import { Plus, RotateCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import type { DocTypeOption } from "../utils/customer-kyc-utils";

type CustomerKycFiltersProps = {
  draftKeyword: string;
  branchBound: boolean;
  branchId: string;
  branches: { value: string; label: string }[];
  docType: string;
  types: DocTypeOption[];
  typesLoading: boolean;
  showInactive: boolean;
  hasQueueFilters: boolean;
  onDraftKeywordChange: (next: string) => void;
  onBranchChange: (value: string) => void;
  onDocTypeChange: (value: string) => void;
  onEnsureDocTypes: () => void;
  onShowInactiveChange: (checked: boolean) => void;
  onResetFilters: () => void;
  onOpenCapturePicker: () => void;
};

export const CustomerKycFilters = memo(function CustomerKycFilters({
  draftKeyword,
  branchBound,
  branchId,
  branches,
  docType,
  types,
  typesLoading,
  showInactive,
  hasQueueFilters,
  onDraftKeywordChange,
  onBranchChange,
  onDocTypeChange,
  onEnsureDocTypes,
  onShowInactiveChange,
  onResetFilters,
  onOpenCapturePicker,
}: CustomerKycFiltersProps) {
  const t = useTranslations("onboarding.customerKyc");
  const tCommon = useTranslations("common");
  const tUi = useTranslations("ui");

  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
      <div className="relative min-w-0 flex-1">
        <Search
          className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
          aria-hidden
        />
        <Input
          value={draftKeyword}
          onChange={(event) => onDraftKeywordChange(event.target.value)}
          placeholder={t("searchPlaceholder")}
          aria-label={t("search")}
          className="ps-9"
        />
      </div>
      <div className="grid gap-2 sm:grid-cols-2 lg:flex lg:items-center">
        {branchBound ? null : (
          <div className="lg:w-48">
            <Select
              aria-label={t("branch")}
              placeholder={t("allBranches")}
              clearable
              value={branchId}
              onChange={onBranchChange}
              options={branches}
            />
          </div>
        )}
        <div
          className="lg:w-48"
          onPointerDown={onEnsureDocTypes}
          onFocus={onEnsureDocTypes}
        >
          <Select
            aria-label={t("documentType")}
            placeholder={t("allTypes")}
            clearable
            value={docType}
            onChange={onDocTypeChange}
            options={types}
            emptyMessage={typesLoading ? tUi("loading") : undefined}
          />
        </div>
        {hasQueueFilters ? (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            icon={RotateCcw}
            onClick={onResetFilters}
          >
            {tCommon("reset")}
          </Button>
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-3 lg:justify-end">
        <label className="flex shrink-0 items-center gap-2 whitespace-nowrap text-sm text-slate-700">
          <input
            autoComplete="off"
            type="checkbox"
            checked={showInactive}
            onChange={(event) => onShowInactiveChange(event.target.checked)}
          />
          {t("showInactive")}
        </label>
        <Button type="button" icon={Plus} className="shrink-0" onClick={onOpenCapturePicker}>
          {t("capture")}
        </Button>
      </div>
    </div>
  );
});
