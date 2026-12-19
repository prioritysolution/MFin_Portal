"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";
import { BookOpenCheck, Landmark, Maximize2, Minimize2, PanelLeftClose, PanelLeftOpen, PiggyBank } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { EmptyState } from "@/components/shared/EmptyState";
import { EdgeActionPanel } from "@/components/shared/EdgeActionPanel";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionTabs } from "@/components/shared/SectionTabs";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { MemberLedgerAccountExplorer } from "@/features/deposits/member-ledger/components/MemberLedgerAccountExplorer";
import { MemberLedgerAccountHeader } from "@/features/deposits/member-ledger/components/MemberLedgerAccountHeader";
import { MemberLedgerAnalytics } from "@/features/deposits/member-ledger/components/MemberLedgerAnalytics";
import { MemberLedgerFilters } from "@/features/deposits/member-ledger/components/MemberLedgerFilters";
import { MemberLedgerSummaryCards } from "@/features/deposits/member-ledger/components/MemberLedgerSummaryCards";
import { MemberLedgerTransactionTable } from "@/features/deposits/member-ledger/components/MemberLedgerTransactionTable";
import { useMemberLedgerDashboard } from "@/features/deposits/member-ledger/hooks/useMemberLedgerDashboard";
import { depositTypeForSection } from "@/features/deposits/member-ledger/member-ledger.utils";
import {
  STATUS_PENDING,
  STATUS_POSTED,
  STATUS_REJECTED,
} from "@/features/deposits/savings-transaction/savings-transaction.constants";
import { useMemberLedgerPrint } from "./useMemberLedgerPrint";

const MemberLedgerPrintPreview = dynamic(() =>
  import("./MemberLedgerPrintPreview").then((mod) => mod.MemberLedgerPrintPreview),
);

type DepositsMemberLedgerViewProps = {
  isHead?: boolean;
  branchId?: number | null;
  branchName?: string;
  initialMemberId?: number | null;
  initialGroupId?: number | null;
};

