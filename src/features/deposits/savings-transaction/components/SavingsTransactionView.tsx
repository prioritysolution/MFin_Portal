"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { UserRound, Users, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { SectionTabs } from "@/components/shared/SectionTabs";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { PageToast, useToastNotice, useToastText } from "@/components/ui/PageToast";
import {
  OPT_DEPOSIT_TYPE,
  TERM_DEPOSIT_TYPE,
} from "@/features/deposits/savings/deposit-account.constants";
import { useBusinessDay } from "@/features/auth/hooks/useBusinessDay";
import { fetchApplOptions, fetchApplOptionsBatch } from "@/features/master/appl-options";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import { useSavingsAccountBalance } from "../hooks/useSavingsAccountBalance";
import { useSavingsAccountSelection } from "../hooks/useSavingsAccountSelection";
import { useSavingsTransactionList } from "../hooks/useSavingsTransactionList";
import {
  buildDepositModeOptions,
  OPT_PAYMENT_MODE,
  OPT_TRANS_TYPE,
  TRANS_DEPOSIT,
  TRANS_WITHDRAWAL,
  type DepositTransMode,
} from "../savings-transaction.constants";
import type {
  GroupCollectionBatchSummary,
  GroupCollectionMember,
  GroupCollectionType,
} from "../types/savings-group-collection.types";
import type { SavingsTransactionReportContext } from "../types/savings-transaction.types";
import { SavingsTransactionFilters } from "./SavingsTransactionFilters";
import { SavingsTransactionForm } from "./SavingsTransactionForm";
import { SavingsTransactionHistory } from "./SavingsTransactionHistory";
import { useSavingsTransactionLabels } from "./useSavingsTransactionLabels";
import { useSavingsTransactionPrint } from "./useSavingsTransactionPrint";

const AccountPickerModal = dynamic(
  () => import("@/features/lookups").then((mod) => mod.SavingsAccountPickerModal),
  { ssr: false },
);
const SavingsTransactionPrintReport = dynamic(
  () =>
    import("./SavingsTransactionPrintReport").then((mod) => mod.SavingsTransactionPrintReport),
  { ssr: false },
);
const SavingsGroupCollectionPanel = dynamic(
  () =>
    import("./SavingsGroupCollectionPanel").then((mod) => mod.SavingsGroupCollectionPanel),
  { ssr: false },
);
const SavingsGroupBatchModal = dynamic(
  () => import("./SavingsGroupBatchHistory").then((mod) => mod.SavingsGroupBatchModal),
  { ssr: false },
);

type SavingsTransactionViewProps = {
  transactionType: GroupCollectionType;
  writesEnabled: boolean;
  recoveryScope?: string | null;
  /** Preselects this account in the form and scopes the list to it. */
  initialAccountId?: number | null;
  reportContext: SavingsTransactionReportContext;
};

