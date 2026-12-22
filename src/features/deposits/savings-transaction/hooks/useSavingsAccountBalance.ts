"use client";

import { useCallback, useEffect, useState } from "react";
import { isAbortError } from "@/hooks";
import {
  fetchSavingsAccountBalance,
  isSavingsTransactionClientError,
  postMissingVouchers,
} from "../services/savings-transaction-client";
import type { SavingsAccountBalance } from "../types/savings-transaction.types";

type BalanceState = {
  accountId: string;
  revision: number;
  data: SavingsAccountBalance | null;
  error: boolean;
};

type BalanceNotice = { tone: "success" | "warning" | "error"; text: string };

/**
 * Fetches fresh authoritative balance for the active account with cancellation
 * and keyed isolation so switching accounts never shows a previous account's balance.
 */
export function useSavingsAccountBalance(
  accountId: string,
  options: {
    fallbackErrorText: string;
    onErrorMessage: (message: string | null) => void;
    onNotice: (notice: BalanceNotice | null) => void;
    savingsOnly?: boolean;
  },
) {
  const { fallbackErrorText, onErrorMessage, onNotice, savingsOnly = false } = options;
  const [revision, setRevision] = useState(0);
  const [postingVouchers, setPostingVouchers] = useState(false);
  const [state, setState] = useState<BalanceState>({
    accountId: "",
    revision: 0,
    data: null,
    error: false,
  });

  useEffect(() => {
    if (!accountId) return;
    const controller = new AbortController();
    fetchSavingsAccountBalance(Number(accountId), controller.signal, savingsOnly)
      .then((next) => {
        if (controller.signal.aborted) return;
        setState({ accountId, revision, data: next, error: false });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted || isAbortError(error)) return;
        setState({ accountId, revision, data: null, error: true });
        onErrorMessage(
          isSavingsTransactionClientError(error) ? error.message : fallbackErrorText,
        );
      });
    return () => {
      controller.abort();
    };
  }, [accountId, revision, fallbackErrorText, onErrorMessage, savingsOnly]);

  const refreshBalance = useCallback(() => {
    setRevision((current) => current + 1);
  }, []);

  const clearBalance = useCallback(() => {
    setState({ accountId: "", revision: 0, data: null, error: false });
  }, []);

  const postVouchers = useCallback(async () => {
    const targetId = Number(accountId);
    if (!accountId || !Number.isFinite(targetId) || postingVouchers) return;
    setPostingVouchers(true);
    onNotice(null);
    try {
      const result = await postMissingVouchers(targetId);
      onNotice({
        tone: result.warnings.length ? "warning" : "success",
        text: [result.message, ...result.warnings].join(" · "),
      });
      const next = await fetchSavingsAccountBalance(targetId, undefined, savingsOnly);
      setState((current) => ({
        accountId,
        revision: current.revision,
        data: next,
        error: false,
      }));
    } catch (error) {
      onNotice({
        tone: "error",
        text: isSavingsTransactionClientError(error) ? error.message : fallbackErrorText,
      });
    } finally {
      setPostingVouchers(false);
    }
  }, [accountId, postingVouchers, onNotice, fallbackErrorText, savingsOnly]);

  const balance =
    accountId && state.accountId === accountId && state.revision === revision
      ? state.data
      : null;
  const balanceError =
    Boolean(accountId) && state.accountId === accountId && state.revision === revision && state.error;

  return {
    balance,
    balanceError,
    postingVouchers,
    refreshBalance,
    clearBalance,
    postVouchers,
  };
}
