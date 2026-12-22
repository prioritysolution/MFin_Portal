"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchApplOptions } from "@/features/master/appl-options";
import { fetchDepositAccounts } from "@/features/deposits/savings/services/deposit-account-client";
import {
  CUST_TYPE_INDIVIDUAL,
  SAVINGS_DEPOSIT_TYPE,
  STATUS_ACTIVE,
} from "@/features/deposits/savings/deposit-account.constants";
import { isEligibleBorrowerSavingsAccount } from "@/features/lms/disbursement/utils/disbursement-reconciliation";
import type { DepositAccount } from "@/features/deposits/savings/types/deposit-account.types";
import {
  OPT_PAYMENT_MODE,
  PAY_MODE_BANK_TRANSFER,
  PAY_MODE_CASH,
  PAY_MODE_SB_ACCOUNT,
} from "../../los-disbursement.constants";
import type { DisbursementDraft } from "../schemas/loan-application.schema";

export type MemberRegisteredBankDetails = {
  beneficiaryName: string;
  bankName: string;
  bankBranch: string;
  bankAccountNo: string;
  ifscCode: string;
};

export type PaymentModeOption = {
  code: number;
  label: string;
};

const DEFAULT_FALLBACK_MODES: PaymentModeOption[] = [
  { code: PAY_MODE_CASH, label: "Cash" },
  { code: PAY_MODE_BANK_TRANSFER, label: "Bank Transfer / NEFT" },
  { code: PAY_MODE_SB_ACCOUNT, label: "S/B Account Transfer" },
];

/** Priority ordering requested: Cash (1), Bank Transfer (3), S/B Account (4), then Cheque (2), Adjustment (5). */
const MODE_PRIORITY_ORDER: Record<number, number> = {
  1: 1,
  3: 2,
  4: 3,
  2: 4,
  5: 5,
};