export function SavingsTransactionView({
  transactionType,
  writesEnabled,
  recoveryScope = null,
  initialAccountId = null,
  reportContext,
}: SavingsTransactionViewProps) {
  const t = useTranslations("deposits.savingsTransaction");
  const { money } = useSavingsTransactionLabels();
  const { businessDate: today } = useBusinessDay();

  const tab = useSearchParams().get("tab") === "group" ? "group" : "individual";
  const groupView = tab === "group";
  const [groupTabVisited, setGroupTabVisited] = useState(groupView);
  useEffect(() => {
    if (groupView) queueMicrotask(() => setGroupTabVisited(true));
  }, [groupView]);

  const [entryGroup, setEntryGroup] = useState<Group | null>(null);
  const [groupMembers, setGroupMembers] = useState<GroupCollectionMember[]>([]);
  const [groupEntryLocked, setGroupEntryLocked] = useState(false);
  const [groupEntryExpanded, setGroupEntryExpanded] = useState(false);
  const [viewingBatch, setViewingBatch] = useState<GroupCollectionBatchSummary | null>(null);

  const [notice, setNotice] = useToastNotice();
  const [formError, setFormError] = useToastText();
  const showPrintError = useCallback(
    (text: string) => setNotice({ tone: "error", text }),
    [setNotice],
  );
  const print = useSavingsTransactionPrint(showPrintError);

  const [typeOptions, setTypeOptions] = useState<{ value: string; label: string }[]>([]);
  const [depositTypeOptions, setDepositTypeOptions] = useState<{ value: string; label: string }[]>(
    [],
  );
  const [depositModeOptions, setDepositModeOptions] = useState<
    { value: DepositTransMode; label: string }[]
  >(() => [
    { value: "CA", label: t("modes.CA") },
    { value: "OL", label: t("modes.OL") },
  ]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadOptions() {
      let paymentModesLoaded = true;
      const [types, depositTypes, paymentModes] = await fetchApplOptionsBatch(
        [OPT_TRANS_TYPE, OPT_DEPOSIT_TYPE, OPT_PAYMENT_MODE],
        false,
        controller.signal,
      )
        .then((groups) => [
          groups[OPT_TRANS_TYPE] ?? [],
          groups[OPT_DEPOSIT_TYPE] ?? [],
          groups[OPT_PAYMENT_MODE] ?? [],
        ])
        .catch(() =>
          Promise.all([
            fetchApplOptions(OPT_TRANS_TYPE, false, controller.signal).catch(() => []),
            fetchApplOptions(OPT_DEPOSIT_TYPE, false, controller.signal).catch(() => []),
            fetchApplOptions(OPT_PAYMENT_MODE, false, controller.signal).catch(() => {
              paymentModesLoaded = false;
              return [];
            }),
          ]),
        );
      if (controller.signal.aborted) return;
      if (paymentModesLoaded) {
        setDepositModeOptions(buildDepositModeOptions(paymentModes, (code) => t(`modes.${code}`)));
      }
      const mappedTypes = types
        .filter(
          (option) => option.optCode === TRANS_DEPOSIT || option.optCode === TRANS_WITHDRAWAL,
        )
        .slice()
        .sort((a, b) => a.srlNo - b.srlNo)
        .map((option) => ({
          value: String(option.optCode),
          label: option.optDescription,
        }));
      setTypeOptions(
        mappedTypes.length > 0
          ? mappedTypes
          : [
              { value: "1", label: t("types.1") },
              { value: "2", label: t("types.2") },
            ],
      );
      setDepositTypeOptions(
        depositTypes
          .slice()
          .sort((a, b) => a.srlNo - b.srlNo)
          .map((option) => ({
            value: String(option.optCode),
            label: option.optDescription,
          })),
      );
    }
    void loadOptions();
    return () => {
      controller.abort();
    };
  }, [t]);

  const clearAccountError = useCallback(() => setFormError(null), [setFormError]);

  const selection = useSavingsAccountSelection({
    initialAccountId,
    onClearAccountError: clearAccountError,
  });

  const {
    balance,
    balanceError,
    postingVouchers,
    refreshBalance,
    postVouchers,
  } = useSavingsAccountBalance(selection.accountId, {
    fallbackErrorText: t("form.accountRequired"),
    onErrorMessage: setFormError,
    onNotice: setNotice,
  });

  const history = useSavingsTransactionList({
    groupView,
    transactionType,
    scopeAccountId: selection.scopeAccountId,
    today,
    batchListFailedMessage: t("bulk.batchListFailed"),
    emptyTableMessage: t("table.empty"),
  });

  const handleSubmitted = useCallback(() => {
    refreshBalance();
    history.refreshHistory();
  }, [history, refreshBalance]);

  const startPrint = useCallback(() => {
    if (print.busy) return;
    setNotice(null);
    void print.start(history.listQuery);
  }, [history.listQuery, print, setNotice]);

  return (
    <div className="flex flex-col gap-4">
      <SectionTabs<"individual" | "group">
        label={t("tabs.label")}
        activeId={tab}
        tabs={[
          { id: "individual", title: t("tabs.individual"), icon: UserRound },
          { id: "group", title: t("tabs.group"), icon: Users },
        ]}
        onChange={(value) => {
          if (value === tab) return;
          if (value === "group") setGroupTabVisited(true);
          const url = new URL(window.location.href);
          if (value === "group") {
            url.searchParams.set("tab", "group");
          } else {
            url.searchParams.delete("tab");
          }
          window.history.replaceState(null, "", url);
          setViewingBatch(null);
          history.resetForTab(value === "group");
        }}
      />
      <PageToast message={notice?.text ?? null} tone={notice?.tone} />
      <PageToast message={formError} tone="error" />
      {!writesEnabled && <Alert tone="warning">{t("writesUnavailable")}</Alert>}
      {tab === "individual" &&
      selection.scopeAccountId != null &&
      selection.scopeAccount?.depositTypeCd === TERM_DEPOSIT_TYPE ? (
        <Alert tone="info">{t("form.termHistoryOnly")}</Alert>
      ) : null}

      <div role="tabpanel" aria-label={t("tabs.individual")} hidden={tab !== "individual"}>
        <SavingsTransactionForm
          transactionType={transactionType}
          writesEnabled={writesEnabled}
          recoveryScope={recoveryScope}
          today={today}
          selected={selection.selected}
          accountQuery={selection.accountQuery}
          accountLookup={selection.accountLookup}
          balance={balance}
          balanceError={balanceError}
          postingVouchers={postingVouchers}
          typeOptions={typeOptions}
          depositModeOptions={depositModeOptions}
          officers={selection.officers}
          foId={selection.foId}
          money={money}
          onAccountInputChange={selection.handleAccountInputChange}
          onPickAccount={selection.pickAccount}
          onClearAccount={selection.clearAccount}
          onOpenPicker={selection.openPicker}
          onPostVouchers={() => void postVouchers()}
          onRetryBalance={refreshBalance}
          onOfficerChange={selection.setFoId}
          onFormError={setFormError}
          onNotice={setNotice}
          onSubmitted={handleSubmitted}
        />
      </div>

      {(selection.pickerOpen || selection.pickerOpened) && (
        <AccountPickerModal
          open={selection.pickerOpen}
          selectedAccountId={selection.accountId ? Number(selection.accountId) : null}
          initialKeyword={selection.pickerKeyword}
          onClose={selection.closePicker}
          onSelect={selection.pickAccount}
        />
      )}

      {tab === "individual" && selection.scopeAccountId != null ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm">
          <span className="min-w-0 text-slate-700">
            {t("accountScope", {
              account: selection.scopeAccount
                ? selection.scopeAccount.fullAccountNo || selection.scopeAccount.applNo
                : String(selection.scopeAccountId),
            })}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={X}
            onClick={() => {
              selection.setScopeAccountId(null);
              history.setPage(1);
            }}
          >
            {t("clearScope")}
          </Button>
        </div>
      ) : null}

      {groupTabVisited ? (
        <div role="tabpanel" aria-label={t("tabs.group")} hidden={!groupView}>
          <SavingsGroupCollectionPanel
            key={entryGroup?.groupId ?? "none"}
            transactionType={transactionType}
            writesEnabled={writesEnabled}
            depositModeOptions={depositModeOptions}
            group={entryGroup}
            members={groupMembers}
            expanded={groupEntryExpanded}
            onExpandedChange={setGroupEntryExpanded}
            onGroupChange={(group) => {
              if (groupEntryLocked || group?.groupId === entryGroup?.groupId) return;
              setEntryGroup(group);
              setGroupMembers([]);
            }}
            onMembersChange={setGroupMembers}
            onLockChange={setGroupEntryLocked}
            onSaved={(_batch, message) => {
              if (message) setNotice({ tone: "success", text: message });
              refreshBalance();
              history.refreshHistory();
            }}
          />
        </div>
      ) : null}

      <SavingsTransactionFilters
        groupView={groupView}
        today={today}
        selectedGroup={history.selectedGroup}
        filters={history.filters}
        depositTypeOptions={depositTypeOptions}
        onGroupChange={(group) => {
          if (group?.groupId === history.selectedGroup?.groupId) return;
          history.setSelectedGroup(group);
          history.setPage(1);
        }}
        onFiltersChange={history.setFilters}
        onDateRangeChange={history.applyDateRange}
        onReset={history.resetFilters}
      />

      <SavingsTransactionHistory
        groupView={groupView}
        rows={history.rows}
        batchRows={history.batchRows}
        page={history.page}
        pageSize={history.pageSize}
        total={history.total}
        loading={history.loading}
        loadError={history.loadError}
        printBusy={print.busy}
        onPageChange={history.setPage}
        onPageSizeChange={history.setPageSize}
        onRetry={history.refreshHistory}
        onStartPrint={startPrint}
        onViewBatch={setViewingBatch}
      />

      {groupView && viewingBatch ? (
        <SavingsGroupBatchModal
          batchSummary={viewingBatch}
          onClose={() => setViewingBatch(null)}
        />
      ) : null}

      {print.report ? (
        <SavingsTransactionPrintReport
          report={print.report}
          context={reportContext}
          onClose={print.close}
        />
      ) : null}
    </div>
  );
}
