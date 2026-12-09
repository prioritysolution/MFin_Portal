"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Eye, Printer, Search, Send, UserRound, Users, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { CollapsibleCard } from "@/components/shared/CollapsibleCard";
import { SectionTabs } from "@/components/shared/SectionTabs";
import { PageToast, useToastNotice, useToastText } from "@/components/ui/PageToast";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { DateField, FormField, SelectField, TextField } from "@/components/ui/Form";
import { DateRangePicker } from "@/components/ui/DateRangePicker";
import { fetchApplOptions, fetchApplOptionsBatch } from "@/features/master/appl-options";
import { fetchStaffList } from "@/features/master/staff/services/staff-client";
import { OPT_DEPOSIT_TYPE, SAVINGS_DEPOSIT_TYPE, TERM_DEPOSIT_TYPE } from "@/features/deposits/savings/deposit-account.constants";
import { useBusinessDay } from "@/features/auth/hooks/useBusinessDay";
import { parseYmd } from "@/features/deposits/savings/deposit-account.rules";
import { fetchDepositAccounts } from "@/features/deposits/savings/services/deposit-account-client";
import type { DepositAccount } from "@/features/deposits/savings/types/deposit-account.types";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import {
  buildDepositModeOptions,
  OPT_PAYMENT_MODE,
  OPT_TRANS_TYPE,
  STATUS_PENDING,
  STATUS_POSTED,
  STATUS_REJECTED,
  TRANS_DEPOSIT,
  TRANS_MODES,
  TRANS_WITHDRAWAL,
  UTR_PATTERN,
  type DepositTransMode,
  type TransMode,
} from "../savings-transaction.constants";
import { useSavingsTransactionLabels } from "./useSavingsTransactionLabels";
import { useSavingsTransactionPrint } from "./useSavingsTransactionPrint";
import { formatDateDMY } from "@/lib/date-format";
import { SavingsGroupCollectionPanel } from "./SavingsGroupCollectionPanel";
import { SavingsCollectionGroupSelect } from "./SavingsCollectionGroupSelect";
import { SavingsGroupBatchModal } from "./SavingsGroupBatchHistory";
import type {
  GroupCollectionBatchSummary,
  GroupCollectionMember,
  GroupCollectionType,
} from "../types/savings-group-collection.types";
import {
  addSavingsTransaction,
  fetchGroupCollectionBatches,
  fetchSavingsAccountBalance,
  fetchSavingsCustomers,
  fetchSavingsTransactions,
  isSavingsTransactionClientError,
  postMissingVouchers,
} from "../services/savings-transaction-client";
import type {
  SavingsAccountBalance,
  SavingsCustomerAccount,
  SavingsTransaction,
  SavingsTransactionReportContext,
} from "../types/savings-transaction.types";

const AccountPickerModal = dynamic(() => import("./AccountPickerModal").then((mod) => mod.AccountPickerModal));
const SavingsTransactionPrintReport = dynamic(() => import("./SavingsTransactionPrintReport").then((mod) => mod.SavingsTransactionPrintReport));

type Filters = {
  search: string;
  transMode: string;
  statusCd: string;
  depositTypeCd: string;
  fromDate: string;
  toDate: string;
};

const emptyFilters: Filters = {
  search: "",
  transMode: "",
  statusCd: "",
  depositTypeCd: "",
  fromDate: "",
  toDate: "",
};

const SEARCH_DEBOUNCE_MS = 350;

function filtersEqual(left: Filters, right: Filters): boolean {
  return (Object.keys(left) as (keyof Filters)[]).every(
    (key) => left[key].trim() === right[key].trim(),
  );
}

function statusTone(statusCd: number): BadgeTone {
  if (statusCd === STATUS_POSTED) return "success";
  if (statusCd === STATUS_PENDING) return "warning";
  if (statusCd === STATUS_REJECTED) return "danger";
  return "neutral";
}

function moneyAmount(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return value > 0 ? value : null;
}

function cents(value: number): number {
  return Math.round(value * 100);
}

type AccountLookupState = "idle" | "loading" | "notFound" | "ambiguous" | "error";

function formatAccountLabel(account: SavingsCustomerAccount): string {
  return [account.fullAccountNo || account.applNo, account.holderName]
    .filter(Boolean)
    .join(" · ");
}

function matchesAccountDirectly(account: SavingsCustomerAccount, keyword: string): boolean {
  const normalized = keyword.trim().toLowerCase();
  if (!normalized) return false;
  return (
    account.fullAccountNo.trim().toLowerCase() === normalized ||
    account.applNo.trim().toLowerCase() === normalized
  );
}

async function findExactAccountMatches(
  keyword: string,
  signal: AbortSignal,
): Promise<SavingsCustomerAccount[]> {
  const exact = new Map<number, SavingsCustomerAccount>();
  let current = 1;
  while (true) {
    const result = await fetchSavingsCustomers(
      { keyword, page: current, perPage: 20 },
      signal,
    );
    if (signal.aborted) return [];
    for (const customer of result.items) {
      for (const account of customer.accounts) {
        if (matchesAccountDirectly(account, keyword)) {
          exact.set(account.accountId, account);
        }
      }
    }
    const lastPage = result.meta?.lastPage ?? 1;
    if (exact.size > 1 || current >= Math.min(lastPage, 5) || result.items.length === 0) {
      break;
    }
    current += 1;
  }
  return Array.from(exact.values());
}

type SavingsTransactionViewProps = {
  transactionType: GroupCollectionType;
  /** Preselects this account in the form and scopes the list to it. */
  initialAccountId?: number | null;
  reportContext: SavingsTransactionReportContext;
};

