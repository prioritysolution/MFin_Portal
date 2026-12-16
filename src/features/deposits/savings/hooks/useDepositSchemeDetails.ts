"use client";

import { useEffect, useMemo, useState } from "react";
import { isAbortError } from "@/hooks";
import { fetchDepositSchemeSlabs } from "@/features/master/deposit-interest/services/deposit-interest-client";
import type { DepositSchemeSlab } from "@/features/master/deposit-interest/types/deposit-interest.types";
import {
  CUST_TYPE_GROUP,
  PAYMENT_MODE_SB_ACCOUNT,
  SAVINGS_DEPOSIT_TYPE,
  TD_PROD_DAILY,
} from "../deposit-account.constants";
import {
  calculateTermDeposit,
  fetchDepositAccounts,
  fetchTermFundingAccounts,
  isDepositAccountClientError,
} from "../services/deposit-account-client";
import {
  needsSbCredit,
  takesInstallments,
  termIssues,
  type TermDraft,
} from "../term-draft";
import type { TermQuote, TermQuoteRequest } from "../term-quote";
import type { TermFundingAccount } from "../types/deposit-account.types";

export function useDepositSchemeDetails(params: {
  isTerm: boolean;
  mode: "create" | "edit";
  schemeId: string;
  prodTypeCd: number | null;
  custTypeCd: number;
  customerId: number | null;
  effectiveBranchId: number | null;
  applDate: string;
  tdMinStartDate?: string;
  termStart: string;
  term: TermDraft;
  genericErrorText: string;
  quoteServerErrorText: string;
  formatSbCreditLabel: (accountLabel: string, schemeLabel: string) => string;
  onDailyInstNoComputed: (nextInstNo: string) => void;
  onFundingValidClearError: () => void;
}) {
  const {
    isTerm,
    mode,
    schemeId,
    prodTypeCd,
    custTypeCd,
    customerId,
    effectiveBranchId,
    applDate,
    tdMinStartDate,
    termStart,
    term,
    genericErrorText,
    quoteServerErrorText,
    formatSbCreditLabel,
    onDailyInstNoComputed,
    onFundingValidClearError,
  } = params;

  const [slabState, setSlabState] = useState<{
    key: string;
    items: DepositSchemeSlab[];
    status: "ready" | "error";
  }>({ key: "", items: [], status: "ready" });
  const [termSlabRetry, setTermSlabRetry] = useState(0);
  const [termSlab, setTermSlab] = useState<{
    slab: DepositSchemeSlab;
    schemeId: string;
    startDate: string;
  } | null>(null);
  const [termTenure, setTermTenure] = useState("");
  const [termUnit, setTermUnit] = useState("");

  const [quoteResult, setQuoteResult] = useState<{ key: string; quote: TermQuote } | null>(null);
  const [quoteStatusState, setQuoteStatusState] = useState<{
    key: string;
    status: "ready" | "error";
    error: string;
  }>({ key: "", status: "ready", error: "" });
  const [quoteRetry, setQuoteRetry] = useState(0);

  const [sbCreditState, setSbCreditState] = useState<{
    key: string;
    options: { value: string; label: string }[];
  }>({ key: "", options: [] });

  const [fundingState, setFundingState] = useState<{
    key: string;
    items: TermFundingAccount[];
    error: string;
    done: boolean;
  }>({ key: "", items: [], error: "", done: false });

  const activeSlabKey =
    isTerm && schemeId && termStart
      ? `${schemeId}:${termStart}:${prodTypeCd ?? ""}:${termSlabRetry}`
      : "";

  const termSlabs = useMemo(
    () => (activeSlabKey && slabState.key === activeSlabKey ? slabState.items : []),
    [activeSlabKey, slabState],
  );
  const termSlabStatus: "idle" | "loading" | "ready" | "error" = !activeSlabKey
    ? "idle"
    : slabState.key === activeSlabKey
      ? slabState.status
      : "loading";

  useEffect(() => {
    if (!activeSlabKey) return;
    const controller = new AbortController();
    async function load() {
      try {
        const all: DepositSchemeSlab[] = [];
        let page = 1;
        while (true) {
          if (controller.signal.aborted) return;
          const result = await fetchDepositSchemeSlabs(
            {
              schemeId: Number(schemeId),
              effectiveOn: termStart,
              isActive: 1,
              page,
              perPage: 200,
            },
            controller.signal,
          );
          all.push(
            ...result.items.filter(
              (slab) =>
                slab.schemeId === Number(schemeId) &&
                slab.isActive &&
                slab.effectFrm.slice(0, 10) <= termStart &&
                (!slab.effectUpto || slab.effectUpto.slice(0, 10) >= termStart) &&
                [1, 2, 3, 4].includes(slab.termCd) &&
                (prodTypeCd !== 2 || slab.termCd === 3 || slab.termCd === 4),
            ),
          );
          if (!result.meta && result.items.length === 200) {
            throw new Error("Missing slab pagination");
          }
          if (!result.meta || page >= result.meta.lastPage || result.items.length === 0) {
            break;
          }
          page += 1;
        }
        if (!controller.signal.aborted) {
          setSlabState({ key: activeSlabKey, items: all, status: "ready" });
        }
      } catch (err) {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setSlabState({ key: activeSlabKey, items: [], status: "error" });
        }
      }
    }
    void load();
    return () => {
      controller.abort();
    };
  }, [activeSlabKey, prodTypeCd, schemeId, termStart]);

  const selectedTermSlab =
    termSlab?.schemeId === schemeId && termSlab.startDate === termStart
      ? termSlab.slab
      : null;
  const tenureNumber = Number(termTenure);
  const validTermSlab =
    termSlabStatus === "ready" &&
    selectedTermSlab != null &&
    termSlabs.some((slab) => slab.id === selectedTermSlab.id) &&
    String(selectedTermSlab.termCd) === termUnit &&
    /^\d+$/.test(termTenure) &&
    Number.isSafeInteger(tenureNumber) &&
    tenureNumber > 0 &&
    Number.isFinite(selectedTermSlab.roi) &&
    selectedTermSlab.roi >= 0 &&
    tenureNumber >= selectedTermSlab.minDuration &&
    tenureNumber <= selectedTermSlab.maxDuration;

  const quoteKey = useMemo(() => {
    if (!isTerm || mode !== "create" || !validTermSlab || !selectedTermSlab || !prodTypeCd) {
      return "";
    }
    const problems = termIssues(term, applDate, prodTypeCd, tdMinStartDate);
    if (
      problems.tdStartDate ||
      problems.tdPeriod ||
      problems.tdInstAmount ||
      problems.tdInstNo
    ) {
      return "";
    }
    if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(term.instAmount.trim())) return "";
    const request: TermQuoteRequest = {
      scheme_id: Number(schemeId),
      prod_type_cd: prodTypeCd,
      slab_id: selectedTermSlab.id,
      start_date: termStart,
      tenure: tenureNumber,
      term_cd: Number(termUnit),
      inst_amount: term.instAmount.trim(),
      inst_no:
        prodTypeCd === TD_PROD_DAILY
          ? null
          : takesInstallments(prodTypeCd) && term.instNo.trim()
            ? Number(term.instNo)
            : null,
      matu_ins_cd: term.matuInsCd ? Number(term.matuInsCd) : null,
      tds_deduct: term.tdsDeduct,
    };
    return JSON.stringify(request);
  }, [
    isTerm,
    mode,
    validTermSlab,
    selectedTermSlab,
    prodTypeCd,
    term,
    applDate,
    schemeId,
    termStart,
    tenureNumber,
    termUnit,
    tdMinStartDate,
  ]);

  const quoteFullKey = quoteKey ? `${quoteKey}#${quoteRetry}` : "";
  const quoteStatus: "idle" | "loading" | "ready" | "error" = !quoteFullKey
    ? "idle"
    : quoteStatusState.key === quoteFullKey
      ? quoteStatusState.status
      : "loading";
  const quoteError =
    quoteFullKey && quoteStatusState.key === quoteFullKey
      ? quoteStatusState.error
      : "";
  const activeQuote =
    quoteKey && quoteResult?.key === quoteKey && quoteStatus === "ready"
      ? quoteResult.quote
      : null;

  useEffect(() => {
    if (!quoteFullKey || !quoteKey) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void calculateTermDeposit(JSON.parse(quoteKey) as TermQuoteRequest, controller.signal)
        .then((quote) => {
          if (controller.signal.aborted) return;
          setQuoteResult({ key: quoteKey, quote });
          setQuoteStatusState({ key: quoteFullKey, status: "ready", error: "" });
          if (prodTypeCd === TD_PROD_DAILY && quote.inst_no > 0) {
            onDailyInstNoComputed(String(quote.inst_no));
          }
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted && !isAbortError(error)) {
            setQuoteStatusState({
              key: quoteFullKey,
              status: "error",
              error:
                isDepositAccountClientError(error) && error.status >= 500
                  ? quoteServerErrorText
                  : isDepositAccountClientError(error)
                    ? error.message
                    : genericErrorText,
            });
          }
        });
    }, 300);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    quoteFullKey,
    quoteKey,
    prodTypeCd,
    genericErrorText,
    quoteServerErrorText,
    onDailyInstNoComputed,
  ]);

  const sbCreditWanted = isTerm && needsSbCredit(term.matuInsCd);
  const sbCreditKey =
    sbCreditWanted && customerId != null ? `${custTypeCd}:${customerId}:${effectiveBranchId ?? ""}` : "";
  const sbAccountOptions =
    sbCreditKey && sbCreditState.key === sbCreditKey ? sbCreditState.options : [];
  const sbAccountsLoading = Boolean(sbCreditKey) && sbCreditState.key !== sbCreditKey;

  useEffect(() => {
    if (!sbCreditKey || customerId == null) return;
    const controller = new AbortController();
    const group = custTypeCd === CUST_TYPE_GROUP;
    fetchDepositAccounts(
      {
        depositTypeCd: SAVINGS_DEPOSIT_TYPE,
        branchId: effectiveBranchId ?? undefined,
        custTypeCd,
        memberId: group ? undefined : customerId,
        groupId: group ? customerId : undefined,
        isClosed: false,
        perPage: 200,
      },
      controller.signal,
    )
      .then((result) => {
        if (controller.signal.aborted) return;
        setSbCreditState({
          key: sbCreditKey,
          options: result.items
            .filter(
              (item) =>
                item.custIdPrimary === customerId &&
                item.custTypeCd === custTypeCd &&
                item.statusCd === 1 &&
                (effectiveBranchId == null || item.branchId === effectiveBranchId) &&
                !item.isClosed,
            )
            .map((item) => ({
              value: String(item.accountId),
              label: formatSbCreditLabel(
                item.fullAccountNo || item.applNo,
                item.schemeName || item.schemeCode,
              ),
            })),
        });
      })
      .catch((err) => {
        if (!controller.signal.aborted && !isAbortError(err)) {
          setSbCreditState({ key: sbCreditKey, options: [] });
        }
      });
    return () => {
      controller.abort();
    };
  }, [customerId, custTypeCd, effectiveBranchId, formatSbCreditLabel, sbCreditKey]);

  const sbFundingWanted =
    isTerm &&
    mode === "create" &&
    Number(term.paymentModeCd) === PAYMENT_MODE_SB_ACCOUNT &&
    customerId != null &&
    effectiveBranchId != null;

  const fundingInstAmount =
    /^\d{1,8}(?:\.\d{1,2})?$/.test(term.instAmount.trim()) &&
    Number(term.instAmount.trim()) > 0
      ? term.instAmount.trim()
      : null;

  const fundingKey =
    sbFundingWanted && customerId != null && effectiveBranchId != null
      ? `${custTypeCd}:${customerId}:${effectiveBranchId}:${fundingInstAmount ?? ""}`
      : "";
  const fundingAccounts = useMemo(
    () => (fundingKey && fundingState.key === fundingKey ? fundingState.items : []),
    [fundingKey, fundingState],
  );
  const fundingLoading =
    Boolean(fundingKey) && (fundingState.key !== fundingKey || !fundingState.done);
  const fundingError =
    fundingKey && fundingState.key === fundingKey ? fundingState.error : "";

  useEffect(() => {
    if (!fundingKey || customerId == null || effectiveBranchId == null) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void fetchTermFundingAccounts(
        {
          custTypeCd,
          custIdPrimary: customerId,
          branchId: effectiveBranchId,
          instAmount: fundingInstAmount,
        },
        controller.signal,
      )
        .then((items) => {
          if (controller.signal.aborted) return;
          setFundingState({ key: fundingKey, items, error: "", done: true });
        })
        .catch((error: unknown) => {
          if (controller.signal.aborted || isAbortError(error)) return;
          setFundingState({
            key: fundingKey,
            items: [],
            error: isDepositAccountClientError(error) ? error.message : genericErrorText,
            done: true,
          });
        });
    }, fundingInstAmount ? 300 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [
    fundingKey,
    customerId,
    custTypeCd,
    effectiveBranchId,
    fundingInstAmount,
    genericErrorText,
  ]);

  useEffect(() => {
    if (!term.sbDebitAcId) return;
    const chosen = fundingAccounts.find(
      (item) => String(item.accountId) === term.sbDebitAcId,
    );
    if (chosen?.canFund === true) {
      onFundingValidClearError();
    }
  }, [fundingAccounts, onFundingValidClearError, term.sbDebitAcId]);

  const setQuoteStatus = (status: "idle" | "loading" | "ready" | "error") => {
    if (status === "error" && quoteFullKey) {
      setQuoteStatusState((prev) => ({
        key: quoteFullKey,
        status: "error",
        error: prev.error,
      }));
    } else if (status === "idle" || status === "loading") {
      setQuoteStatusState({ key: "", status: "ready", error: "" });
    }
  };
  const setQuoteError = (error: string) => {
    if (quoteFullKey) {
      setQuoteStatusState({ key: quoteFullKey, status: "error", error });
    }
  };

  return {
    termSlabs,
    termSlabStatus,
    retryTermSlabs: () => setTermSlabRetry((value) => value + 1),
    termSlab,
    setTermSlab,
    selectedTermSlab,
    validTermSlab,
    termTenure,
    setTermTenure,
    termUnit,
    setTermUnit,
    quoteKey,
    activeQuote,
    quoteResult,
    setQuoteResult,
    quoteStatus,
    setQuoteStatus,
    quoteError,
    setQuoteError,
    retryQuote: () => {
      setQuoteResult(null);
      setQuoteStatusState({ key: "", status: "ready", error: "" });
      setTermSlabRetry((value) => value + 1);
      setQuoteRetry((value) => value + 1);
    },
    sbAccountOptions,
    sbAccountsLoading,
    fundingAccounts,
    fundingLoading,
    fundingError,
  };
}