export function DepositsMemberLedgerView({
  isHead = false,
  branchId = null,
  branchName = "",
  initialMemberId = null,
  initialGroupId = null,
}: DepositsMemberLedgerViewProps) {
  const t = useTranslations("deposits.memberLedger");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const print = useMemberLedgerPrint();
  const [explorerCollapsed, setExplorerCollapsed] = useState(false);
  const [ledgerExpanded, setLedgerExpanded] = useState(true);

  const ledger = useMemberLedgerDashboard({
    isHead,
    userBranchId: branchId,
    branchName,
    initialMemberId,
    initialGroupId,
    analyticsVisible: !ledgerExpanded,
  });

  const tabs = useMemo(
    () => [
      {
        id: "savings" as const,
        title:
          ledger.savingsCount == null
            ? t("savingsLoading")
            : t("savingsCount", { count: format.number(ledger.savingsCount) }),
        description: t("tabHints.savings"),
        icon: PiggyBank,
      },
      {
        id: "term" as const,
        title:
          ledger.termCount == null
            ? t("termLoading")
            : t("termCount", { count: format.number(ledger.termCount) }),
        description: t("tabHints.term"),
        icon: Landmark,
      },
    ],
    [format, ledger.savingsCount, ledger.termCount, t],
  );

  const startPrint = useCallback(() => {
    const account = ledger.selectedAccount;
    const hasOpeningLine = ledger.usesMemberLedgerTransactions && ledger.summary && ((ledger.datePreset === "fin_year" && ledger.fromDate) || (!ledger.fromDate && ledger.summary.openingEntryMatched === true && ledger.summary.openingDate));
    if (!account || print.busy || ledger.txnLoading || (ledger.txnTotal === 0 && !hasOpeningLine) || ledger.dateError) {
      return;
    }

    const useMemberLedgerApi = Boolean(
      ledger.effectiveAccountMemberId &&
        ledger.txnType === "" &&
        (ledger.txnStatus === "posted" || ledger.txnStatus === "posted_pending") &&
        ledger.appliedTxnSearch === "",
    );

    const statusCd =
      ledger.txnStatus === "posted"
        ? STATUS_POSTED
        : ledger.txnStatus === "pending"
          ? STATUS_PENDING
          : ledger.txnStatus === "rejected"
            ? STATUS_REJECTED
            : undefined;

    void print.start(
      {
        accountId: account.accountId,
        groupId: account.custTypeCd === 1 ? account.custIdPrimary : undefined,
        depositTypeCd: depositTypeForSection(ledger.tab),
        fromDate: ledger.fromDate || undefined,
        toDate: ledger.toDate || undefined,
        transTypeCd: ledger.txnType ? Number(ledger.txnType) : undefined,
        statusCd,
        search: ledger.appliedTxnSearch || undefined,
        section: ledger.tab,
        effectiveMemberId: ledger.effectiveAccountMemberId,
        includePending: ledger.txnStatus === "posted_pending",
        sort: ledger.sort,
        useMemberLedgerApi,
      },
      {
        account,
        fromDate: ledger.fromDate,
        toDate: ledger.toDate,
        sort: ledger.sort,
        showFinancialYearOpening: useMemberLedgerApi && (ledger.datePreset === "fin_year" || (!ledger.fromDate && ledger.summary?.openingEntryMatched === true)),
      },
    );
  }, [ledger, print]);

  return (
    <div className="@container flex min-w-0 flex-col gap-3">
      <PageHeader
        title={t("metaTitle")}
        description={t("metaDescription")}
      />

      <SectionTabs
        tabs={tabs}
        activeId={ledger.tab}
        onChange={ledger.handleSelectTab}
        label={t("tabsLabel")}
        layout="inline"
      />

      <EdgeActionPanel actions={<>
        <Button type="button" variant="secondary" size="sm" icon={explorerCollapsed ? PanelLeftOpen : PanelLeftClose} aria-expanded={!explorerCollapsed} aria-controls="ledger-account-explorer" onClick={() => setExplorerCollapsed((value) => !value)}>
          {explorerCollapsed ? t("workspace.showAccounts") : t("workspace.hideAccounts")}
        </Button>
        <Button type="button" variant="secondary" size="sm" icon={ledgerExpanded ? Minimize2 : Maximize2} aria-pressed={ledgerExpanded} onClick={() => setLedgerExpanded((value) => !value)}>
          {ledgerExpanded ? t("workspace.restoreLedger") : t("workspace.expandLedger")}
        </Button>
      </>}>
      <MemberLedgerFilters
        isHead={ledger.isHead}
        branchId={ledger.branchId}
        branchName={ledger.branchName}
        branches={ledger.branches}
        effectiveBranchId={ledger.effectiveBranchId}
        selectedGroup={ledger.selectedGroup}
        selectedMember={ledger.selectedMember}
        schemeId={ledger.schemeId}
        schemes={ledger.activeSchemes}
        accountStatus={ledger.accountStatus}
        accountSearch={ledger.accountSearch}
        onBranchChange={ledger.handleBranchChange}
        onGroupChange={ledger.handleGroupChange}
        onMemberChange={ledger.handleMemberChange}
        onSchemeChange={ledger.setSchemeId}
        onAccountStatusChange={ledger.setAccountStatus}
        onAccountSearchChange={ledger.setAccountSearch}
        onReset={ledger.handleResetFilters}
      />

      </EdgeActionPanel>

      {ledger.accountsError ? <Alert tone="error">{ledger.accountsError}{ledger.canRetryGroupAccounts ? <Button type="button" variant="secondary" size="sm" onClick={ledger.retryGroupAccounts}>{tCommon("retry")}</Button> : null}</Alert> : null}
      {ledger.txnError ? <Alert tone="error">{ledger.txnError}</Alert> : null}
      {print.error ? <Alert tone="error">{print.error}</Alert> : null}

      <div className={`grid min-w-0 items-start gap-3 ${!explorerCollapsed ? "@[960px]:grid-cols-[260px_minmax(0,1fr)]" : "grid-cols-1"}`}>
        <div id="ledger-account-explorer" className={`workspace-sticky-panel min-w-0 ${explorerCollapsed ? "hidden" : ""}`}>
        <MemberLedgerAccountExplorer
          tab={ledger.tab}
          accounts={ledger.accounts}
          accountsTotal={ledger.accountsTotal}
          accountsHasMore={ledger.accountsHasMore}
          loading={ledger.accountsLoading}
          selectedAccountId={ledger.accountId}
          selectedAccount={ledger.selectedAccount}
          searchKeyword={ledger.accountSearch}
          groupMemberLimitReached={ledger.groupMemberLimitReached}
          groupSection={ledger.groupSection}
          mobileOpen={ledger.mobileExplorerOpen}
          onToggleMobile={ledger.setMobileExplorerOpen}
          onSearchChange={ledger.setAccountSearch}
          onSelectAccount={ledger.selectAccount}
          onLoadMore={ledger.loadMoreAccounts}
        />
        </div>

        <div className="@container flex min-w-0 flex-col gap-3">
          {!ledger.selectedAccount ? (
            <Card className="!p-6">
              <EmptyState
                icon={<BookOpenCheck className="h-5 w-5" aria-hidden="true" />}
                title={t("selectAccount")}
                message={t("selectAccountHint")}
              />
            </Card>
          ) : (
            <>
              <div className={ledgerExpanded ? "hidden" : "contents"}><MemberLedgerAccountHeader
                account={ledger.selectedAccount}
                memberProfile={ledger.memberProfile}
              />

              <MemberLedgerSummaryCards
                summary={ledger.summary}
                currentBalance={ledger.selectedAccount.currentBalance}
                isGroupOwnedAccount={ledger.selectedAccount.custTypeCd === 1}
                hasDateRange={Boolean(ledger.fromDate || ledger.toDate)}
                loading={ledger.txnLoading}
              />

              <MemberLedgerAnalytics
                expanded={ledger.analyticsExpanded}
                onExpandedChange={ledger.setAnalyticsExpanded}
                summary={ledger.summary}
                trendPoints={ledger.trendPoints}
                trendTruncated={ledger.trendTruncated}
                loading={ledger.trendLoading}
                error={ledger.trendError}
                isGroupOwnedAccount={ledger.selectedAccount.custTypeCd === 1}
              />
              </div>
            </>
          )}

          <MemberLedgerTransactionTable
            account={ledger.selectedAccount}
            businessDate={ledger.businessDate}
            datePreset={ledger.datePreset}
            financialYearAvailable={ledger.financialYearAvailable}
            usesMemberLedgerTransactions={ledger.usesMemberLedgerTransactions}
            summary={ledger.summary}
            pageSummary={ledger.pageSummary}
            fromDate={ledger.fromDate}
            toDate={ledger.toDate}
            dateError={ledger.dateError}
            txnType={ledger.txnType}
            txnStatus={ledger.txnStatus}
            sort={ledger.sort}
            txnSearch={ledger.txnSearch}
            rows={ledger.rows}
            total={ledger.txnTotal}
            page={ledger.txnPage}
            pageSize={ledger.txnPageSize}
            loading={ledger.txnLoading}
            sortLimitedNotice={ledger.sortLimitedNotice}
            printPreparing={print.preparing}
            printBusy={print.busy}
            onDatePresetChange={ledger.handleDatePresetChange}
            onDateRangeChange={ledger.handleDateRangeChange}
            onTxnTypeChange={ledger.setTxnType}
            onTxnStatusChange={ledger.setTxnStatus}
            onSortChange={ledger.setSort}
            onTxnSearchChange={ledger.setTxnSearch}
            onResetTxnFilters={ledger.handleResetTxnFilters}
            onPageChange={ledger.setTxnPage}
            onPageSizeChange={ledger.setTxnPageSize}
            onStartPrint={startPrint}
          />
        </div>
      </div>

      {print.report ? (
        <MemberLedgerPrintPreview report={print.report} onClose={print.close} />
      ) : null}
    </div>
  );
}