export function SavingsTransactionView({
  transactionType,
  initialAccountId = null,
  reportContext,
}: SavingsTransactionViewProps) {
  const t = useTranslations("deposits.savingsTransaction");
  const format = useFormatter();
  const labels = useSavingsTransactionLabels();
  const { money } = labels;
  const { businessDate: today } = useBusinessDay();
  const tab = useSearchParams().get("tab") === "group" ? "group" : "individual";
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);
  const [entryGroup, setEntryGroup] = useState<Group | null>(null);
  const [groupMembers, setGroupMembers] = useState<GroupCollectionMember[]>([]);
  const [groupEntryLocked, setGroupEntryLocked] = useState(false);
  const [groupEntryExpanded, setGroupEntryExpanded] = useState(false);
  const groupView = tab === "group";
  const [historyRevision, setHistoryRevision] = useState(0);
  const withdrawal = transactionType === TRANS_WITHDRAWAL;
  const [scopeAccount, setScopeAccount] = useState<DepositAccount | null>(null);
  const [scopeAccountId, setScopeAccountId] = useState<number | null>(initialAccountId);

  const [filters, setFilters] = useState<Filters>(() => groupView ? { ...emptyFilters, fromDate: today, toDate: today } : emptyFilters);
  const [applied, setApplied] = useState<Filters>(() => groupView ? { ...emptyFilters, fromDate: today, toDate: today } : emptyFilters);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [rows, setRows] = useState<SavingsTransaction[]>([]);
  const [batchRows, setBatchRows] = useState<GroupCollectionBatchSummary[]>([]);
  const [viewingBatch, setViewingBatch] = useState<GroupCollectionBatchSummary | null>(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useToastNotice();
  const showPrintError = useCallback(
    (text: string) => setNotice({ tone: "error", text }),
    [],
  );
  const print = useSavingsTransactionPrint(showPrintError);

  const [typeOptions, setTypeOptions] = useState<{ value: string; label: string }[]>([]);
  const [depositTypeOptions, setDepositTypeOptions] = useState<
    { value: string; label: string }[]
  >([]);
  const [depositModeOptions, setDepositModeOptions] = useState<
    { value: DepositTransMode; label: string }[]
  >(() => [
    { value: "CA", label: t("modes.CA") },
    { value: "OL", label: t("modes.OL") },
  ]);

  const [accounts, setAccounts] = useState<SavingsCustomerAccount[]>([]);
  const [balance, setBalance] = useState<SavingsAccountBalance | null>(null);
  const [balanceRetry, setBalanceRetry] = useState(0);
  const [balanceError, setBalanceError] = useState(false);
  const [accountQuery, setAccountQuery] = useState("");
  const [accountLookup, setAccountLookup] = useState<AccountLookupState>("idle");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerOpened, setPickerOpened] = useState(false);
  const [pickerKeyword, setPickerKeyword] = useState("");
  const directLookupAbortRef = useRef<AbortController | null>(null);
  useEffect(() => { if (pickerOpen) setPickerOpened(true); }, [pickerOpen]);
  useEffect(() => () => directLookupAbortRef.current?.abort(), []);
  const [postingVouchers, setPostingVouchers] = useState(false);
  const [accountId, setAccountId] = useState("");
  const transTypeCd = String(transactionType);
  const [amount, setAmount] = useState("");
  const [mode, setMode] = useState<TransMode>("CA");
  const [utrNo, setUtrNo] = useState("");
  const [utrError, setUtrError] = useState("");
  const [transDate, setTransDate] = useState(today);
  const [effectDate, setEffectDate] = useState(today);
  const prevBusinessDateRef = useRef(today);

  useEffect(() => {
    const prev = prevBusinessDateRef.current;
    if (prev === today) return;
    prevBusinessDateRef.current = today;
    setTransDate((current) => (current === prev ? today : current));
    setEffectDate((current) => (current === prev ? today : current));
    if (groupView) {
      setFilters((current) =>
        current.fromDate === prev && current.toDate === prev
          ? { ...current, fromDate: today, toDate: today }
          : current,
      );
      setApplied((current) =>
        current.fromDate === prev && current.toDate === prev
          ? { ...current, fromDate: today, toDate: today }
          : current,
      );
    }
  }, [today, groupView]);
  const [foId, setFoId] = useState("");
  const officerEdited = useRef(false);
  const [officers, setOfficers] = useState<{ value: string; label: string }[]>([]);
  const [narration, setNarration] = useState("");
  const [remarks, setRemarks] = useState("");
  const [formError, setFormError] = useToastText();
  const [saving, setSaving] = useState(false);

  const selected = accounts.find((account) => String(account.accountId) === accountId) ?? null;
  const currentBalance = balance?.currentBalance ?? selected?.currentBalance ?? null;
  const startDate = balance?.startDate ?? null;
  const parsedStartDate = startDate ? parseYmd(startDate) : null;
  const withdrawalBlocked = !balance || !balance.canWithdraw;
  const depositBlocked = !balance || !balance.canDeposit;
  const transactionBlocked = withdrawal ? withdrawalBlocked : depositBlocked;

  const listQuery = useMemo(
    () => ({
      accountId: groupView ? undefined : scopeAccountId ?? undefined,
      collectionGroupId: groupView ? selectedGroup?.groupId : undefined,
      search: applied.search.trim() || undefined,
      transTypeCd: transactionType,
      transMode: applied.transMode || undefined,
      statusCd: applied.statusCd ? Number(applied.statusCd) : undefined,
      depositTypeCd: groupView ? SAVINGS_DEPOSIT_TYPE : applied.depositTypeCd ? Number(applied.depositTypeCd) : undefined,
      fromDate: applied.fromDate || undefined,
      toDate: applied.toDate || undefined,
    }),
    [applied, groupView, scopeAccountId, selectedGroup?.groupId, transactionType],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    if (groupView) {
      void fetchGroupCollectionBatches({
        groupId: selectedGroup?.groupId,
        transactionType,
        keyword: applied.search.trim() || undefined,
        fromDate: applied.fromDate || undefined,
        toDate: applied.toDate || undefined,
        page,
        perPage: pageSize,
      })
        .then((result) => {
          if (cancelled) return;
          setBatchRows(result.items);
          setTotal(result.meta.total);
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          setBatchRows([]);
          setTotal(0);
          setLoadError(
            isSavingsTransactionClientError(error) || error instanceof Error
              ? error.message
              : t("bulk.batchListFailed"),
          );
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } else {
      void fetchSavingsTransactions({ ...listQuery, page, perPage: pageSize })
        .then((result) => {
          if (cancelled) return;
          setRows(result.items);
          setTotal(result.meta?.total ?? result.items.length);
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          setRows([]);
          setTotal(0);
          setLoadError(
            isSavingsTransactionClientError(error) || error instanceof Error
              ? error.message
              : t("table.empty"),
          );
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [
    groupView,
    selectedGroup?.groupId,
    transactionType,
    applied.search,
    applied.fromDate,
    applied.toDate,
    listQuery,
    page,
    pageSize,
    historyRevision,
    t,
  ]);

  function refreshHistory() {
    setPage(1);
    setHistoryRevision((value) => value + 1);
  }

  function startPrint() {
    if (print.busy) return;
    setNotice(null);
    void print.start(listQuery);
  }

  useEffect(() => {
    if (filtersEqual(filters, applied)) return;
    const timer = window.setTimeout(() => {
      setApplied(filters);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [applied, filters]);

  useEffect(() => {
    if (initialAccountId == null) return;
    let cancelled = false;
    const controller = new AbortController();
    fetchDepositAccounts({ accountId: initialAccountId, allTypes: true, perPage: 1 })
      .then((result) => {
        const account = result.items[0];
        if (cancelled || !account) return;
        const mapped: SavingsCustomerAccount = {
          accountId: account.accountId,
          groupId: null,
          groupName: "",
          groupCode: "",
          fullAccountNo: account.fullAccountNo ?? "",
          applNo: account.applNo,
          holderName: account.holderName || account.primaryName,
          depositTypeCd: account.depositTypeCd,
          depositTypeDesc: account.depositTypeDesc,
          schemeCode: account.schemeCode,
          schemeName: account.schemeName,
          productDesc: account.prodTypeDesc,
          branchId: account.branchId,
          branchName: account.branchName,
          statusCd: account.statusCd,
          statusDesc: account.statusDesc,
          currentBalance: account.currentBalance,
          availableBalance: account.availableBalance,
        };
        setScopeAccount(account);
        if (account.depositTypeCd === SAVINGS_DEPOSIT_TYPE && !account.isClosed) {
          setAccounts([mapped]);
          setAccountId(String(account.accountId));
          setAccountQuery(formatAccountLabel(mapped));
          setAccountLookup("idle");
          const reference = account.fullAccountNo || account.applNo;
          if (reference) {
            void findExactAccountMatches(reference, controller.signal)
              .then((matches) => {
                const match = matches.find((item) => item.accountId === account.accountId);
                if (!cancelled && match) {
                  setAccounts((current) => current.map((item) =>
                    item.accountId === match.accountId ? { ...item, groupId: match.groupId, groupName: match.groupName, groupCode: match.groupCode } : item,
                  ));
                }
              })
              .catch(() => {});
          }
        }
      })
      .catch(() => {
        if (!cancelled) setScopeAccount(null);
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [initialAccountId]);

  useEffect(() => {
    let cancelled = false;
    async function loadOptions() {
      let paymentModesLoaded = true;
      const [types, depositTypes, paymentModes] = await fetchApplOptionsBatch([
        OPT_TRANS_TYPE,
        OPT_DEPOSIT_TYPE,
        OPT_PAYMENT_MODE,
      ])
        .then((groups) => [
          groups[OPT_TRANS_TYPE] ?? [],
          groups[OPT_DEPOSIT_TYPE] ?? [],
          groups[OPT_PAYMENT_MODE] ?? [],
        ])
        .catch(() =>
          Promise.all([
            fetchApplOptions(OPT_TRANS_TYPE).catch(() => []),
            fetchApplOptions(OPT_DEPOSIT_TYPE).catch(() => []),
            fetchApplOptions(OPT_PAYMENT_MODE).catch(() => {
              paymentModesLoaded = false;
              return [];
            }),
          ]),
        );
      if (cancelled) return;
      if (paymentModesLoaded) {
        setDepositModeOptions(
          buildDepositModeOptions(paymentModes, (code) => t(`modes.${code}`)),
        );
      }
      const mappedTypes = types
        .filter(
          (option) =>
            option.optCode === TRANS_DEPOSIT || option.optCode === TRANS_WITHDRAWAL,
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
      cancelled = true;
    };
  }, [t]);

  useEffect(() => {
    if (!selected?.branchId) {
      setOfficers([]);
      return;
    }
    let cancelled = false;
    officerEdited.current = false;
    setFoId("");
    Promise.all([
      fetchStaffList({ branchId: selected.branchId, perPage: 200, status: 1 }),
      fetchDepositAccounts({ accountId: selected.accountId, allTypes: true, perPage: 1 }).catch(() => null),
    ])
      .then(([result, accountsResult]) => {
        if (cancelled) return;
        setOfficers(
          result.items.map((staff) => ({
            value: String(staff.staffId),
            label: staff.employeeCode
              ? `${staff.employeeCode} · ${staff.fullName}`
              : staff.fullName,
          })),
        );
        const account = accountsResult?.items.find((item) => item.accountId === selected.accountId);
        if (!officerEdited.current && account?.foId != null &&
            result.items.some((staff) => staff.staffId === account.foId)) {
          setFoId(String(account.foId));
        }
      })
      .catch(() => {
        if (!cancelled) setOfficers([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selected?.accountId, selected?.branchId]);

  useEffect(() => {
    if (!accountId) {
      setBalance(null);
      setBalanceError(false);
      return;
    }
    let cancelled = false;
    setBalance(null);
    setBalanceError(false);
    fetchSavingsAccountBalance(Number(accountId))
      .then((next) => {
        if (!cancelled) setBalance(next);
      })
      .catch((error) => {
        if (cancelled) return;
        setBalance(null);
        setBalanceError(true);
        setFormError(
          isSavingsTransactionClientError(error) ? error.message : t("form.accountRequired"),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [accountId, balanceRetry, t]);

  const pickAccount = useCallback((account: SavingsCustomerAccount) => {
    directLookupAbortRef.current?.abort();
    setAccounts([account]);
    setAccountId(String(account.accountId));
    setAccountQuery(formatAccountLabel(account));
    setAccountLookup("idle");
    setFoId("");
    setBalance(null);
    setFormError(null);
    setPickerOpen(false);
  }, [setFormError]);

  function clearAccount() {
    directLookupAbortRef.current?.abort();
    setAccountQuery("");
    setAccountId("");
    setAccounts([]);
    setBalance(null);
    setAccountLookup("idle");
    setFormError(null);
  }

  function handleAccountInputChange(next: string) {
    directLookupAbortRef.current?.abort();
    setAccountQuery(next);
    setAccountLookup("idle");
    setFormError(null);
    if (accountId) {
      setAccountId("");
      setAccounts([]);
      setBalance(null);
    }
  }

  function openPicker(keyword = "") {
    directLookupAbortRef.current?.abort();
    setAccountLookup("idle");
    setPickerKeyword(keyword.trim());
    setPickerOpen(true);
  }

  useEffect(() => {
    const trimmed = accountQuery.trim();
    if (accountId || pickerOpen || !trimmed) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setAccountLookup("loading");
      try {
        const matches = await findExactAccountMatches(trimmed, controller.signal);
        if (controller.signal.aborted) return;
        if (matches.length === 1) {
          pickAccount(matches[0]!);
        } else {
          setAccountLookup(matches.length > 1 ? "ambiguous" : "notFound");
        }
      } catch {
        if (!controller.signal.aborted) setAccountLookup("error");
      }
    }, 400);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [accountId, accountQuery, pickerOpen, pickAccount]);

  async function submitDirectAccountLookup() {
    if (selected) return;
    const trimmed = accountQuery.trim();
    if (!trimmed) {
      openPicker("");
      return;
    }
    directLookupAbortRef.current?.abort();
    const controller = new AbortController();
    directLookupAbortRef.current = controller;
    setAccountLookup("loading");
    try {
      const matches = await findExactAccountMatches(trimmed, controller.signal);
      if (controller.signal.aborted) return;
      if (matches.length === 1) {
        pickAccount(matches[0]!);
      } else {
        openPicker(trimmed);
      }
    } catch {
      if (!controller.signal.aborted) setAccountLookup("error");
    }
  }

  async function postVouchers() {
    if (!selected || postingVouchers) return;
    setPostingVouchers(true);
    setNotice(null);
    try {
      const result = await postMissingVouchers(selected.accountId);
      setNotice({ tone: result.warnings.length ? "warning" : "success", text: [result.message, ...result.warnings].join(" · ") });
      const next = await fetchSavingsAccountBalance(selected.accountId);
      setBalance(next);
    } catch (error) {
      setNotice({
        tone: "error",
        text: isSavingsTransactionClientError(error) ? error.message : t("form.accountRequired"),
      });
    } finally {
      setPostingVouchers(false);
    }
  }

  function validateForm(): string | null {
    if (!selected) return t("form.accountRequired");
    if (selected.depositTypeCd !== SAVINGS_DEPOSIT_TYPE) return t("form.savingsOnly");
    if (!balance || balance.accountId !== selected.accountId) return t("form.balanceRequired");
    if (transTypeCd === String(TRANS_WITHDRAWAL) && withdrawalBlocked) {
      return t("form.withdrawalBlocked");
    }
    if (transTypeCd === String(TRANS_DEPOSIT) && depositBlocked) {
      return t("form.depositBlocked");
    }
    if (moneyAmount(amount) == null) return t("form.amountInvalid");
    if (transDate && transDate > today) return t("form.futureDate");
    if (effectDate && effectDate > today) return t("form.futureDate");
    if (transTypeCd === String(TRANS_DEPOSIT) && mode === "OL") {
      if (!UTR_PATTERN.test(utrNo.trim().toUpperCase())) {
        const message = t("form.utrRequired");
        setUtrError(message);
        return message;
      }
    }
    setUtrError("");
    const effectiveTrans = transDate || today;
    if (startDate && effectiveTrans < startDate) return t("form.effectRange");
    if (effectDate && effectDate > effectiveTrans) return t("form.effectRange");
    if (startDate && effectDate && effectDate < startDate) {
      return t("form.effectRange");
    }
    const limit =
      transTypeCd === String(TRANS_WITHDRAWAL)
        ? (balance?.withdrawableAmount ?? currentBalance)
        : balance?.depositRemaining;
    if (
      limit != null &&
      cents(moneyAmount(amount) ?? 0) > cents(limit) &&
      (transTypeCd === String(TRANS_WITHDRAWAL) || balance?.depositRemaining != null)
    ) {
      return t("form.exceedsBalance", {
        balance: format.number(limit, { style: "currency", currency: "INR" }),
      });
    }
    if (transTypeCd === String(TRANS_WITHDRAWAL) && balance.maxPartialWithdrawal != null && balance.availableBalance != null) {
      const entered = cents(moneyAmount(amount) ?? 0);
      if (entered > cents(balance.maxPartialWithdrawal) && entered !== cents(balance.availableBalance)) {
        return t("form.minimumBalanceRule", { amount: money(balance.maxPartialWithdrawal) });
      }
    }
    return null;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const error = validateForm();
    setFormError(error);
    if (error || !selected) return;
    const parsed = moneyAmount(amount);
    if (parsed == null) return;
    setSaving(true);
    setNotice(null);
    try {
      const result = await addSavingsTransaction({
        accountId: selected.accountId,
        transTypeCd: transactionType,
        transAmount: parsed,
        transMode: mode,
        utrNo:
          transTypeCd === String(TRANS_DEPOSIT) && mode === "OL"
            ? utrNo.trim().toUpperCase() || null
            : null,
        transDate: transDate || null,
        effectDate: effectDate || null,
        foId: foId ? Number(foId) : null,
        ledgerNarration: narration.trim() || null,
        remarks: remarks.trim() || null,
      });
      const pending = result.item.statusCd === STATUS_PENDING;
      setNotice({
        tone: result.item.voucherNote ? "warning" : "success",
        text: [result.message || (pending ? t("form.sentForApproval") : ""), result.item.voucherNo, result.item.voucherNote].filter(Boolean).join(" · "),
      });
      setAmount("");
      setUtrNo("");
      setUtrError("");
      setNarration("");
      setRemarks("");
      setTransDate(today);
      setEffectDate(today);
      setBalance(null);
      setBalanceRetry((value) => value + 1);
      refreshHistory();
    } catch (caught) {
      setNotice({
        tone: "error",
        text: isSavingsTransactionClientError(caught)
          ? caught.message
          : t("form.amountInvalid"),
      });
    } finally {
      setSaving(false);
    }
  }

  const columns = useMemo<DataTableColumn<SavingsTransaction>[]>(
    () => [
      {
        id: "transNo",
        header: t("table.transNo"),
        cell: (row) => row.transNo || String(row.transId),
      },
      {
        id: "member",
        header: t("table.member"),
        cell: (row) => (
          <span className="block min-w-0">
            <span className="block truncate font-medium text-slate-900">
              {row.memberName || "—"}
            </span>
            {row.memberRefCode ? (
              <span className="block truncate text-xs text-muted">{row.memberRefCode}</span>
            ) : null}
          </span>
        ),
      },
      {
        id: "account",
        header: t("table.account"),
        cell: (row) => (
          <span className="block truncate font-medium tabular-nums text-slate-900">
            {labels.account(row)}
          </span>
        ),
      },
      {
        id: "type",
        header: t("table.type"),
        cell: labels.type,
      },
      {
        id: "mode",
        header: t("table.mode"),
        cell: (row) => (
          <div className="min-w-0">
            <div>{labels.mode(row)}</div>
            {row.utrNo ? (
              <div className="truncate font-mono text-[11px] text-slate-500">
                {row.utrNo}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: "amount",
        header: t("table.amount"),
        align: "end",
        cell: (row) => money(row.transAmount),
      },
      {
        id: "balance",
        header: t("table.balance"),
        align: "end",
        cell: labels.balance,
      },
      {
        id: "status",
        header: t("table.status"),
        cell: (row) => (
          <Badge tone={statusTone(row.statusCd)} caps={false}>
            {labels.status(row)}
          </Badge>
        ),
      },
      {
        id: "voucher",
        header: t("table.voucher"),
        cell: (row) => row.voucherNo || "—",
      },
      {
        id: "date",
        header: t("table.date"),
        cell: labels.date,
      },
    ],
    [labels, money, t],
  );

  const modeOptions = TRANS_MODES.map((code) => ({
    value: code,
    label: t(`modes.${code}`),
  }));
  const activeEntryModeOptions =
    transTypeCd === String(TRANS_DEPOSIT) ? depositModeOptions : modeOptions;
  useEffect(() => {
    if (transTypeCd !== String(TRANS_DEPOSIT)) return;
    if (!depositModeOptions.some((option) => option.value === mode)) {
      const next = depositModeOptions[0]?.value;
      if (next) setMode(next);
    }
  }, [depositModeOptions, mode, transTypeCd]);
  const statusOptions = (["1", "2", "3"] as const).map((code) => ({
    value: code,
    label: t(`statuses.${code}`),
  }));
  const groupBatchColumns = useMemo<DataTableColumn<GroupCollectionBatchSummary>[]>(
    () => [
      {
        id: "batch",
        header: t("bulk.batch"),
        cell: (row) => (
          <div className="min-w-28">
            <div className="font-semibold text-slate-900">
              {t("bulk.batchTitle", { id: row.batchId })}
            </div>
            {row.utrNo ? (
              <div className="truncate font-mono text-[11px] text-slate-500">
                {row.utrNo}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        id: "group",
        header: t("bulk.group"),
        cell: (row) => (
          <div className="min-w-40">
            <div className="font-medium text-slate-900">
              {row.groupName || `#${row.groupId}`}
            </div>
            {row.groupCode ? (
              <div className="text-xs text-slate-500">{row.groupCode}</div>
            ) : null}
          </div>
        ),
      },
      {
        id: "members",
        header: t("bulk.batchMembers"),
        cell: (row) => (
          <span className="text-sm text-slate-700">
            {t("bulk.memberCountSummary", {
              count: row.memberCount,
              posted: row.postedCount,
              pending: row.pendingCount,
              rejected: row.rejectedCount,
            })}
          </span>
        ),
      },
      {
        id: "amount",
        header: t("table.amount"),
        align: "end",
        cell: (row) => (
          <span className="font-semibold tabular-nums text-slate-900">
            {money(row.totalAmount)}
          </span>
        ),
      },
      {
        id: "date",
        header: t("table.date"),
        cell: (row) =>
          row.transactionDate ? formatDateDMY(row.transactionDate) : "—",
      },
      {
        id: "status",
        header: t("table.status"),
        cell: (row) => {
          const tone: BadgeTone =
            row.pendingCount > 0
              ? "warning"
              : row.postedCount > 0 && row.rejectedCount === 0
                ? "success"
                : row.rejectedCount > 0 && row.postedCount === 0
                  ? "danger"
                  : "neutral";
          const label =
            row.pendingCount > 0
              ? t("statuses.2")
              : row.postedCount > 0 && row.rejectedCount === 0
                ? t("statuses.1")
                : row.rejectedCount > 0 && row.postedCount === 0
                  ? t("statuses.3")
                  : t("bulk.mixedStatus");
          return (
            <Badge tone={tone} caps={false}>
              {label}
            </Badge>
          );
        },
      },
      {
        id: "actions",
        header: t("table.actions"),
        align: "end",
        cell: (row) => (
          <Button
            type="button"
            size="sm"
            variant="secondary"
            icon={Eye}
            onClick={() => setViewingBatch(row)}
          >
            {t("bulk.viewDetails")}
          </Button>
        ),
      },
    ],
    [money, t],
  );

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
          const url = new URL(window.location.href);
          if (value === "group") {
            url.searchParams.set("tab", "group");
          } else {
            url.searchParams.delete("tab");
          }
          window.history.replaceState(null, "", url);
          const defaults = value === "group" ? { ...emptyFilters, fromDate: today, toDate: today } : emptyFilters;
          setFilters(defaults);
          setApplied(defaults);
          setRows([]);
          setBatchRows([]);
          setViewingBatch(null);
          setTotal(0);
          setPage(1);
        }}
      />
      <PageToast message={notice?.text ?? null} tone={notice?.tone} />
      <PageToast message={formError} tone="error" />
      {tab === "individual" && scopeAccountId != null && scopeAccount?.depositTypeCd === TERM_DEPOSIT_TYPE ? (
        <Alert tone="info">{t("form.termHistoryOnly")}</Alert>
      ) : null}

      <div role="tabpanel" aria-label={t("tabs.individual")} hidden={tab !== "individual"}>
      <CollapsibleCard title={t("form.title")}>
      <form autoComplete="off"
        onSubmit={(event) => void submit(event)}
      >
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          <div className="sm:col-span-2">
            <div className="grid w-full max-w-2xl grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <TextField
                label={t("form.accountSearch")}
                value={accountQuery}
                required
                maxLength={150}
                placeholder={t("form.accountPlaceholder")}
                onChange={handleAccountInputChange}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  void submitDirectAccountLookup();
                }}
                trailing={
                  accountQuery ? (
                    <button
                      type="button"
                      onClick={clearAccount}
                      aria-label={t("form.accountClear")}
                      className="rounded-md p-1 text-muted hover:bg-surface-muted hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  ) : undefined
                }
              />
              <Button
                type="button"
                variant="secondary"
                icon={Search}
                className="w-full sm:w-auto"
                onClick={() => openPicker(selected ? "" : accountQuery)}
              >
                {t("form.search")}
              </Button>
            </div>
            {accountLookup !== "idle" ? (
              <p
                role={accountLookup === "error" ? "alert" : "status"}
                className="mt-1 text-xs text-muted"
              >
                {accountLookup === "loading"
                  ? t("form.accountLookupLoading")
                  : accountLookup === "ambiguous"
                    ? t("form.accountLookupAmbiguous")
                    : accountLookup === "error"
                      ? t("form.accountLookupError")
                      : t("form.accountLookupNotFound")}
              </p>
            ) : null}
          </div>
          {selected ? (
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-background p-3 text-sm sm:col-span-2 sm:grid-cols-4">
              <p>
                <span className="block text-muted">{t("form.applNo")}</span>
                {selected.applNo || "—"}
              </p>
              <p>
                <span className="block text-muted">{t("form.accountNo")}</span>
                {selected.fullAccountNo || "—"}
              </p>
              <p>
                <span className="block text-muted">{t("form.holder")}</span>
                {selected.holderName || "—"}
              </p>
              <p>
                <span className="block text-muted">{t("picker.columns.group")}</span>
                {selected.groupName || "—"}
              </p>
              <p>
                <span className="block text-muted">{t("form.groupId")}</span>
                {selected.groupId ?? "—"}
              </p>
              <p>
                <span className="block text-muted">{t("form.groupCode")}</span>
                {selected.groupCode || "—"}
              </p>
              <p>
                <span className="block text-muted">{t("form.scheme")}</span>
                {[selected.schemeCode, selected.schemeName].filter(Boolean).join(" · ") || "—"}
              </p>
              <p>
                <span className="block text-muted">{t("form.depositType")}</span>
                {selected.depositTypeDesc || "—"}
              </p>
              <p>
                <span className="block text-muted">{t("form.accountStatus")}</span>
                {balance?.statusDesc || selected.statusDesc || "—"}
              </p>
              <p>
                <span className="block text-muted">{t("form.balance")}</span>
                {money(currentBalance)}
              </p>
              <p>
                <span className="block text-muted">{t("form.available")}</span>
                {money(balance?.availableBalance ?? selected.availableBalance)}
              </p>
              <p>
                <span className="block text-muted">{t("form.pending")}</span>
                {balance?.pendingCount ?? "—"}
              </p>
              <p><span className="block text-muted">{t("form.pendingWithdrawals")}</span>{money(balance?.pendingWithdrawals ?? null)}</p>
              <p><span className="block text-muted">{t("form.minimumBalance")}</span>{money(balance?.minBalance ?? null)}</p>
              {balance?.depositRemaining != null ? (
                <p>
                  <span className="block text-muted">{t("form.depositRemaining")}</span>
                  {money(balance.depositRemaining)}
                </p>
              ) : null}
              <p>
                <span className="block text-muted">{t("form.branch")}</span>
                {selected.branchName || "—"}
              </p>
              <p>
                <span className="block text-muted">{t("form.startDate")}</span>
                {parsedStartDate ? format.dateTime(parsedStartDate, { day: "2-digit", month: "2-digit", year: "numeric" }) : "—"}
              </p>
              {balance && balance.vouchersMissing > 0 ? (
                <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 sm:col-span-4">
                  <p className="text-sm text-muted">
                    {t("form.vouchersMissing", { count: balance.vouchersMissing })}
                  </p>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={postingVouchers}
                    onClick={() => void postVouchers()}
                  >
                    {postingVouchers ? t("form.postingVouchers") : t("form.postVouchers")}
                  </Button>
                </div>
              ) : null}
            </div>
          ) : null}
          {selected && balanceError ? <div className="sm:col-span-2"><Alert tone="error">{t("form.balanceRequired")}</Alert><Button type="button" size="sm" variant="secondary" onClick={() => setBalanceRetry((value) => value + 1)}>{t("form.retryBalance")}</Button></div> : null}
          <TextField
            label={t("form.type")}
            value={typeOptions.find((option) => option.value === transTypeCd)?.label ?? t(`types.${transactionType}`)}
            readOnly
          />
          <TextField
            key={transTypeCd}
            label={t("form.amount")}
            value={amount}
            required
            restrict="decimal"
            error={
              transTypeCd === String(TRANS_WITHDRAWAL) &&
              currentBalance != null &&
              moneyAmount(amount) != null &&
              cents(moneyAmount(amount) ?? 0) >
                cents(balance?.withdrawableAmount ?? currentBalance)
                ? t("form.exceedsBalance", {
                    balance: money(balance?.withdrawableAmount ?? currentBalance),
                  })
                : undefined
            }
            validate={(value) => {
              if (transTypeCd !== String(TRANS_WITHDRAWAL)) return undefined;
              const limit = balance?.withdrawableAmount ?? currentBalance;
              if (limit == null) return undefined;
              const entered = moneyAmount(value);
              if (entered == null) return undefined;
              if (cents(entered) <= cents(limit)) return undefined;
              return t("form.exceedsBalance", { balance: money(limit) });
            }}
            onChange={setAmount}
          />
          {transTypeCd === String(TRANS_WITHDRAWAL) && balance?.availableBalance != null && balance.withdrawableAmount != null && balance.availableBalance > 0 && cents(balance.availableBalance) <= cents(balance.withdrawableAmount) ? (
            <div className="flex items-end"><Button type="button" variant="secondary" onClick={() => setAmount(balance.availableBalance!.toFixed(2))}>{t("form.withdrawFull")}</Button></div>
          ) : null}
          <SelectField
            label={t("form.mode")}
            value={activeEntryModeOptions.some((option) => option.value === mode) ? mode : ""}
            clearable={false}
            options={activeEntryModeOptions}
            onChange={(value) => {
              const nextMode = value as TransMode;
              setMode(nextMode);
              if (nextMode !== "OL") {
                setUtrNo("");
                setUtrError("");
              }
            }}
          />
          {!withdrawal && mode === "OL" ? (
            <TextField
              label={t("form.utr")}
              value={utrNo}
              required
              maxLength={25}
              placeholder={t("form.utrPlaceholder")}
              hint={t("form.utrHint")}
              error={utrError || undefined}
              onChange={(value) => {
                setUtrNo(value.toUpperCase().slice(0, 25));
                if (utrError) setUtrError("");
                if (formError) setFormError(null);
              }}
            />
          ) : null}
          <SelectField
            label={t("form.officer")}
            value={foId}
            placeholder={t("form.officerPlaceholder")}
            options={officers}
            onChange={(value) => {
              officerEdited.current = true;
              setFoId(value);
            }}
          />
          <DateField
            label={t("form.transDate")}
            value={transDate}
            max={today}
            min={startDate ?? undefined}
            onChange={(value) => {
              setEffectDate((current) => current === transDate ? value : current);
              setTransDate(value);
            }}
          />
          <DateField
            label={t("form.effectDate")}
            value={effectDate}
            max={transDate || today}
            min={startDate ?? undefined}
            onChange={setEffectDate}
          />
          <TextField
            label={t("form.narration")}
            value={narration}
            onChange={(value) => setNarration(value.slice(0, 75))}
          />
          <TextField
            label={t("form.remarks")}
            value={remarks}
            onChange={(value) => setRemarks(value.slice(0, 250))}
          />
        </div>
        {balance && transactionBlocked ? (
          <Alert tone="warning" className="mt-4">{t(withdrawal ? "form.withdrawalBlocked" : "form.depositBlocked")}</Alert>
        ) : null}
        <div className="mt-4 flex justify-end">
          <Button type="submit" icon={Send} loading={saving} disabled={saving || transactionBlocked || !selected || !balance || balance.accountId !== selected.accountId || selected.depositTypeCd !== SAVINGS_DEPOSIT_TYPE || !activeEntryModeOptions.some((option) => option.value === mode)}>
            {saving ? t("form.saving") : t(withdrawal ? "pages.postWithdrawal" : "pages.postDeposit")}
          </Button>
        </div>
      </form>
      </CollapsibleCard>
      </div>
      {(pickerOpen || pickerOpened) && <AccountPickerModal
        open={pickerOpen}
        selectedAccountId={accountId ? Number(accountId) : null}
        initialKeyword={pickerKeyword}
        onClose={() => setPickerOpen(false)}
        onSelect={pickAccount}
      />}

      {tab === "individual" && scopeAccountId != null ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-sm">
          <span className="min-w-0 text-slate-700">
            {t("accountScope", {
              account: scopeAccount
                ? scopeAccount.fullAccountNo || scopeAccount.applNo
                : String(scopeAccountId),
            })}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            icon={X}
            onClick={() => {
              setScopeAccountId(null);
              setPage(1);
            }}
          >
            {t("clearScope")}
          </Button>
        </div>
      ) : null}

      <div role="tabpanel" aria-label={t("tabs.group")} hidden={!groupView}>
          <SavingsGroupCollectionPanel key={entryGroup?.groupId ?? "none"} transactionType={transactionType}
            depositModeOptions={depositModeOptions}
            group={entryGroup} members={groupMembers} expanded={groupEntryExpanded} onExpandedChange={setGroupEntryExpanded} onGroupChange={(group) => {
              if (groupEntryLocked || group?.groupId === entryGroup?.groupId) return;
              setEntryGroup(group);
              setGroupMembers([]);
            }} onMembersChange={setGroupMembers} onLockChange={setGroupEntryLocked}
            onSaved={(batch, message) => {
              if (message) setNotice({ tone: "success", text: message });
              setBalance(null);
              setBalanceRetry((value) => value + 1);
              refreshHistory();
            }} />
      </div>

      <FilterPanel
        onReset={() => {
          const defaults = groupView ? { ...emptyFilters, fromDate: today, toDate: today } : emptyFilters;
          setFilters(defaults);
          setApplied(defaults);
          setPage(1);
          if (groupView) setSelectedGroup(null);
        }}
      >
        {groupView ? (
          <SavingsCollectionGroupSelect value={selectedGroup} onChange={(group) => {
            if (group?.groupId === selectedGroup?.groupId) return;
            setSelectedGroup(group);
            setPage(1);
          }} />
        ) : null}
        <TextField
          label={t("filters.search")}
          value={filters.search}
          maxLength={150}
          onChange={(value) => setFilters((current) => ({ ...current, search: value }))}
          placeholder={t(groupView ? "bulk.searchBatchPlaceholder" : "filters.searchPlaceholder")}
        />
        {!groupView ? (
          <>
            <SelectField
              label={t("filters.mode")}
              value={filters.transMode}
              searchable={false}
              onChange={(value) => setFilters((current) => ({ ...current, transMode: value }))}
              options={[{ value: "", label: t("filters.all") }, ...modeOptions]}
              placeholder={t("filters.all")}
            />
            <SelectField
              label={t("filters.status")}
              value={filters.statusCd}
              searchable={false}
              onChange={(value) => setFilters((current) => ({ ...current, statusCd: value }))}
              options={[{ value: "", label: t("filters.all") }, ...statusOptions]}
              placeholder={t("filters.all")}
            />
            <SelectField
              label={t("form.depositType")}
              value={filters.depositTypeCd}
              searchable={false}
              onChange={(value) =>
                setFilters((current) => ({ ...current, depositTypeCd: value }))
              }
              options={[{ value: "", label: t("filters.all") }, ...depositTypeOptions]}
              placeholder={t("filters.all")}
            />
          </>
        ) : null}
        <FormField label={t("filters.dateRange")} className="sm:!min-w-60">
          <DateRangePicker label={t("filters.dateRange")} fromLabel={t("filters.from")} toLabel={t("filters.to")}
            placeholder={t("filters.allDates")} value={{ fromDate: filters.fromDate, toDate: filters.toDate }} max={today}
            onChange={(range) => {
              if (range.fromDate === filters.fromDate && range.toDate === filters.toDate) return;
              setFilters((current) => ({ ...current, ...range }));
              setApplied((current) => ({ ...current, ...range }));
              setPage(1);
            }} />
        </FormField>
      </FilterPanel>

      {groupView ? (
        <DataTable
          data={batchRows}
          columns={groupBatchColumns}
          getRowKey={(row) => String(row.batchId)}
          title={t("bulk.batchHistoryTitle")}
          description={t("bulk.batchHistoryDescription")}
          loading={loading}
          error={loadError != null}
          errorMessage={loadError ?? undefined}
          onRetry={refreshHistory}
          emptyTitle={t("bulk.batchEmpty")}
          minWidth="920px"
          pagination={{
            page,
            pageSize,
            total,
            onPageChange: setPage,
            onPageSizeChange: (size) => {
              setPageSize(size);
              setPage(1);
            },
          }}
        />
      ) : (
        <DataTable
          data={rows}
          columns={columns}
          getRowKey={(row) => String(row.transId)}
          title={t("table.title")}
          description={t("table.description")}
          loading={loading}
          error={loadError != null}
          errorMessage={loadError ?? undefined}
          onRetry={refreshHistory}
          emptyTitle={t("table.empty")}
          minWidth="1040px"
          actions={
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={Printer}
              loading={print.busy}
              disabled={print.busy || loading || total === 0}
              onClick={startPrint}
            >
              {print.busy ? t("print.preparing") : t("print.button")}
            </Button>
          }
          pagination={{
            page,
            pageSize,
            total,
            onPageChange: setPage,
            onPageSizeChange: (size) => {
              setPageSize(size);
              setPage(1);
            },
          }}
        />
      )}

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

