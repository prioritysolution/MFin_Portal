"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useBusinessDay } from "@/features/auth/hooks/useBusinessDay";
import {
  SAVINGS_DEPOSIT_TYPE,
  TERM_DEPOSIT_TYPE,
} from "@/features/deposits/savings/deposit-account.constants";
import {
  fetchDepositAccounts,
  fetchDepositProducts,
  isDepositAccountClientError,
} from "@/features/deposits/savings/services/deposit-account-client";
import type { DepositProductScheme } from "@/features/deposits/savings/types/deposit-account.types";
import {
  STATUS_PENDING,
  STATUS_POSTED,
  STATUS_REJECTED,
} from "@/features/deposits/savings-transaction/savings-transaction.constants";
import {
  fetchSavingsTransactions,
  isSavingsTransactionClientError,
} from "@/features/deposits/savings-transaction/services/savings-transaction-client";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import type { Branch } from "@/features/master/branch/types/branch.types";
import { fetchFinYearList } from "@/features/master/fin-year/services/fin-year-client";
import type { FinYear } from "@/features/master/fin-year/types/fin-year.types";
import { fetchGroups } from "@/features/onboarding/group-management/services/group-client";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import { fetchMemberById } from "@/features/onboarding/member-registration/services/member-client";
import { DEFAULT_SEARCH_DEBOUNCE_MS, isAbortError } from "@/hooks";
import {
  buildBalanceTrendPoints,
  computeLedgerDatePresetRange,
  depositTypeForSection,
  fromMemberLedgerTransaction,
  fromSavingsTransaction,
  normalizeFinYearDate,
  resolveAccountMemberId,
  type LedgerAccountItem,
  type LedgerAccountStatusFilter,
  type LedgerDatePreset,
  type LedgerDisplayRow,
  type LedgerTrendPoint,
  type LedgerTxnStatusFilter,
  type LedgerTxnTypeFilter,
} from "../member-ledger.utils";
import {
  fetchGroupLedgerAccounts,
  fetchMemberLedger,
  fetchMemberLedgerTransactions,
  isMemberLedgerClientError,
} from "../services/member-ledger-client";
import type {
  MemberLedgerMember,
  MemberLedgerPageSummary,
  MemberLedgerSectionKey,
  MemberLedgerSummary,
  GroupLedgerResult,
} from "../types/member-ledger.types";

const ACCOUNT_PAGE_SIZE = 25;

export type LedgerMemberOption = {
  memberId: number;
  memberCode: string;
  refCode: string;
  memberName: string;
  groupId: number | null;
  groupName: string;
};

export type UseMemberLedgerDashboardProps = {
  isHead: boolean;
  userBranchId: number | null;
  branchName: string;
  initialMemberId?: number | null;
  initialGroupId?: number | null;
  analyticsVisible?: boolean;
};

