"use client";

import { useState } from "react";
import { Building2, RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/Card";
import { FormField, SelectField } from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import type { DepositProductScheme } from "@/features/deposits/savings/types/deposit-account.types";
import type { Branch } from "@/features/master/branch/types/branch.types";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import type { LedgerMemberOption } from "../hooks/useMemberLedgerDashboard";
import type { LedgerAccountStatusFilter } from "../member-ledger.utils";
import { MemberLedgerGroupSelect } from "./MemberLedgerGroupSelect";
import { MemberLedgerMemberSelect } from "./MemberLedgerMemberSelect";

type MemberLedgerFiltersProps = {
  isHead: boolean;
  branchId: string;
  branchName: string;
  branches: Branch[];
  effectiveBranchId?: number;
  selectedGroup: Group | null;
  selectedMember: LedgerMemberOption | null;
  schemeId: string;
  schemes: DepositProductScheme[];
  accountStatus: LedgerAccountStatusFilter;
  accountSearch: string;
  onBranchChange: (branchId: string) => void;
  onGroupChange: (group: Group | null) => void;
  onMemberChange: (member: LedgerMemberOption | null) => void;
  onSchemeChange: (schemeId: string) => void;
  onAccountStatusChange: (status: LedgerAccountStatusFilter) => void;
  onAccountSearchChange: (keyword: string) => void;
  onReset: () => void;
};

export function MemberLedgerFilters({
  isHead,
  branchId,
  branchName,
  branches,
  effectiveBranchId,
  selectedGroup,
  selectedMember,
  schemeId,
  schemes,
  accountStatus,
  accountSearch,
  onBranchChange,
  onGroupChange,
  onMemberChange,
  onSchemeChange,
  onAccountStatusChange,
  onAccountSearchChange,
  onReset,
}: MemberLedgerFiltersProps) {
  const t = useTranslations("deposits.memberLedger");
  const tUi = useTranslations("ui");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const activeCount = Number(Boolean(branchId)) + Number(Boolean(selectedGroup)) + Number(Boolean(selectedMember)) + Number(Boolean(schemeId)) + Number(accountStatus !== "all") + Number(Boolean(accountSearch));

  return (
    <div className="min-w-0">
    <div className="mb-2 sm:hidden">
      <Button type="button" variant="secondary" size="sm" icon={SlidersHorizontal} aria-expanded={mobileFiltersOpen} aria-controls="member-ledger-filters" onClick={() => setMobileFiltersOpen((open) => !open)}>
        {t("workspace.filters", { count: activeCount })}
      </Button>
    </div>
    <div id="member-ledger-filters" className={mobileFiltersOpen ? "block" : "hidden sm:block"}>
    <Card className="!p-3">
      <div className="grid min-w-0 grid-cols-1 items-end gap-3 sm:grid-cols-2 @[900px]:grid-cols-[repeat(3,minmax(0,1fr))_minmax(0,1.2fr)_auto]">
      {isHead ? (
        <SelectField
          label={t("hierarchy.branch")}
          value={branchId}
          placeholder={t("hierarchy.allBranches")}
          searchPlaceholder={tUi("selectSearch")}
          emptyMessage={tUi("selectEmpty")}
          menuFitContent
          onChange={onBranchChange}
          options={[
            { value: "", label: t("hierarchy.allBranches") },
            ...branches.map((branch) => ({
              value: String(branch.branchId),
              label: branch.branchCode ? `${branch.branchCode} · ${branch.branchName}` : branch.branchName,
            })),
          ]}
        />
      ) : (
        <div className="min-w-0">
          <span className="mb-1.5 block text-xs font-semibold text-muted">
            {t("hierarchy.branch")}
          </span>
          <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-border bg-surface-muted px-3 py-2.5 text-sm font-medium text-foreground">
            <Building2 className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
            <span className="truncate">{branchName || t("hierarchy.branchFixed")}</span>
          </div>
        </div>
      )}

      <MemberLedgerGroupSelect
        key={`group-${effectiveBranchId ?? "all"}`}
        branchId={effectiveBranchId}
        value={selectedGroup}
        onChange={onGroupChange}
      />

      <MemberLedgerMemberSelect
        key={`member-${effectiveBranchId ?? "all"}-${selectedGroup?.groupId ?? "all"}`}
        branchId={effectiveBranchId}
        groupId={selectedGroup?.groupId}
        value={selectedMember}
        onChange={onMemberChange}
      />

      <FormField label={t("search.label")} className="min-w-0">
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-muted-soft" aria-hidden="true" />
          <Input id="member-ledger-top-search" autoComplete="off" value={accountSearch} onChange={(event) => onAccountSearchChange(event.target.value)} placeholder={t("search.placeholder")} className="ps-9 pe-9" aria-label={t("search.label")} />
          {accountSearch ? <button type="button" aria-label={t("search.clear")} title={t("search.clear")} onClick={() => onAccountSearchChange("")} className="absolute end-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"><X className="h-3.5 w-3.5" /></button> : null}
        </div>
      </FormField>
      <Button type="button" variant="secondary" icon={RotateCcw} onClick={onReset}>{t("hierarchy.resetFilters")}</Button>
      </div>

      <details className="mt-2 min-w-0 sm:open:pb-10">
        <summary className="inline-flex min-h-9 cursor-pointer items-center rounded-lg px-2 text-xs font-semibold text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-brand">{t("workspace.advanced")}</summary>
        <div className="mt-2 grid min-w-0 gap-3 border-t border-border pt-3 sm:grid-cols-2 @[900px]:max-w-xl">
      <SelectField
        label={t("hierarchy.scheme")}
        value={schemeId}
        placeholder={t("hierarchy.allSchemes")}
        searchPlaceholder={tUi("selectSearch")}
        emptyMessage={tUi("selectEmpty")}
        menuFitContent
        onChange={onSchemeChange}
        options={[
          { value: "", label: t("hierarchy.allSchemes") },
          ...schemes.map((scheme) => ({
            value: String(scheme.schemeId),
            label: scheme.schemeCode
              ? `${scheme.schemeCode} · ${scheme.schemeName}`
              : scheme.schemeName,
          })),
        ]}
      />

      <SelectField
        label={t("hierarchy.accountStatus")}
        value={accountStatus}
        searchable={false}
        clearable={false}
        onChange={(value) => onAccountStatusChange((value as LedgerAccountStatusFilter) || "all")}
        options={[
          { value: "all", label: t("hierarchy.statusAll") },
          { value: "open", label: t("hierarchy.statusOpen") },
          { value: "closed", label: t("hierarchy.statusClosed") },
        ]}
      />
        </div>
      </details>

    </Card>
    </div>
    </div>
  );
}
