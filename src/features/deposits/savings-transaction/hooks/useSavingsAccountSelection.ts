"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DEFAULT_SEARCH_DEBOUNCE_MS, isAbortError } from "@/hooks";
import { meetsSearchThreshold } from "@/components/shared/search";
import { findExactSavingsAccountResult } from "@/features/lookups";
import { fetchDepositAccounts } from "@/features/deposits/savings/services/deposit-account-client";
import type { DepositAccount } from "@/features/deposits/savings/types/deposit-account.types";
import { fetchStaffList } from "@/features/master/staff/services/staff-client";
import { formatAccountLabel } from "../utils/savings-transaction-rules";
import type { SavingsCustomerAccount } from "../types/savings-transaction.types";

export type AccountLookupState = "idle" | "loading" | "notFound" | "ambiguous" | "error";

type OfficersState = {
  branchId: number | null;
  items: { value: string; label: string }[];
};

export function useSavingsAccountSelection(options: {
  initialAccountId: number | null;
  onClearAccountError: () => void;
}) {
  const { initialAccountId, onClearAccountError } = options;

  const [scopeAccount, setScopeAccount] = useState<DepositAccount | null>(null);
  const [scopeAccountId, setScopeAccountId] = useState<number | null>(initialAccountId);

  const [accounts, setAccounts] = useState<SavingsCustomerAccount[]>([]);
  const [accountId, setAccountId] = useState("");
  const [accountQuery, setAccountQuery] = useState("");
  const [accountLookup, setAccountLookup] = useState<AccountLookupState>("idle");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerOpened, setPickerOpened] = useState(false);
  const [pickerKeyword, setPickerKeyword] = useState("");
  const directLookupAbortRef = useRef<AbortController | null>(null);

  const [foId, setFoId] = useState("");
  const officerEdited = useRef(false);
  const [officersState, setOfficersState] = useState<OfficersState>({ branchId: null, items: [] });

  useEffect(() => () => directLookupAbortRef.current?.abort(), []);

  const selected = accounts.find((account) => String(account.accountId) === accountId) ?? null;

  const pickAccount = useCallback(
    (account: SavingsCustomerAccount) => {
      directLookupAbortRef.current?.abort();
      setAccounts([account]);
      setAccountId(String(account.accountId));
      setAccountQuery(formatAccountLabel(account));
      setAccountLookup("idle");
      setFoId("");
      onClearAccountError();
      setPickerOpen(false);
    },
    [onClearAccountError],
  );

  const clearAccount = useCallback(() => {
    directLookupAbortRef.current?.abort();
    setAccountQuery("");
    setAccountId("");
    setAccounts([]);
    setAccountLookup("idle");
    onClearAccountError();
  }, [onClearAccountError]);

  const handleAccountInputChange = useCallback(
    (next: string) => {
      directLookupAbortRef.current?.abort();
      setAccountQuery(next);
      setAccountLookup("idle");
      onClearAccountError();
      if (accountId) {
        setAccountId("");
        setAccounts([]);
      }
    },
    [accountId, onClearAccountError],
  );

  const openPicker = useCallback((keyword = "") => {
    directLookupAbortRef.current?.abort();
    setAccountLookup("idle");
    setPickerKeyword(keyword.trim());
    setPickerOpened(true);
    setPickerOpen(true);
  }, []);

  const closePicker = useCallback(() => setPickerOpen(false), []);

  useEffect(() => {
    if (initialAccountId == null) return;
    const controller = new AbortController();
    fetchDepositAccounts(
      { accountId: initialAccountId, allTypes: true, perPage: 1 },
      controller.signal,
    )
      .then((result) => {
        const account = result.items[0];
        if (controller.signal.aborted || !account) return;
        const mapped: SavingsCustomerAccount = {
          accountId: account.accountId,
          groupId: account.custTypeCd === 2 ? account.custIdPrimary : null,
          groupName: account.custTypeCd === 2 ? account.primaryName : "",
          groupCode: account.custTypeCd === 2 ? account.primaryRefCode : "",
          fullAccountNo: account.fullAccountNo ?? "",
          applNo: account.applNo,
          holderName: account.holderName,
          depositTypeCd: account.depositTypeCd,
          depositTypeDesc: account.depositTypeDesc ?? "",
          schemeCode: account.schemeCode ?? "",
          schemeName: account.schemeName ?? "",
          productDesc: account.prodTypeDesc ?? "",
          branchId: account.branchId ?? null,
          branchName: account.branchName ?? "",
          statusCd: account.statusCd,
          statusDesc: account.statusDesc ?? "",
          currentBalance: account.currentBalance ?? null,
          availableBalance: account.availableBalance ?? null,
        };
        setScopeAccount(account);
        setAccounts([mapped]);
        if (account.depositTypeCd === 1) {
          setAccountId(String(account.accountId));
          setAccountQuery(formatAccountLabel(mapped));
        }
        return findExactSavingsAccountResult(
          mapped.fullAccountNo || mapped.applNo || String(mapped.accountId),
          controller.signal,
        ).then(({ matches }) => {
          const customer = matches.find((item) => item.accountId === mapped.accountId);
          if (!controller.signal.aborted && customer) {
            setAccounts([customer]);
            setAccountQuery(formatAccountLabel(customer));
          }
        });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && !isAbortError(error)) {
          setScopeAccount(null);
        }
      });
    return () => {
      controller.abort();
    };
  }, [initialAccountId]);

  useEffect(() => {
    const branchId = selected?.branchId;
    const selectedAccountId = selected?.accountId;
    if (!branchId || !selectedAccountId) return;
    const controller = new AbortController();
    officerEdited.current = false;
    queueMicrotask(() => {
      if (!controller.signal.aborted) setFoId("");
    });
    Promise.all([
      fetchStaffList({ branchId, perPage: 200, status: 1 }, controller.signal),
      fetchDepositAccounts(
        { accountId: selectedAccountId, allTypes: true, perPage: 1 },
        controller.signal,
      ).catch(() => null),
    ])
      .then(([result, accountsResult]) => {
        if (controller.signal.aborted) return;
        setOfficersState({
          branchId,
          items: result.items.map((staff) => ({
            value: String(staff.staffId),
            label: staff.employeeCode
              ? `${staff.employeeCode} · ${staff.fullName}`
              : staff.fullName,
          })),
        });
        const account = accountsResult?.items.find((item) => item.accountId === selectedAccountId);
        if (
          !officerEdited.current &&
          account?.foId != null &&
          result.items.some((staff) => staff.staffId === account.foId)
        ) {
          setFoId(String(account.foId));
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && !isAbortError(error)) {
          setOfficersState({ branchId, items: [] });
        }
      });
    return () => {
      controller.abort();
    };
  }, [selected?.accountId, selected?.branchId]);

  useEffect(() => {
    const trimmed = accountQuery.trim();
    if (accountId || pickerOpen || !trimmed || !meetsSearchThreshold(trimmed, 2)) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setAccountLookup("loading");
      try {
        const { matches, incomplete } = await findExactSavingsAccountResult(
          trimmed,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        if (matches.length === 1 && !incomplete) {
          pickAccount(matches[0]!);
        } else if (incomplete || matches.length > 1) {
          openPicker(trimmed);
        } else {
          setAccountLookup("notFound");
        }
      } catch (error) {
        if (!controller.signal.aborted && !isAbortError(error)) {
          setAccountLookup("error");
        }
      }
    }, DEFAULT_SEARCH_DEBOUNCE_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [accountId, accountQuery, pickerOpen, pickAccount, openPicker]);

  const submitDirectAccountLookup = useCallback(async () => {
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
      const { matches, incomplete } = await findExactSavingsAccountResult(trimmed, controller.signal);
      if (controller.signal.aborted) return;
      if (matches.length === 1 && !incomplete) {
        pickAccount(matches[0]!);
      } else {
        openPicker(trimmed);
      }
    } catch (error) {
      if (!controller.signal.aborted && !isAbortError(error)) {
        setAccountLookup("error");
      }
    }
  }, [accountQuery, openPicker, pickAccount, selected]);

  const setSelectedOfficer = useCallback((value: string) => {
    officerEdited.current = true;
    setFoId(value);
  }, []);

  const officers =
    selected?.branchId && officersState.branchId === selected.branchId
      ? officersState.items
      : [];

  return {
    scopeAccount,
    scopeAccountId,
    setScopeAccountId,
    selected,
    accountId,
    accountQuery,
    accountLookup,
    pickerOpen,
    pickerOpened,
    pickerKeyword,
    officers,
    foId,
    setFoId: setSelectedOfficer,
    pickAccount,
    clearAccount,
    handleAccountInputChange,
    openPicker,
    closePicker,
    submitDirectAccountLookup,
  };
}