function parsePositiveParam(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function readClientErrorMessage(error: unknown, fallback: string): string {
  if (isMemberLedgerClientError(error)) return error.message;
  if (isDepositAccountClientError(error)) return error.message;
  if (isSavingsTransactionClientError(error)) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function useMemberLedgerDashboard({
  isHead,
  userBranchId,
  branchName,
  initialMemberId = null,
  initialGroupId = null,
  analyticsVisible = true,
}: UseMemberLedgerDashboardProps) {
  const t = useTranslations("deposits.memberLedger");
  const searchParams = useSearchParams();
  const { businessDate } = useBusinessDay();

  const urlMemberId = parsePositiveParam(searchParams.get("member_id")) ?? initialMemberId;
  const urlGroupId = parsePositiveParam(searchParams.get("group_id")) ?? initialGroupId;
  const [initialScopeResolved, setInitialScopeResolved] = useState(() => !urlGroupId && !urlMemberId);
  const appliedUrlScope = useRef<{ groupId: number | null; memberId: number | null } | null>(null);

  const [tab, setTab] = useState<MemberLedgerSectionKey>("savings");

  // Hierarchical filters
  const [branchId, setBranchId] = useState<string>(() =>
    !isHead && userBranchId != null ? String(userBranchId) : "",
  );
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);
  const [selectedMember, setSelectedMember] = useState<LedgerMemberOption | null>(null);
  const [schemeId, setSchemeId] = useState("");
  const [accountStatus, setAccountStatus] = useState<LedgerAccountStatusFilter>("all");
  const [accountSearch, setAccountSearch] = useState("");
  const [appliedAccountSearch, setAppliedAccountSearch] = useState("");

  // Reference lists
  const [branches, setBranches] = useState<Branch[]>([]);
  const [savingsSchemes, setSavingsSchemes] = useState<DepositProductScheme[]>([]);
  const [termSchemes, setTermSchemes] = useState<DepositProductScheme[]>([]);
  const [activeFinYear, setActiveFinYear] = useState<FinYear | null>(null);

  // Account explorer
  const [accountPage, setAccountPage] = useState(1);
  const [accounts, setAccounts] = useState<LedgerAccountItem[]>([]);
  const [accountsTotal, setAccountsTotal] = useState(0);
  const [accountsHasMore, setAccountsHasMore] = useState(false);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [groupMemberLimitReached, setGroupMemberLimitReached] = useState(false);
  const [groupReload, setGroupReload] = useState(0);
  const [groupSections, setGroupSections] = useState<GroupLedgerResult["sections"] | null>(null);

  const [savingsCount, setSavingsCount] = useState<number | null>(null);
  const [termCount, setTermCount] = useState<number | null>(null);

  const [accountId, setAccountId] = useState<number | null>(null);
  const [memberProfile, setMemberProfile] = useState<MemberLedgerMember | null>(null);

  // Transaction controls
  const [datePreset, setDatePreset] = useState<LedgerDatePreset>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [txnType, setTxnType] = useState<LedgerTxnTypeFilter>("");
  const [txnStatus, setTxnStatus] = useState<LedgerTxnStatusFilter>("posted");
  const [sort, setSort] = useState<"desc" | "asc">("desc");
  const [txnSearch, setTxnSearch] = useState("");
  const [appliedTxnSearch, setAppliedTxnSearch] = useState("");
  const [txnPage, setTxnPage] = useState(1);
  const [txnPageSize, setTxnPageSize] = useState(20);

  // Transactions + Summary
  const [summary, setSummary] = useState<MemberLedgerSummary | null>(null);
  const [pageSummary, setPageSummary] = useState<MemberLedgerPageSummary | null>(null);
  const [rows, setRows] = useState<LedgerDisplayRow[]>([]);
  const [txnTotal, setTxnTotal] = useState(0);
  const [txnLoading, setTxnLoading] = useState(false);
  const [txnError, setTxnError] = useState<string | null>(null);
  const [sortLimitedNotice, setSortLimitedNotice] = useState(false);

  // Collapsible Analytics
  const [analyticsExpanded, setAnalyticsExpanded] = useState(true);
  const [trendPoints, setTrendPoints] = useState<LedgerTrendPoint[]>([]);
  const [trendTruncated, setTrendTruncated] = useState(false);
  const [trendLoading, setTrendLoading] = useState(false);
  const [trendError, setTrendError] = useState<string | null>(null);

  // Mobile/Tablet Account Explorer Drawer toggle
  const [mobileExplorerOpen, setMobileExplorerOpen] = useState(false);

  const loadErrorText = t("loadError");
  const loadErrorRef = useRef(loadErrorText);
  useEffect(() => {
    loadErrorRef.current = loadErrorText;
  }, [loadErrorText]);

  // Sync URL deep-link state without triggering full route navigation
  const syncUrlScope = useCallback((nextGroupId: number | null, nextMemberId: number | null) => {
    if (typeof window === "undefined") return;
    appliedUrlScope.current = { groupId: nextGroupId, memberId: nextMemberId };
    const url = new URL(window.location.href);
    if (nextGroupId != null && nextGroupId > 0) url.searchParams.set("group_id", String(nextGroupId));
    else url.searchParams.delete("group_id");
    if (nextMemberId != null && nextMemberId > 0) url.searchParams.set("member_id", String(nextMemberId));
    else url.searchParams.delete("member_id");
    window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  // Debounce account search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAppliedAccountSearch((current) => {
        const trimmed = accountSearch.trim();
        if (current !== trimmed) {
          setAccountPage(1);
        }
        return trimmed;
      });
    }, DEFAULT_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [accountSearch]);

  // Debounce transaction search
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAppliedTxnSearch((current) => {
        const trimmed = txnSearch.trim();
        if (current !== trimmed) {
          setTxnPage(1);
        }
        return trimmed;
      });
    }, DEFAULT_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [txnSearch]);

  // Reference metadata does not depend on the selected group or member.
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function loadMeta() {
      const [branchRes, sbProdRes, tdProdRes, fyRes] = await Promise.all([
        isHead ? fetchBranchList({ perPage: 200, isActive: 1 }, signal).catch(() => null) : Promise.resolve(null),
        fetchDepositProducts({ depositTypeCd: SAVINGS_DEPOSIT_TYPE, isActive: -1 }, signal).catch(() => []),
        fetchDepositProducts({ depositTypeCd: TERM_DEPOSIT_TYPE, isActive: -1 }, signal).catch(() => []),
        fetchFinYearList({ isActive: 1, perPage: 20 }, signal).catch(() => null),
      ]);
      if (signal.aborted) return;

      if (branchRes?.items) setBranches(branchRes.items);
      setSavingsSchemes(sbProdRes.flatMap((product) => product.schemes));
      setTermSchemes(tdProdRes.flatMap((product) => product.schemes));
      if (fyRes?.items?.length) {
        const current = fyRes.items.find((fy) => fy.isActive);
        setActiveFinYear(current ?? null);
      }

    }

    void loadMeta();
    return () => controller.abort();
  }, [isHead]);

  useEffect(() => {
    if (appliedUrlScope.current?.groupId === urlGroupId && appliedUrlScope.current?.memberId === urlMemberId) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function loadInitialScope() {
      const [initGroupRes, initMemberRes] = await Promise.all([
        urlGroupId ? fetchGroups({ groupId: urlGroupId, perPage: 1 }, signal).catch(() => null) : Promise.resolve(null),
        urlMemberId ? fetchMemberById(urlMemberId, signal).catch(() => null) : Promise.resolve(null),
      ]);
      if (signal.aborted) return;
      appliedUrlScope.current = { groupId: urlGroupId, memberId: urlMemberId };
      const loadedGroup = initGroupRes?.items?.[0] ?? null;
      if (loadedGroup) {
        setSelectedGroup(loadedGroup);
        if (isHead && loadedGroup.branchId) {
          setBranchId(String(loadedGroup.branchId));
        }
      }
      if (initMemberRes) {
        setSelectedMember({
          memberId: initMemberRes.memberId,
          memberCode: initMemberRes.memberCode != null ? String(initMemberRes.memberCode) : "",
          refCode: initMemberRes.refCode ?? "",
          memberName: initMemberRes.memberName,
          groupId: initMemberRes.groupId ?? null,
          groupName: initMemberRes.groupName ?? "",
        });
      }
      setInitialScopeResolved(true);
    }

    void loadInitialScope();
    return () => controller.abort();
  }, [isHead, urlGroupId, urlMemberId]);

  const effectiveBranchId = useMemo(() => {
    if (!isHead) return userBranchId ?? undefined;
    const parsed = Number(branchId);
    return branchId && Number.isInteger(parsed) && parsed > 0 ? parsed : undefined;
  }, [branchId, isHead, userBranchId]);

  const depositTypeCd = depositTypeForSection(tab);
  const otherDepositTypeCd = tab === "savings" ? TERM_DEPOSIT_TYPE : SAVINGS_DEPOSIT_TYPE;
  const activeSchemes = tab === "savings" ? savingsSchemes : termSchemes;
  // Load accounts & dual tab counts
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    if (!initialScopeResolved) return () => controller.abort();

    async function loadAccounts() {
      setAccountsLoading(true);
      setAccountsError(null);
      if (selectedGroup && !selectedMember) setGroupSections(null);
      if (accountPage === 1) {
        setSavingsCount(null);
        setTermCount(null);
        setGroupMemberLimitReached(false);
      }

      try {
        const isClosedParam =
          accountStatus === "open" ? false : accountStatus === "closed" ? true : undefined;
        const parsedSchemeId = schemeId ? Number(schemeId) : undefined;

        // Group overview is returned in one server-paginated request.
        if (selectedGroup && !selectedMember) {
          const result = await fetchGroupLedgerAccounts({ groupId: selectedGroup.groupId, branchId: effectiveBranchId, depositTypeCd: depositTypeCd as 1 | 2, accountState: accountStatus, schemeId: parsedSchemeId, keyword: appliedAccountSearch || undefined, page: accountPage, perPage: ACCOUNT_PAGE_SIZE }, signal);
          if (signal.aborted) return;
          setAccounts((current) => {
            const byId = new Map((accountPage === 1 ? [] : current).map((account) => [account.accountId, account]));
            for (const account of result.accounts) byId.set(account.accountId, account);
            const merged = [...byId.values()];
            setAccountId((currentId) => currentId != null && merged.some((item) => item.accountId === currentId) ? currentId : merged[0]?.accountId ?? null);
            return merged;
          });
          setSavingsCount(result.savingsCount);
          setTermCount(result.termCount);
          setGroupSections(result.sections);
          setAccountsTotal(result.meta.total);
          setAccountsHasMore(result.meta.hasMore);
          setGroupMemberLimitReached(false);
          setMemberProfile(null);
          return;
        }

        // Case B: Server-paginated DepositAccountList (All Accounts or specific Member)
        const activeQuery = {
          page: accountPage,
          perPage: ACCOUNT_PAGE_SIZE,
          depositTypeCd,
          branchId: effectiveBranchId,
          memberId: selectedMember?.memberId,
          schemeId: parsedSchemeId,
          isClosed: isClosedParam,
          search: appliedAccountSearch || undefined,
        };

        const countOtherPromise =
          accountPage === 1
            ? fetchDepositAccounts(
                {
                  page: 1,
                  perPage: 1,
                  depositTypeCd: otherDepositTypeCd,
                  branchId: effectiveBranchId,
                  memberId: selectedMember?.memberId,
                  isClosed: isClosedParam,
                  search: appliedAccountSearch || undefined,
                },
                signal,
              )
            : Promise.resolve(null);

        const memberLedgerPromise =
          selectedMember && accountPage === 1
            ? fetchMemberLedger(selectedMember.memberId, signal).catch(() => null)
            : Promise.resolve(null);

        const [activeRes, otherRes, memberLedgerRes] = await Promise.all([
          fetchDepositAccounts(activeQuery, signal),
          countOtherPromise,
          memberLedgerPromise,
        ]);
        if (signal.aborted) return;

        const mappedItems: LedgerAccountItem[] = activeRes.items.map((acc) => ({
          ...acc,
          groupName:
            acc.custTypeCd === 1
              ? acc.primaryName
              : selectedMember?.groupName || selectedGroup?.groupName || null,
          resolvedMemberId:
            selectedMember?.memberId ?? (acc.custTypeCd === 2 ? acc.custIdPrimary : null),
        }));

        setAccounts((current) => {
          const base = accountPage === 1 ? [] : current;
          const byId = new Map<number, LedgerAccountItem>();
          for (const row of base) byId.set(row.accountId, row);
          for (const row of mappedItems) byId.set(row.accountId, row);
          const merged = [...byId.values()];
          setAccountId((selectedId) =>
            selectedId != null && merged.some((item) => item.accountId === selectedId)
              ? selectedId
              : (merged[0]?.accountId ?? null),
          );
          return merged;
        });

        const totalMatching = activeRes.meta?.total ?? mappedItems.length;
        setAccountsTotal(totalMatching);
        setAccountsHasMore(
          Boolean(activeRes.meta && activeRes.meta.currentPage < activeRes.meta.lastPage),
        );

        if (tab === "savings") {
          setSavingsCount(totalMatching);
          if (otherRes) setTermCount(otherRes.meta?.total ?? otherRes.items.length);
        } else {
          setTermCount(totalMatching);
          if (otherRes) setSavingsCount(otherRes.meta?.total ?? otherRes.items.length);
        }

        if (accountPage === 1) {
          setMemberProfile(memberLedgerRes?.member ?? null);
        }
      } catch (error) {
        if (!signal.aborted && !isAbortError(error)) {
          setAccountsError(readClientErrorMessage(error, loadErrorRef.current));
          if (accountPage === 1) {
            setAccounts([]);
            setAccountId(null);
            setAccountsTotal(0);
            setAccountsHasMore(false);
          }
        }
      } finally {
        if (!signal.aborted) {
          setAccountsLoading(false);
        }
      }
    }

    void loadAccounts();
    return () => controller.abort();
  }, [
    tab,
    depositTypeCd,
    otherDepositTypeCd,
    effectiveBranchId,
    selectedGroup,
    selectedMember,
    schemeId,
    accountStatus,
    appliedAccountSearch,
    accountPage,
    groupReload,
    initialScopeResolved,
  ]);

  const selectedAccount = useMemo(
    () => accounts.find((item) => item.accountId === accountId) ?? null,
    [accounts, accountId],
  );

  const effectiveAccountMemberId = useMemo(
    () => resolveAccountMemberId(selectedAccount, selectedMember?.memberId ?? null),
    [selectedAccount, selectedMember?.memberId],
  );

  const dateError = Boolean(fromDate && toDate && toDate < fromDate);
  const fyStart = normalizeFinYearDate(activeFinYear?.startDate);
  const fyEnd = normalizeFinYearDate(activeFinYear?.endDate);
  const financialYearAvailable = Boolean(fyStart && fyEnd && fyStart <= fyEnd);
  const usesMemberLedgerTransactions = Boolean(effectiveAccountMemberId && txnType === "" && (txnStatus === "posted" || txnStatus === "posted_pending") && appliedTxnSearch === "");

  // Load Transactions + Authoritative Summary
  useEffect(() => {
    if (!selectedAccount || dateError) {
      let cancelled = false;
      queueMicrotask(() => {
        if (cancelled) return;
        setSummary(null);
        setPageSummary(null);
        setRows([]);
        setTxnTotal(0);
        setTxnError(null);
        setSortLimitedNotice(false);
      });
      return () => {
        cancelled = true;
      };
    }

    const activeAccount = selectedAccount;
    const controller = new AbortController();
    const { signal } = controller;

    async function loadTransactions() {
      setTxnLoading(true);
      setTxnError(null);
      setSortLimitedNotice(false);
      setPageSummary(null);
      setSummary(null);

      const useLedgerTableDirectly = Boolean(
        effectiveAccountMemberId &&
          txnType === "" &&
          (txnStatus === "posted" || txnStatus === "posted_pending") &&
          appliedTxnSearch === "",
      );

      try {
        if (useLedgerTableDirectly && effectiveAccountMemberId) {
          const result = await fetchMemberLedgerTransactions(
            {
              memberId: effectiveAccountMemberId,
              accountId: activeAccount.accountId,
              section: tab,
              fromDate: fromDate || undefined,
              toDate: toDate || undefined,
              includePending: txnStatus === "posted_pending",
              sort,
              page: txnPage,
              perPage: txnPageSize,
            },
            signal,
          );
          if (signal.aborted) return;
          setSummary(result.summary);
          setPageSummary(result.pageSummary ?? null);
          setRows(result.transactions.map(fromMemberLedgerTransaction));
          setTxnTotal(result.meta.total);
          return;
        }

        // Subfilter mode (Type, Pending-only, Rejected-only, Search) or Group-owned account
        const statusCd =
          txnStatus === "posted"
            ? STATUS_POSTED
            : txnStatus === "pending"
              ? STATUS_PENDING
              : txnStatus === "rejected"
                ? STATUS_REJECTED
                : undefined;

        const [summaryResult, txnResult] = await Promise.all([
          effectiveAccountMemberId
            ? fetchMemberLedgerTransactions(
                {
                  memberId: effectiveAccountMemberId,
                  accountId: activeAccount.accountId,
                  section: tab,
                  fromDate: fromDate || undefined,
                  toDate: toDate || undefined,
                  includePending: true,
                  sort: "desc",
                  page: 1,
                  perPage: 1,
                },
                signal,
              ).catch(() => null)
            : Promise.resolve(null),
          fetchSavingsTransactions(
            {
              accountId: activeAccount.accountId,
              groupId: activeAccount.custTypeCd === 1 ? activeAccount.custIdPrimary : undefined,
              depositTypeCd,
              fromDate: fromDate || undefined,
              toDate: toDate || undefined,
              transTypeCd: txnType ? Number(txnType) : undefined,
              statusCd,
              search: appliedTxnSearch || undefined,
              page: txnPage,
              perPage: txnPageSize,
            },
            signal,
          ),
        ]);
        if (signal.aborted) return;

        setSummary(summaryResult?.summary ?? null);
        const mapped = txnResult.items.map(fromSavingsTransaction);
        const totalRows = txnResult.meta?.total ?? mapped.length;

        if (sort === "asc") {
          if (totalRows <= txnPageSize) {
            mapped.sort((left, right) => {
              const byDate = left.transDate.localeCompare(right.transDate);
              return byDate !== 0 ? byDate : left.transId - right.transId;
            });
          } else {
            setSortLimitedNotice(true);
          }
        }

        setRows(mapped);
        setTxnTotal(totalRows);
      } catch (error) {
        if (!signal.aborted && !isAbortError(error)) {
          setTxnError(readClientErrorMessage(error, loadErrorRef.current));
          setSummary(null);
          setPageSummary(null);
          setRows([]);
          setTxnTotal(0);
        }
      } finally {
        if (!signal.aborted) {
          setTxnLoading(false);
        }
      }
    }

    void loadTransactions();
    return () => controller.abort();
  }, [
    selectedAccount,
    effectiveAccountMemberId,
    tab,
    depositTypeCd,
    fromDate,
    toDate,
    txnType,
    txnStatus,
    sort,
    appliedTxnSearch,
    txnPage,
    txnPageSize,
    dateError,
  ]);

  // Load Analytics Balance Trend only when Analytics panel is expanded & member ledger summary applies
  useEffect(() => {
    if (!analyticsVisible || !analyticsExpanded || !selectedAccount || !effectiveAccountMemberId || dateError) {
      let cancelled = false;
      queueMicrotask(() => {
        if (cancelled) return;
        setTrendPoints([]);
        setTrendTruncated(false);
        setTrendError(null);
        setTrendLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }

    const activeAccount = selectedAccount;
    const memberIdForTrend = effectiveAccountMemberId;
    const controller = new AbortController();
    const { signal } = controller;

    async function loadTrend() {
      setTrendLoading(true);
      setTrendError(null);
      try {
        const res = await fetchMemberLedgerTransactions(
          {
            memberId: memberIdForTrend,
            accountId: activeAccount.accountId,
            section: tab,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
            includePending: false,
            sort: "desc",
            page: 1,
            perPage: 200,
          },
          signal,
        );
        if (signal.aborted) return;
        setTrendPoints(buildBalanceTrendPoints(res.transactions));
        setTrendTruncated(res.meta.total > 200);
      } catch (error) {
        if (!signal.aborted && !isAbortError(error)) {
          setTrendError(readClientErrorMessage(error, loadErrorRef.current));
          setTrendPoints([]);
        }
      } finally {
        if (!signal.aborted) {
          setTrendLoading(false);
        }
      }
    }

    void loadTrend();
    return () => controller.abort();
  }, [
    analyticsExpanded,
    analyticsVisible,
    selectedAccount,
    effectiveAccountMemberId,
    tab,
    fromDate,
    toDate,
    dateError,
  ]);

  // Filter action handlers
  const handleBranchChange = useCallback(
    (nextBranchId: string) => {
      if (!isHead) return;
      if (nextBranchId === branchId) return;
      setBranchId(nextBranchId);
      setSelectedGroup(null);
      setSelectedMember(null);
      setAccountId(null);
      setSummary(null);
      setRows([]);
      setTrendPoints([]);
      setAccountPage(1);
      setTxnPage(1);
      syncUrlScope(null, null);
    },
    [branchId, isHead, syncUrlScope],
  );

  const handleGroupChange = useCallback(
    (nextGroup: Group | null) => {
      if (nextGroup?.groupId === selectedGroup?.groupId && !selectedMember) return;
      setSelectedGroup(nextGroup);
      setSelectedMember(null);
      setAccountId(null);
      setSummary(null);
      setRows([]);
      setTrendPoints([]);
      setAccountPage(1);
      setTxnPage(1);
      syncUrlScope(nextGroup?.groupId ?? null, null);
    },
    [selectedGroup?.groupId, selectedMember, syncUrlScope],
  );

  const handleMemberChange = useCallback(
    (nextMember: LedgerMemberOption | null) => {
      if (nextMember?.memberId === selectedMember?.memberId) return;
      setSelectedMember(nextMember);
      setAccountId(null);
      setSummary(null);
      setRows([]);
      setTrendPoints([]);
      setAccountPage(1);
      setTxnPage(1);
      syncUrlScope(selectedGroup?.groupId ?? null, nextMember?.memberId ?? null);
    },
    [selectedGroup?.groupId, selectedMember?.memberId, syncUrlScope],
  );

  const handleSelectTab = useCallback(
    (nextTab: MemberLedgerSectionKey) => {
      if (nextTab === tab) return;
      const nextSchemes = nextTab === "savings" ? savingsSchemes : termSchemes;
      if (schemeId && !nextSchemes.some((item) => String(item.schemeId) === schemeId)) {
        setSchemeId("");
      }
      setTab(nextTab);
      setAccountId(null);
      setSummary(null);
      setRows([]);
      setTrendPoints([]);
      setAccountPage(1);
      setTxnPage(1);
    },
    [savingsSchemes, schemeId, tab, termSchemes],
  );

  const handleResetFilters = useCallback(() => {
    if (isHead) setBranchId("");
    setSelectedGroup(null);
    setSelectedMember(null);
    setSchemeId("");
    setAccountStatus("all");
    setAccountSearch("");
    setAppliedAccountSearch("");
    setAccountId(null);
    setSummary(null);
    setRows([]);
    setTrendPoints([]);
    setAccountPage(1);
    setTxnPage(1);
    syncUrlScope(null, null);
  }, [isHead, syncUrlScope]);

  const handleDatePresetChange = useCallback(
    (preset: LedgerDatePreset) => {
      if (preset === "fin_year" && !financialYearAvailable) return;
      setDatePreset(preset);
      if (preset !== "custom") {
        const range = computeLedgerDatePresetRange(preset, businessDate, activeFinYear);
        setFromDate(range.fromDate);
        setToDate(range.toDate);
        setTxnPage(1);
      }
    },
    [activeFinYear, businessDate, financialYearAvailable],
  );

  const handleDateRangeChange = useCallback((range: { fromDate: string; toDate: string }) => {
    setFromDate(range.fromDate);
    setToDate(range.toDate);
    setDatePreset(!range.fromDate && !range.toDate ? "all" : "custom");
    setTxnPage(1);
  }, []);

  const handleResetTxnFilters = useCallback(() => {
    setDatePreset("all");
    setFromDate("");
    setToDate("");
    setTxnType("");
    setTxnStatus("posted");
    setSort("desc");
    setTxnSearch("");
    setAppliedTxnSearch("");
    setTxnPage(1);
  }, []);

  return {
    // Scope & metadata
    isHead,
    branchId,
    branchName,
    branches,
    businessDate,
    activeSchemes,
    tab,
    savingsCount,
    termCount,

    // Top hierarchical filters
    selectedGroup,
    selectedMember,
    schemeId,
    accountStatus,
    accountSearch,
    effectiveBranchId,

    // Explorer state
    accounts,
    accountsTotal,
    accountsHasMore,
    accountsLoading,
    accountsError,
    groupSection: selectedGroup && !selectedMember ? groupSections?.[tab] ?? null : null,
    canRetryGroupAccounts: Boolean(selectedGroup && !selectedMember && accountsError),
    retryGroupAccounts: () => setGroupReload((value) => value + 1),
    groupMemberLimitReached,
    accountId,
    selectedAccount,
    effectiveAccountMemberId,
    memberProfile,
    mobileExplorerOpen,
    setMobileExplorerOpen,

    // Transaction filter & table state
    datePreset,
    financialYearAvailable,
    usesMemberLedgerTransactions,
    fromDate,
    toDate,
    dateError,
    txnType,
    txnStatus,
    sort,
    txnSearch,
    appliedTxnSearch,
    txnPage,
    txnPageSize,
    summary,
    pageSummary,
    rows,
    txnTotal,
    txnLoading,
    txnError,
    sortLimitedNotice,

    // Analytics
    analyticsExpanded,
    setAnalyticsExpanded,
    trendPoints,
    trendTruncated,
    trendLoading,
    trendError,

    // Actions
    setSchemeId: (value: string) => {
      setSchemeId(value);
      setAccountPage(1);
    },
    setAccountStatus: (value: LedgerAccountStatusFilter) => {
      setAccountStatus(value);
      setAccountPage(1);
    },
    setAccountSearch,
    loadMoreAccounts: () => setAccountPage((prev) => prev + 1),
    selectAccount: (id: number) => {
      setAccountId(id);
      setTxnPage(1);
      setMobileExplorerOpen(false);
    },
    handleBranchChange,
    handleGroupChange,
    handleMemberChange,
    handleSelectTab,
    handleResetFilters,
    handleDatePresetChange,
    handleDateRangeChange,
    setTxnType: (value: LedgerTxnTypeFilter) => {
      setTxnType(value);
      setTxnPage(1);
    },
    setTxnStatus: (value: LedgerTxnStatusFilter) => {
      setTxnStatus(value);
      setTxnPage(1);
    },
    setSort: (value: "desc" | "asc") => {
      setSort(value);
      setTxnPage(1);
    },
    setTxnSearch,
    setTxnPage,
    setTxnPageSize: (size: number) => {
      setTxnPageSize(size);
      setTxnPage(1);
    },
    handleResetTxnFilters,
  };
}
