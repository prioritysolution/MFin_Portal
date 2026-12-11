"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_SEARCH_DEBOUNCE_MS, isAbortError } from "@/hooks";
import { SAVINGS_DEPOSIT_TYPE } from "@/features/deposits/savings/deposit-account.constants";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import {
  fetchGroupCollectionBatches,
  fetchSavingsTransactions,
  isSavingsTransactionClientError,
} from "../services/savings-transaction-client";
import type {
  GroupCollectionBatchSummary,
  GroupCollectionType,
} from "../types/savings-group-collection.types";
import type { SavingsTransaction } from "../types/savings-transaction.types";

export type TransactionHistoryFilters = {
  search: string;
  transMode: string;
  statusCd: string;
  depositTypeCd: string;
  fromDate: string;
  toDate: string;
};

export const emptyTransactionHistoryFilters: TransactionHistoryFilters = {
  search: "",
  transMode: "",
  statusCd: "",
  depositTypeCd: "",
  fromDate: "",
  toDate: "",
};

function filtersEqual(left: TransactionHistoryFilters, right: TransactionHistoryFilters): boolean {
  return (Object.keys(left) as (keyof TransactionHistoryFilters)[]).every(
    (key) => left[key].trim() === right[key].trim(),
  );
}

export function defaultHistoryFilters(groupView: boolean, today: string): TransactionHistoryFilters {
  return groupView
    ? { ...emptyTransactionHistoryFilters, fromDate: today, toDate: today }
    : emptyTransactionHistoryFilters;
}

export function useSavingsTransactionList(options: {
  groupView: boolean;
  transactionType: GroupCollectionType;
  scopeAccountId: number | null;
  today: string;
  batchListFailedMessage: string;
  emptyTableMessage: string;
}) {
  const {
    groupView,
    transactionType,
    scopeAccountId,
    today,
    batchListFailedMessage,
    emptyTableMessage,
  } = options;

  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);
  const [filters, setFilters] = useState<TransactionHistoryFilters>(() =>
    defaultHistoryFilters(groupView, today),
  );
  const [applied, setApplied] = useState<TransactionHistoryFilters>(() =>
    defaultHistoryFilters(groupView, today),
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [rows, setRows] = useState<SavingsTransaction[]>([]);
  const [batchRows, setBatchRows] = useState<GroupCollectionBatchSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [historyRevision, setHistoryRevision] = useState(0);
  const prevBusinessDateRef = useRef(today);

  useEffect(() => {
    const prev = prevBusinessDateRef.current;
    if (prev === today) return;
    prevBusinessDateRef.current = today;
    if (!groupView) return;
    queueMicrotask(() => {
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
    });
  }, [today, groupView]);

  const listQuery = useMemo(
    () => ({
      accountId: groupView ? undefined : (scopeAccountId ?? undefined),
      collectionGroupId: groupView ? selectedGroup?.groupId : undefined,
      search: applied.search.trim() || undefined,
      transTypeCd: transactionType,
      transMode: applied.transMode || undefined,
      statusCd: applied.statusCd ? Number(applied.statusCd) : undefined,
      depositTypeCd: groupView
        ? SAVINGS_DEPOSIT_TYPE
        : applied.depositTypeCd
          ? Number(applied.depositTypeCd)
          : undefined,
      fromDate: applied.fromDate || undefined,
      toDate: applied.toDate || undefined,
    }),
    [applied, groupView, scopeAccountId, selectedGroup?.groupId, transactionType],
  );

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (controller.signal.aborted) return;
      setLoading(true);
      setLoadError(null);
    });

    if (groupView) {
      void fetchGroupCollectionBatches(
        {
          groupId: selectedGroup?.groupId,
          transactionType,
          keyword: applied.search.trim() || undefined,
          fromDate: applied.fromDate || undefined,
          toDate: applied.toDate || undefined,
          page,
          perPage: pageSize,
        },
        controller.signal,
      )
        .then((result) => {
          if (controller.signal.aborted) return;
          setBatchRows(result.items);
          setTotal(result.meta.total);
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted || isAbortError(error)) return;
          setBatchRows([]);
          setTotal(0);
          setLoadError(
            isSavingsTransactionClientError(error) || error instanceof Error
              ? error.message
              : batchListFailedMessage,
          );
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    } else {
      void fetchSavingsTransactions({ ...listQuery, page, perPage: pageSize }, controller.signal)
        .then((result) => {
          if (controller.signal.aborted) return;
          setRows(result.items);
          setTotal(result.meta?.total ?? result.items.length);
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted || isAbortError(error)) return;
          setRows([]);
          setTotal(0);
          setLoadError(
            isSavingsTransactionClientError(error) || error instanceof Error
              ? error.message
              : emptyTableMessage,
          );
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }

    return () => {
      controller.abort();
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
    batchListFailedMessage,
    emptyTableMessage,
  ]);

  useEffect(() => {
    if (filtersEqual(filters, applied)) return;
    const timer = window.setTimeout(() => {
      setApplied(filters);
      setPage(1);
    }, DEFAULT_SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [applied, filters]);

  const refreshHistory = useCallback(() => {
    setPage(1);
    setHistoryRevision((value) => value + 1);
  }, []);

  const resetForTab = useCallback(
    (nextGroupView: boolean) => {
      const defaults = defaultHistoryFilters(nextGroupView, today);
      setFilters(defaults);
      setApplied(defaults);
      setRows([]);
      setBatchRows([]);
      setTotal(0);
      setPage(1);
    },
    [today],
  );

  const resetFilters = useCallback(() => {
    const defaults = defaultHistoryFilters(groupView, today);
    setFilters(defaults);
    setApplied(defaults);
    setPage(1);
    if (groupView) setSelectedGroup(null);
  }, [groupView, today]);

  const applyDateRange = useCallback((range: { fromDate: string; toDate: string }) => {
    setFilters((current) => {
      if (range.fromDate === current.fromDate && range.toDate === current.toDate) return current;
      return { ...current, ...range };
    });
    setApplied((current) => {
      if (range.fromDate === current.fromDate && range.toDate === current.toDate) return current;
      return { ...current, ...range };
    });
    setPage(1);
  }, []);

  return {
    selectedGroup,
    setSelectedGroup,
    filters,
    setFilters,
    page,
    setPage,
    pageSize,
    setPageSize,
    rows,
    batchRows,
    total,
    loading,
    loadError,
    listQuery,
    refreshHistory,
    resetForTab,
    resetFilters,
    applyDateRange,
  };
}