export function useLoanDisbursement(params: {
  memberId: number | null;
  isGroupMode: boolean;
  memberInstructions?: boolean;
  registeredBank: MemberRegisteredBankDetails | null;
  draft: DisbursementDraft;
  onChangeDraft: (updater: (prev: DisbursementDraft) => DisbursementDraft) => void;
}) {
  const { memberId, isGroupMode, memberInstructions = false, registeredBank, draft, onChangeDraft } = params;

  const [paymentModes, setPaymentModes] =
    useState<PaymentModeOption[]>(DEFAULT_FALLBACK_MODES);
  const [modesLoading, setModesLoading] = useState(true);

  const [sbFetchState, setSbFetchState] = useState<{
    key: string;
    accounts: DepositAccount[];
    error: string | null;
    unverified: boolean;
  } | null>(null);

  // Fetch Group 41 payment modes once
  useEffect(() => {
    if (memberInstructions) return;
    const controller = new AbortController();
    fetchApplOptions(OPT_PAYMENT_MODE)
      .then((opts) => {
        if (controller.signal.aborted) return;
        const mapped = opts
          .filter((o) => [PAY_MODE_CASH, PAY_MODE_BANK_TRANSFER, PAY_MODE_SB_ACCOUNT].includes(o.optCode))
          .map((o) => ({ code: o.optCode, label: o.optDescription }))
          .sort(
            (a, b) =>
              (MODE_PRIORITY_ORDER[a.code] ?? 99) -
              (MODE_PRIORITY_ORDER[b.code] ?? 99),
          );
        if (mapped.length > 0) setPaymentModes(mapped);
      })
      .catch(() => {
        // Retain safe fallback modes when appl-options is temporarily unreachable
      })
      .finally(() => {
        if (!controller.signal.aborted) setModesLoading(false);
      });
    return () => controller.abort();
  }, [memberInstructions]);

  // Load active non-closed savings accounts when Individual S/B mode is active
  const modeNum = Number(draft.paymentModeCd);
  const sbKey =
    !isGroupMode && (memberInstructions || modeNum === PAY_MODE_SB_ACCOUNT) && memberId
      ? `${memberId}:${memberInstructions ? "instructions" : modeNum}`
      : "";

  useEffect(() => {
    if (!sbKey || !memberId) return;

    const controller = new AbortController();

    const loadAccounts = async () => {
      const items: DepositAccount[] = [];
      let page = 1;
      while (true) {
        const result = await fetchDepositAccounts({ memberId, depositTypeCd: SAVINGS_DEPOSIT_TYPE, statusCd: STATUS_ACTIVE, isClosed: false, perPage: 50, page }, controller.signal);
        items.push(...result.items);
        if (!result.meta) {
          if (result.items.length >= 50) throw new Error("Savings account pagination is unavailable");
          break;
        }
        if (page >= result.meta.lastPage) break;
        page++;
      }
      return items;
    };
    loadAccounts()
      .then((items) => {
        if (controller.signal.aborted) return;
        const eligible = items.filter((acct) =>
          isEligibleBorrowerSavingsAccount(acct, memberId, CUST_TYPE_INDIVIDUAL),
        );
        const unverified = items.some((acct) => acct.custIdPrimary === memberId && (acct.applStatusCd == null || acct.operationalStatusCd == null || acct.closingDateVerified !== true || acct.hasSavingsDetail !== true));
        setSbFetchState({ key: sbKey, accounts: eligible, error: null, unverified });
        if (memberInstructions) return;

        // Auto-select ONLY when exactly one eligible account exists
        onChangeDraft((prev) => {
          if (Number(prev.paymentModeCd) !== PAY_MODE_SB_ACCOUNT) return prev;
          if (eligible.length === 1) {
            return { ...prev, sbAccountId: String(eligible[0]!.accountId) };
          }
          // Preserve currently selected account only if still in eligible list
          if (
            prev.sbAccountId &&
            eligible.some((a) => String(a.accountId) === prev.sbAccountId)
          ) {
            return prev;
          }
          return { ...prev, sbAccountId: "" };
        });
      })
      .catch((err: unknown) => {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setSbFetchState({
          key: sbKey,
          accounts: [],
          unverified: false,
          error:
            err instanceof Error
              ? err.message
              : "Could not load member savings accounts",
        });
      });

    return () => controller.abort();
  }, [sbKey, memberId, onChangeDraft, memberInstructions]);

  const sbLoading = Boolean(sbKey && sbFetchState?.key !== sbKey);
  const sbAccounts = sbKey && sbFetchState?.key === sbKey ? sbFetchState.accounts : [];
  const sbError = sbKey && sbFetchState?.key === sbKey ? sbFetchState.error : null;
  const sbUnverified = Boolean(sbKey && sbFetchState?.key === sbKey && sbFetchState.unverified);

  const applyRegisteredBankDetails = useCallback(() => {
    if (!registeredBank) return;
    onChangeDraft((prev) => ({
      ...prev,
      beneficiaryName: registeredBank.beneficiaryName,
      bankName: registeredBank.bankName,
      bankBranch: registeredBank.bankBranch,
      bankAccountNo: registeredBank.bankAccountNo,
      confirmAccountNo: registeredBank.bankAccountNo,
      ifscCode: registeredBank.ifscCode.toUpperCase(),
      autofilledFromMember: Boolean(
        registeredBank.bankAccountNo || registeredBank.ifscCode,
      ),
    }));
  }, [registeredBank, onChangeDraft]);

  const handleModeChange = useCallback(
    (nextMode: string) => {
      const nextNum = Number(nextMode);
      onChangeDraft((prev) => {
        const cleaned: DisbursementDraft = {
          paymentModeCd: nextMode,
          receiverName: nextNum === PAY_MODE_CASH ? prev.receiverName : "",
          payeeName: "",
          beneficiaryName: "",
          bankName: "",
          bankBranch: "",
          bankAccountNo: "",
          confirmAccountNo: "",
          ifscCode: "",
          sbAccountId: "",
          adjustmentRef: "",
          autofilledFromMember: false,
        };
        if (nextNum === PAY_MODE_BANK_TRANSFER && registeredBank && !isGroupMode) {
          return {
            ...cleaned,
            beneficiaryName: registeredBank.beneficiaryName,
            bankName: registeredBank.bankName,
            bankBranch: registeredBank.bankBranch,
            bankAccountNo: registeredBank.bankAccountNo,
            confirmAccountNo: registeredBank.bankAccountNo,
            ifscCode: registeredBank.ifscCode.toUpperCase(),
            autofilledFromMember: Boolean(
              registeredBank.bankAccountNo || registeredBank.ifscCode,
            ),
          };
        }
        return cleaned;
      });
    },
    [isGroupMode, onChangeDraft, registeredBank],
  );

  return {
    paymentModes,
    modesLoading,
    sbAccounts,
    sbLoading,
    sbError,
    sbUnverified,
    applyRegisteredBankDetails,
    handleModeChange,
  };
}
