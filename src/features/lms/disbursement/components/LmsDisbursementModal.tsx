"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Calculator,
  CheckCircle2,
  DollarSign,
  RotateCw,
  Wallet,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { loanFeeStage } from "@/features/los/utils/loan-fees";
import { Alert } from "@/components/ui/Alert";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { DateField, SelectField, TextField } from "@/components/ui/Form";
import { useBusinessDay } from "@/features/auth/hooks/useBusinessDay";
import { fetchLoanAccountDetail } from "@/features/lms/loan-book/services/loan-book-client";
import type { LoanAccountDetail } from "@/features/lms/loan-book/types/loan-book.types";
import { fetchLoanAccounts } from "@/features/lms/loan-accounts/services/loan-account-client";
import type { LoanAccount } from "@/features/lms/loan-accounts/types/loan-account.types";
import { fetchLoanApplicationDetail } from "@/features/los/services/los-client";
import { maskAccountNumber } from "@/features/los/applications/utils/loan-calculations";
import type { LoanApplicationDetail } from "@/features/los/types/los.types";
import {
  OPT_PAYMENT_MODE,
  PAY_MODE_BANK_TRANSFER,
  PAY_MODE_CASH,
  PAY_MODE_SB_ACCOUNT,
} from "@/features/los/los-disbursement.constants";
import { fetchApplOptions } from "@/features/master/appl-options";
import {
  fetchDisbursementPreview,
  fetchDisbursements,
  isDisbursementClientError,
  submitDisbursementAdd,
} from "../services/disbursement-client";
import type {
  LoanDisbursementAddResult,
  LoanDisbursementPreviewResult,
  LoanDisbursementRow,
} from "../types/disbursement.types";
import {
  filterSupportedDisbursementModes,
  getDisbursementChargeRowKey,
  reconcileDisbursementPreview,
  previewSavingsDestinations,
  disbursementReviewSnapshot,
  toPaise,
  validateDisbursementDateBounds,
} from "../utils/disbursement-reconciliation";

type LmsDisbursementModalProps = {
  open: boolean;
  initialLoanAccountId?: number | null;
  onClose: () => void;
  onSuccess: (result: LoanDisbursementAddResult, loanAccountId: number) => void;
};

export function LmsDisbursementModal({
  open,
  initialLoanAccountId = null,
  onClose,
  onSuccess,
}: LmsDisbursementModalProps) {
  const t = useTranslations("loanModule.screens.disbursement");
  const tContract = useTranslations("disbursementContractUpdate");
  const tCommon = useTranslations("common");
  const tDefaults = useTranslations("disbursementDefaults");
  const format = useFormatter();
  const { businessDate } = useBusinessDay();

  const [accounts, setAccounts] = useState<LoanAccount[]>([]);
  const [loadingAccounts, setLoadingAccounts] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState("");
  const [accountDetail, setAccountDetail] = useState<LoanAccountDetail | null>(null);
  const [appDetail, setAppDetail] = useState<LoanApplicationDetail | null>(null);
  const [loadingContext, setLoadingContext] = useState(false);

  const [disbursementDate, setDisbursementDate] = useState(businessDate);
  const prevBusinessDateRef = useRef(businessDate);

  useEffect(() => {
    const prev = prevBusinessDateRef.current;
    if (prev === businessDate) return;
    prevBusinessDateRef.current = businessDate;
    setDisbursementDate((current) => (current === prev ? businessDate : current));
  }, [businessDate]);

  const [grossAmount, setGrossAmount] = useState("");
  const [otherDeduction, setOtherDeduction] = useState("0");
  const [paymentModeCd, setPaymentModeCd] = useState(String(PAY_MODE_CASH));
  const [paymentModes, setPaymentModes] = useState<{ value: string; label: string }[]>([]);
  const [referenceNo, setReferenceNo] = useState("");
  const [sbAccountId, setSbAccountId] = useState("");
  const [savingsRoute, setSavingsRoute] = useState<1 | 2 | null>(null);
  const initializedAccountRef = useRef<number | null>(null);
  const paymentTouchedRef = useRef(false);
  const [isFinal, setIsFinal] = useState(false);
  const [confirmEarlyFinal, setConfirmEarlyFinal] = useState(false);
  const [remarks, setRemarks] = useState("");

  const [preview, setPreview] = useState<LoanDisbursementPreviewResult | null>(null);
  const trancheFees = preview?.charges.filter((fee) => loanFeeStage(fee.deduct_during_cd) === "disbursement") ?? [];
  const [previewSignature, setPreviewSignature] = useState("");
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [uncertainSubmission, setUncertainSubmission] = useState(false);
  const [recoveryRows, setRecoveryRows] = useState<LoanDisbursementRow[] | null>(null);
  const [submitError, setSubmitError] = useToastText();
  const submitPendingRef = useRef(false);

  const money = useCallback(
    (val: number | null | undefined) => {
      if (val == null || !Number.isFinite(val)) return t("detail.dash");
      return format.number(val, { style: "currency", currency: "INR" });
    },
    [format, t],
  );

  const selectedAccount = useMemo(
    () =>
      accounts.find((acc) => String(acc.loanAccountId) === selectedAccountId) ?? null,
    [accounts, selectedAccountId],
  );

  const currentSignature = useMemo(() => {
    if (!selectedAccountId) return "";
    return JSON.stringify({
      accountId: selectedAccountId,
      grossAmount: grossAmount.trim(),
      otherDeduction: otherDeduction.trim() || "0",
    });
  }, [grossAmount, otherDeduction, selectedAccountId]);

  const previewIsCurrent =
    Boolean(preview) && Boolean(currentSignature) && previewSignature === currentSignature;

  const reconciliation = useMemo(
    () =>
      preview
        ? reconcileDisbursementPreview(preview, {
            loanAccountId: Number(selectedAccountId) || undefined,
            grossAmount: grossAmount ? Number(grossAmount) : undefined,
            otherDeduction: otherDeduction ? Number(otherDeduction) : 0,
          })
        : null,
    [grossAmount, otherDeduction, preview, selectedAccountId],
  );

  const resetForm = useCallback(() => {
    setSelectedAccountId(
      initialLoanAccountId && initialLoanAccountId > 0
        ? String(initialLoanAccountId)
        : "",
    );
    setAccountDetail(null);
    setAppDetail(null);
    setDisbursementDate(businessDate);
    setGrossAmount("");
    setOtherDeduction("0");
    setPaymentModeCd(String(PAY_MODE_CASH));
    setReferenceNo("");
    setSbAccountId("");
    setSavingsRoute(null);
    initializedAccountRef.current = null;
    paymentTouchedRef.current = false;
    setIsFinal(false);
    setConfirmEarlyFinal(false);
    setRemarks("");
    setPreview(null);
    setPreviewSignature("");
    setPreviewError(null);
    setSubmitError(null);
    setUncertainSubmission(false);
  }, [businessDate, initialLoanAccountId, setSubmitError]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      resetForm();
      setLoadingAccounts(true);
      void Promise.all([
        fetchLoanAccounts({ page: 1, perPage: 100, statusCd: 1 }, controller.signal),
        fetchApplOptions(OPT_PAYMENT_MODE, false, controller.signal),
      ])
        .then(([accountResult, modes]) => {
          if (controller.signal.aborted) return;
          const eligible = accountResult.items.filter(
            (acc) => (acc.undisbursedAmount ?? 0) > 0,
          );
          const list = eligible.length > 0 ? eligible : accountResult.items;
          setAccounts(list);
          if (
            initialLoanAccountId &&
            !list.some((a) => a.loanAccountId === initialLoanAccountId)
          ) {
            void fetchLoanAccounts(
              { loanAccountId: initialLoanAccountId, page: 1, perPage: 1 },
              controller.signal,
            )
              .then((exactRes) => {
                if (!controller.signal.aborted && exactRes.items[0]) {
                  setAccounts((prev) =>
                    prev.some((a) => a.loanAccountId === exactRes.items[0].loanAccountId)
                      ? prev
                      : [exactRes.items[0], ...prev],
                  );
                }
              })
              .catch(() => {});
          }
          setPaymentModes(
            filterSupportedDisbursementModes(
              modes.map((option) => ({
                value: String(option.optCode),
                label: option.optDescription,
              })),
            ),
          );
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setAccounts([]);
          setPaymentModes([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoadingAccounts(false);
        });
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [initialLoanAccountId, open, resetForm]);

  // Load loan context for display; payout defaults come from the preview.
  useEffect(() => {
    const accId = Number(selectedAccountId);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      if (!open || !accId) {
        setAccountDetail(null);
        setAppDetail(null);
        return;
      }
      setLoadingContext(true);

      const appId = selectedAccount?.applicationId;
      void Promise.all([
        fetchLoanAccountDetail(accId, undefined, controller.signal).catch(() => null),
        appId
          ? fetchLoanApplicationDetail(appId, controller.signal).catch(() => null)
          : Promise.resolve(null),
      ])
        .then(([accDet, appDet]) => {
          if (controller.signal.aborted) return;
          setAccountDetail(accDet);
          setAppDetail(appDet);

        })
        .finally(() => {
          if (!controller.signal.aborted) setLoadingContext(false);
        });
    }, 0);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [open, selectedAccount?.applicationId, selectedAccountId]);

  const runPreview = useCallback(
    async (signal: AbortSignal, expectedSig: string) => {
      const accId = Number(selectedAccountId);
      if (!accId) {
        setPreview(null);
        setPreviewSignature("");
        return;
      }
      setLoadingPreview(true);
      setPreviewError(null);
      try {
        const res = await fetchDisbursementPreview(
          {
            loan_account_id: accId,
            gross_amount: grossAmount ? Number(grossAmount) : undefined,
            other_deduction: otherDeduction ? Number(otherDeduction) : 0,
          },
          signal,
        );
        if (signal.aborted) return;
        if (res.loan_account_id !== accId) throw new Error(t("modal.previewError"));

        if (initializedAccountRef.current !== accId) {
          initializedAccountRef.current = accId;
          if (!paymentTouchedRef.current) {
            const defaultMode = res.default_payment_mode_cd;
            setPaymentModeCd(String(defaultMode === 4 || defaultMode === 3 || defaultMode === 1 ? defaultMode : PAY_MODE_CASH));
          }
          const route = res.default_savings_route_cd === 1 ? 1 : 2;
          setSavingsRoute(route);
          const defaultAccount = res.default_sb_account_id;
          const eligibleDefault = previewSavingsDestinations(res).some((account) => account.sb_account_id === defaultAccount && account.savings_route_cd === route);
          setSbAccountId(defaultAccount != null && eligibleDefault ? String(defaultAccount) : "");
        }

        const appliedGross = grossAmount.trim()
          ? grossAmount.trim()
          : String(res.gross_amount ?? res.undisbursed_amount ?? "");
        const resolvedSig = JSON.stringify({
          accountId: String(accId),
          grossAmount: appliedGross,
          otherDeduction: otherDeduction.trim() || "0",
        });

        setPreview(res);
        setPreviewSignature(resolvedSig || expectedSig);
        if (!grossAmount.trim() && res.undisbursed_amount) {
          setGrossAmount(String(res.undisbursed_amount));
        }
        if (res.will_be_final) {
          setIsFinal(true);
          setConfirmEarlyFinal(false);
        }
      } catch (err: unknown) {
        if (signal.aborted) return;
        setPreviewError(
          isDisbursementClientError(err)
            ? err.message
            : err instanceof Error
              ? err.message
              : t("modal.previewError"),
        );
        setPreview(null);
        setPreviewSignature("");
      } finally {
        if (!signal.aborted) setLoadingPreview(false);
      }
    },
    [grossAmount, otherDeduction, selectedAccountId, t],
  );

  // Cancel previous preview, clear stale state, and debounce fresh request on any input change
  useEffect(() => {
    if (!open || !selectedAccountId) return;
    const controller = new AbortController();
    const sigSnapshot = currentSignature;

    const timer = setTimeout(() => {
      setPreview(null);
      setPreviewSignature("");
      setPreviewError(null);
      void runPreview(controller.signal, sigSnapshot);
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [currentSignature, open, runPreview, selectedAccountId]);

  useEffect(() => {
    if (!preview || !previewIsCurrent || !savingsRoute) return;
    setSbAccountId((current) => current && !previewSavingsDestinations(preview).some((account) => String(account.sb_account_id) === current && account.savings_route_cd === savingsRoute) ? "" : current);
  }, [preview, previewIsCurrent, savingsRoute]);

  const previousTrancheDate = useMemo(() => {
    const disbs = accountDetail?.disbursements ?? [];
    if (disbs.length === 0) return null;
    return disbs[disbs.length - 1]?.disbursement_date ?? null;
  }, [accountDetail?.disbursements]);

  const dateValidationIssue = useMemo(
    () =>
      validateDisbursementDateBounds({
        disbursementDateIso: disbursementDate,
        businessDateIso: businessDate,
        loanDate: accountDetail?.loan_date ?? selectedAccount?.loanDate ?? null,
        previousTrancheDate,
      }),
    [
      accountDetail?.loan_date,
      businessDate,
      disbursementDate,
      previousTrancheDate,
      selectedAccount?.loanDate,
    ],
  );

  const isEarlyFinalTranche = useMemo(() => {
    if (!isFinal || !preview) return false;
    const enteredGross = Number(grossAmount);
    if (!Number.isFinite(enteredGross) || enteredGross <= 0) return false;
    return toPaise(enteredGross) < toPaise(preview.undisbursed_amount);
  }, [grossAmount, isFinal, preview]);

  const handleReconcileUncertain = async () => {
    const accId = Number(selectedAccountId);
    if (!accId) {
      setUncertainSubmission(false);
      return;
    }
    setLoadingPreview(true);
    setSubmitError(null);
    try {
      const [history] = await Promise.all([
        fetchDisbursements({ loan_account_id: accId, page: 1, per_page: 200 }),
        fetchLoanAccountDetail(accId).then((det) => setAccountDetail(det)),
      ]);
      if (history.total > history.items.length) throw new Error(tContract("historyIncomplete"));
      const freshPreview = await fetchDisbursementPreview({
        loan_account_id: accId,
        gross_amount: grossAmount ? Number(grossAmount) : undefined,
        other_deduction: otherDeduction ? Number(otherDeduction) : 0,
      });
      setPreview(freshPreview);
      setPreviewSignature(currentSignature);
      setRecoveryRows(history.items);
    } catch (err) {
      setSubmitError(
        isDisbursementClientError(err)
          ? err.message
          : err instanceof Error ? err.message : t("modal.previewError"),
      );
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitPendingRef.current || uncertainSubmission) return;
    setSubmitError(null);

    const accountId = Number(selectedAccountId);
    if (!accountId) {
      setSubmitError(t("modal.errors.accountRequired"));
      return;
    }

    if (dateValidationIssue) {
      setSubmitError(t(`modal.errors.date_${dateValidationIssue}`));
      return;
    }

    const gross = Number(grossAmount);
    const otherDed = otherDeduction ? Number(otherDeduction) : 0;
    if (!Number.isFinite(gross) || gross <= 0) {
      setSubmitError(t("modal.errors.grossRequired"));
      return;
    }
    if (!Number.isFinite(otherDed) || otherDed < 0) {
      setSubmitError(t("modal.errors.otherDeductionInvalid"));
      return;
    }

    const mode = Number(paymentModeCd);
    if (
      mode !== PAY_MODE_CASH &&
      mode !== PAY_MODE_BANK_TRANSFER &&
      mode !== PAY_MODE_SB_ACCOUNT
    ) {
      setSubmitError(t("modal.errors.unsupportedMode"));
      return;
    }
    if (paymentModes.length > 0 && !paymentModes.some((option) => option.value === paymentModeCd)) {
      setSubmitError(t("modal.errors.unsupportedMode"));
      return;
    }
    if (mode === PAY_MODE_BANK_TRANSFER) {
      const ref = referenceNo.trim();
      if (!ref) {
        setSubmitError(t("modal.errors.referenceRequired"));
        return;
      }
      if (ref.length > 20) {
        setSubmitError(t("modal.errors.referenceMaxLen"));
        return;
      }
    }
    if (mode === PAY_MODE_SB_ACCOUNT && !sbAccountId.trim()) {
      setSubmitError(t("modal.errors.sbRequired"));
      return;
    }
    if (mode === PAY_MODE_SB_ACCOUNT && !previewSavingsDestinations(preview).some((account) => String(account.sb_account_id) === sbAccountId && account.savings_route_cd === savingsRoute)) {
      setSubmitError(tDefaults("destinationChanged"));
      return;
    }
    if (remarks.trim().length > 200) {
      setSubmitError(t("modal.errors.remarksTooLong"));
      return;
    }
    if (isEarlyFinalTranche && !confirmEarlyFinal) {
      setSubmitError(t("modal.errors.earlyFinalConfirmRequired"));
      return;
    }

    submitPendingRef.current = true;
    setSubmitting(true);
    let dispatched = false;
    try {
      // Mandatory fresh preview revalidation immediately before mutation
      const latestPreview = await fetchDisbursementPreview({
        loan_account_id: accountId,
        gross_amount: gross,
        other_deduction: otherDed,
      });
      setPreview(latestPreview);
      setPreviewSignature(currentSignature);

      if (latestPreview.pending_disbursements > 0) {
        setSubmitError(t("modal.errors.pendingExists"));
        return;
      }
      if (latestPreview.net_amount <= 0) {
        setSubmitError(t("modal.errors.netInvalid"));
        return;
      }
      const check = reconcileDisbursementPreview(latestPreview, {
        loanAccountId: accountId,
        grossAmount: gross,
        otherDeduction: otherDed,
      });
      if (!check.ok) {
        setSubmitError(check.errors.join(" "));
        return;
      }
      if (mode === PAY_MODE_SB_ACCOUNT && !previewSavingsDestinations(latestPreview).some((account) => String(account.sb_account_id) === sbAccountId && account.savings_route_cd === savingsRoute)) {
        setSbAccountId("");
        setSubmitError(tDefaults("destinationChanged"));
        return;
      }
      if (!preview || !previewIsCurrent || disbursementReviewSnapshot(preview) !== disbursementReviewSnapshot(latestPreview)) {
        setSubmitError(tContract("previewChanged"));
        return;
      }

      dispatched = true;
      const res = await submitDisbursementAdd({
        loan_account_id: accountId,
        disbursement_date: disbursementDate || undefined,
        gross_amount: gross,
        other_deduction: otherDed,
        payment_mode_cd: mode,
        reference_no:
          mode === PAY_MODE_BANK_TRANSFER ? referenceNo.trim() : undefined,
        sb_account_id:
          mode === PAY_MODE_SB_ACCOUNT ? Number(sbAccountId) : undefined,
        is_final: isFinal,
        remarks: remarks.trim() || undefined,
      });

      onSuccess(res, accountId);
      onClose();
    } catch (err: unknown) {
      if (
        dispatched && (!isDisbursementClientError(err) || err.code === "TIMEOUT" || err.code === "NETWORK" || err.status === 0 || err.status === 408 || err.status >= 500)
      ) {
        // Do NOT auto-retry an uncertain financial mutation
        setUncertainSubmission(true);
        setRecoveryRows(null);
        setSubmitError(t("modal.errors.uncertainTimeout"));
      } else {
        setSubmitError(
          isDisbursementClientError(err)
            ? err.message
            : err instanceof Error
              ? err.message
              : t("modal.errors.submitFailed"),
        );
      }
    } finally {
      submitPendingRef.current = false;
      setSubmitting(false);
    }
  };

  const accountOptions = accounts.map((acc) => ({
    value: String(acc.loanAccountId),
    label: t("modal.accountOption", {
      account: acc.refAccountNo || String(acc.loanAccountNo),
      borrower: acc.primaryName,
      remaining: money(acc.undisbursedAmount),
    }),
  }));

  const hasPendingDisbursement = (preview?.pending_disbursements ?? 0) > 0;
  const mode = Number(paymentModeCd);
  const destinations = previewSavingsDestinations(preview);
  const sbAccounts = destinations.filter((account) => account.savings_route_cd === savingsRoute).map((account) => ({ value: String(account.sb_account_id), label: [account.account_no, account.holder_name, account.scheme_name].filter(Boolean).join(" · ") }));
  const hasValidSavingsAccount = sbAccounts.some((account) => account.value === sbAccountId);
  const showSavingsRoute = Boolean(accountDetail?.batch_id || appDetail?.batch_id) || (destinations.some((account) => account.savings_route_cd === 1) && destinations.some((account) => account.savings_route_cd === 2));
  const paymentModeAvailable = paymentModes.length === 0 || paymentModes.some((option) => option.value === paymentModeCd);
  const saveDisabled =
    submitting ||
    uncertainSubmission ||
    loadingPreview ||
    !selectedAccountId ||
    !previewIsCurrent ||
    !reconciliation?.ok ||
    !paymentModeAvailable ||
    (mode === PAY_MODE_SB_ACCOUNT && !hasValidSavingsAccount) ||
    hasPendingDisbursement ||
    (preview?.net_amount ?? 0) <= 0 ||
    dateValidationIssue !== null ||
    (isEarlyFinalTranche && !confirmEarlyFinal);

  return (
    <Modal
      open={open}
      title={t("modal.title")}
      subtitle={t("modal.subtitle")}
      size="xl"
      confirmOnSave={false}
      onClose={() => {
        if (!submitPendingRef.current && !uncertainSubmission) onClose();
      }}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-muted">
            {preview ? (
              <span>
                {t("modal.netLabel")}{" "}
                <strong className="text-sm font-black text-teal-700 dark:text-teal-300">
                  {money(preview.net_amount)}
                </strong>
              </span>
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={onClose} disabled={submitting || uncertainSubmission}>
              {tCommon("cancel")}
            </Button>
            <Button
              onClick={handleSubmit}
              icon={CheckCircle2}
              loading={submitting}
              disabled={saveDisabled}
            >
              {t("modal.confirm")}
            </Button>
          </div>
        </div>
      }
    >
      <form autoComplete="off" onSubmit={handleSubmit} className="space-y-4">
        <PageToast message={submitError} tone="error" />

        {uncertainSubmission ? (
          <Alert tone="warning">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{t("modal.errors.uncertainTimeout")}</span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                icon={RotateCw}
                onClick={() => void handleReconcileUncertain()}
              >
                {t("modal.reconcileAction")}
              </Button>
            </div>
            {recoveryRows ? <div className="mt-3 space-y-2 text-sm"><p>{tContract("historyReview")}</p>{recoveryRows.length ? <ul className="list-inside list-disc">{recoveryRows.map((row) => <li key={row.disbursement_id}>{row.disbursement_no} · {row.disbursement_date} · {money(row.gross_amount)} · {row.approval_status}</li>)}</ul> : <p>{tContract("historyEmpty")}</p>}<Button type="button" size="sm" variant="secondary" onClick={() => { if (window.confirm(tContract("confirmReview"))) { setUncertainSubmission(false); setRecoveryRows(null); } }}>{tContract("reviewed")}</Button></div> : null}
          </Alert>
        ) : null}

        {hasPendingDisbursement ? (
          <Alert tone="warning">{t("modal.pendingWarning")}</Alert>
        ) : null}

        {preview && reconciliation && !reconciliation.ok ? (
          <Alert tone="error">{reconciliation.errors.join(" ")}</Alert>
        ) : null}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* LEFT COLUMN: Borrower, Sanctioned Account & Disbursement Entry */}
          <div className="space-y-4 lg:col-span-7">
            <section className="space-y-3 rounded-xl border border-border bg-surface-muted/40 p-4">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                  <DollarSign className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                  {t("modal.stepAccount")}
                </span>
                {loadingContext ? (
                  <span className="text-[11px] text-muted">{t("modal.loadingAccounts")}</span>
                ) : null}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <SelectField
                  label={t("modal.loanAccount")}
                  value={selectedAccountId}
                  required
                  disabled={uncertainSubmission || submitting}
                  options={[
                    {
                      value: "",
                      label: loadingAccounts
                        ? t("modal.loadingAccounts")
                        : t("modal.loanAccountPlaceholder"),
                    },
                    ...accountOptions,
                  ]}
                  onChange={(val) => {
                    setSelectedAccountId(val);
                    initializedAccountRef.current = null;
                    paymentTouchedRef.current = false;
                    setSavingsRoute(null);
                    setPaymentModeCd(String(PAY_MODE_CASH));
                    setGrossAmount("");
                    setSbAccountId("");
                    setReferenceNo("");
                    setConfirmEarlyFinal(false);
                    setPreview(null);
                    setPreviewSignature("");
                  }}
                />
                <DateField
                  label={t("modal.disbursementDate")}
                  value={disbursementDate}
                  error={
                    dateValidationIssue
                      ? t(`modal.errors.date_${dateValidationIssue}`)
                      : undefined
                  }
                  onChange={setDisbursementDate}
                />
              </div>

              {selectedAccount || accountDetail ? (
                <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-surface p-3 text-xs sm:grid-cols-3">
                  <div>
                    <span className="block text-[10px] uppercase text-muted">
                      {t("detail.borrower")}
                    </span>
                    <span className="font-semibold text-foreground">
                      {accountDetail?.member_name ?? selectedAccount?.primaryName}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase text-muted">
                      {t("detail.application")}
                    </span>
                    <span className="font-mono text-foreground">
                      {accountDetail?.application_no ?? selectedAccount?.applicationNo}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase text-muted">
                      {t("modal.schemePurpose")}
                    </span>
                    <span className="text-foreground">
                      {accountDetail?.scheme_name ?? selectedAccount?.schemeName}
                      {appDetail?.purpose ? ` · ${appDetail.purpose}` : ""}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase text-muted">
                      {t("modal.roiTenure")}
                    </span>
                    <span className="text-foreground">
                      {accountDetail?.interest_rate ?? selectedAccount?.interestRate}% ·{" "}
                      {accountDetail?.tenure ?? selectedAccount?.applTenure}{" "}
                      {selectedAccount?.repayDurationDesc ?? ""}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase text-muted">
                      {t("modal.installmentLabel")}
                    </span>
                    <span className="font-semibold text-foreground">
                      {money(accountDetail?.installment_amount)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase text-muted">
                      {t("detail.branch")}
                    </span>
                    <span className="text-foreground">
                      {accountDetail?.branch_name ?? selectedAccount?.branchName}
                      {accountDetail?.group_name ? ` · ${accountDetail.group_name}` : ""}
                      {appDetail?.batch_id != null ? ` (Batch #${appDetail.batch_id})` : ""}
                    </span>
                  </div>
                </div>
              ) : null}

              {!loadingAccounts && accounts.length === 0 ? (
                <Alert tone="warning">{t("modal.noAccounts")}</Alert>
              ) : null}
            </section>

            {selectedAccountId ? (
              <section className="space-y-3 rounded-xl border border-border bg-surface p-4 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                    <Calculator className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                    {t("modal.stepAmount")}
                  </span>
                  {loadingPreview ? (
                    <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                      {t("modal.calculating")}
                    </span>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <TextField
                    label={t("modal.grossAmount")}
                    value={grossAmount}
                    required
                    restrict="decimal"
                    placeholder="0.00"
                    onChange={(val) => {
                      setGrossAmount(val);
                      setConfirmEarlyFinal(false);
                    }}
                  />
                  <TextField
                    label={t("modal.otherDeduction")}
                    value={otherDeduction}
                    restrict="decimal"
                    placeholder="0.00"
                    onChange={setOtherDeduction}
                  />
                  <div className="flex items-center pt-5">
                    <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-foreground">
                      <input
                        autoComplete="off"
                        type="checkbox"
                        checked={isFinal}
                        onChange={(e) => {
                          setIsFinal(e.target.checked);
                          setConfirmEarlyFinal(false);
                        }}
                        className="h-4 w-4 rounded border-border text-teal-600 focus:ring-teal-500"
                      />
                      {t("modal.finalTranche")}
                    </label>
                  </div>
                </div>

                {preview?.will_be_final ? (
                  <div className="flex items-start gap-2 rounded-lg border border-teal-200 bg-teal-50 px-3 py-2 text-xs text-teal-900 dark:border-teal-800/60 dark:bg-teal-950/30 dark:text-teal-200">
                    <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {t("modal.finalHint")}
                  </div>
                ) : null}

                {isEarlyFinalTranche ? (
                  <div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                    <p>{t("modal.earlyFinalWarning")}</p>
                    <label className="flex cursor-pointer items-center gap-2 font-semibold">
                      <input
                        type="checkbox"
                        checked={confirmEarlyFinal}
                        onChange={(e) => setConfirmEarlyFinal(e.target.checked)}
                        className="h-4 w-4 rounded border-amber-500 text-amber-600"
                      />
                      {t("modal.earlyFinalConfirm")}
                    </label>
                  </div>
                ) : null}
              </section>
            ) : null}

            <section className="space-y-3 rounded-xl border border-border bg-surface-muted/40 p-4">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-foreground">
                <Wallet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                {t("modal.stepPayment")}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <SelectField
                  label={t("modal.paymentMode")}
                  value={paymentModeCd}
                  required
                  disabled={submitting || uncertainSubmission}
                  options={
                    paymentModes.length > 0
                      ? [...(!paymentModeAvailable ? [{ value: paymentModeCd, label: t("modal.errors.unsupportedMode"), disabled: true }] : []), ...paymentModes]
                      : [
                          { value: "1", label: t("modal.modes.cash") },
                          { value: "3", label: t("modal.modes.transfer") },
                          { value: "4", label: t("modal.modes.sb") },
                        ]
                  }
                  onChange={(val) => {
                    paymentTouchedRef.current = true;
                    setPaymentModeCd(val);
                    setReferenceNo("");
                  }}
                />

                {mode === PAY_MODE_BANK_TRANSFER ? (
                  <TextField
                    label={t("modal.referenceNo")}
                    value={referenceNo}
                    required
                    maxLength={20}
                    placeholder={t("modal.referenceNoPlaceholder")}
                    onChange={setReferenceNo}
                  />
                ) : null}

                {mode === PAY_MODE_SB_ACCOUNT ? (
                  <>
                  {showSavingsRoute ? <SelectField label={tDefaults("route")} value={savingsRoute == null ? "" : String(savingsRoute)} required clearable={false} disabled={submitting || uncertainSubmission} options={[{ value: "1", label: tDefaults("group") }, { value: "2", label: tDefaults("member") }]} onChange={(value) => { setSavingsRoute(value === "1" ? 1 : 2); setSbAccountId(""); }} /> : null}
                  <SelectField
                    label={t("modal.sbAccount")}
                    value={sbAccountId}
                    required
                    placeholder={
                      loadingPreview
                        ? t("modal.loadingSb")
                        : t("modal.sbAccountPlaceholder")
                    }
                    options={[
                      {
                        value: "",
                        label: loadingPreview
                          ? t("modal.loadingSb")
                          : t("modal.sbAccountPlaceholder"),
                      },
                      ...sbAccounts,
                    ]}
                    disabled={submitting || uncertainSubmission || loadingPreview || !previewIsCurrent || sbAccounts.length === 0}
                    onChange={setSbAccountId}
                  />
                  </>
                ) : null}
              </div>

              {!paymentModeAvailable ? <Alert tone="warning">{t("modal.errors.unsupportedMode")}</Alert> : null}

              {mode === PAY_MODE_BANK_TRANSFER &&
              (appDetail?.bank_account_no || appDetail?.ifsc_code || appDetail?.bank_name) ? (
                <div className="rounded-lg border border-border bg-surface p-2.5 text-xs">
                  <span className="block font-semibold text-foreground">
                    {t("modal.beneficiaryDestination")}
                  </span>
                  <span className="font-mono text-muted">
                    {[
                      appDetail.bank_name,
                      appDetail.bank_account_no
                        ? maskAccountNumber(appDetail.bank_account_no)
                        : null,
                      appDetail.ifsc_code,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
              ) : null}

              {mode === PAY_MODE_SB_ACCOUNT &&
              !loadingPreview && previewIsCurrent &&
              selectedAccountId &&
              sbAccounts.length === 0 ? (
                <Alert tone="warning">{t("modal.noSbAccounts")}</Alert>
              ) : null}

              {mode === PAY_MODE_CASH ? (
                <p className="text-xs text-muted">{t("modal.cashHint")}</p>
              ) : null}

              <TextField
                label={t("modal.remarks")}
                value={remarks}
                maxLength={200}
                placeholder={t("modal.remarksPlaceholder")}
                onChange={setRemarks}
              />
            </section>
          </div>

          {/* RIGHT COLUMN: Authoritative Server Preview & Deduction Breakdown */}
          <div className="space-y-4 lg:col-span-5">
            <section className="space-y-3 rounded-xl border border-border bg-surface p-4 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t("modal.summaryTitle")}
                </h4>
                {previewIsCurrent && reconciliation?.ok ? (
                  <Badge tone="success">{t("modal.previewVerified")}</Badge>
                ) : loadingPreview ? (
                  <Badge tone="info">{t("modal.calculating")}</Badge>
                ) : preview ? (
                  <Badge tone="warning">{t("modal.previewOutdated")}</Badge>
                ) : null}
              </div>

              {previewError ? <Alert tone="error">{previewError}</Alert> : null}

              {preview ? (
                <>
                  <div className="grid grid-cols-2 gap-2.5">
                    <Metric label={t("modal.sanctioned")} value={money(preview.loan_amount)} />
                    <Metric
                      label={t("modal.alreadyDisbursed")}
                      value={money(preview.disbursed_amount)}
                    />
                    <Metric
                      label={t("modal.undisbursed")}
                      value={money(preview.undisbursed_amount)}
                      tone="indigo"
                    />
                    <Metric
                      label={t("modal.netPayout")}
                      value={money(preview.net_amount)}
                      tone="teal"
                      emphasize
                    />
                  </div>
                  {preview.previously_collected_charges_total != null ? <div className="flex justify-between text-xs"><span className="text-muted">{tContract("previousFees")}</span><strong>{money(preview.previously_collected_charges_total)}</strong></div> : null}

                  <div className="space-y-1.5 rounded-lg border border-border bg-surface-muted/30 p-3 text-xs">
                    <div className="flex justify-between">
                      <span className="text-muted">{t("modal.grossAmount")}</span>
                      <span className="font-semibold text-foreground">
                        {money(preview.gross_amount)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">{t("modal.chargesLabel")}</span>
                      <span className="font-semibold text-rose-700 dark:text-rose-400">
                        -{money(preview.charge_deduction)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted">{t("modal.otherDeduction")}</span>
                      <span className="font-semibold text-rose-700 dark:text-rose-400">
                        -{money(preview.other_deduction)}
                      </span>
                    </div>
                    <div className="flex justify-between border-t border-border pt-1.5 font-bold">
                      <span className="text-foreground">{t("modal.netPayout")}</span>
                      <span className="text-teal-700 dark:text-teal-300">
                        {money(preview.net_amount)}
                      </span>
                    </div>
                    <div className="flex justify-between text-[11px] text-muted">
                      <span>{t("modal.remainingPrincipal")}</span>
                      <span>
                        {money(
                          Math.max(0, preview.undisbursed_amount - preview.gross_amount),
                        )}
                      </span>
                    </div>
                  </div>

                  {trancheFees.length > 0 ? (
                    <div className="overflow-hidden rounded-lg border border-border">
                      <div className="flex justify-between bg-surface-muted px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-foreground">
                        <span>{t("modal.chargesTitle")}</span>
                        <span>
                          {t("modal.chargesTotal", {
                            amount: money(preview.charge_deduction),
                          })}
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-border text-xs">
                          <thead className="bg-surface-muted/50 text-[11px] font-semibold text-muted">
                            <tr>
                              <th className="px-2.5 py-1.5 text-start">
                                {t("modal.chargeName")}
                              </th>
                              <th className="px-2.5 py-1.5 text-end">
                                {t("modal.chargeFee")}
                              </th>
                              <th className="px-2.5 py-1.5 text-end">
                                {t("modal.chargeTax")}
                              </th>
                              <th className="px-2.5 py-1.5 text-end">{tContract("waiver")}</th>
                              <th className="px-2.5 py-1.5 text-end">
                                {t("modal.chargeNet")}
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border bg-surface">
                            {trancheFees.map((ch, idx) => (
                              <tr key={getDisbursementChargeRowKey(ch, idx)}>
                                <td className="px-2.5 py-1.5 font-medium text-foreground">
                                  {ch.charge_name}
                                  <span className="block text-[10px] text-muted">
                                    {ch.deduct_during || `Stage ${ch.deduct_during_cd}`} ·{" "}
                                    {ch.source}
                                    {ch.member_id != null ? ` · ${tContract("member")} #${ch.member_id}` : ""}
                                    {ch.slab_id != null ? ` · ${tContract("slab")} #${ch.slab_id}` : ""}
                                  </span>
                                </td>
                                <td className="px-2.5 py-1.5 text-end text-muted">
                                  {money(ch.charge_amount)}
                                </td>
                                <td className="px-2.5 py-1.5 text-end text-muted">
                                  {money(ch.tax_amount)}
                                </td>
                                <td className="px-2.5 py-1.5 text-end text-muted">{money(ch.waived_amount)}</td>
                                <td className="px-2.5 py-1.5 text-end font-bold text-foreground">
                                  {money(ch.net_amount)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : null}
                </>
              ) : (
                <p className="py-6 text-center text-xs text-muted">
                  {selectedAccountId ? t("modal.calculating") : t("modal.selectAccountHint")}
                </p>
              )}
            </section>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function Metric({
  label,
  value,
  tone,
  emphasize,
}: {
  label: string;
  value: string;
  tone?: "indigo" | "teal";
  emphasize?: boolean;
}) {
  const wrap =
    tone === "teal"
      ? "border-teal-200 bg-teal-50 dark:border-teal-800/60 dark:bg-teal-950/30"
      : tone === "indigo"
        ? "border-indigo-200 bg-indigo-50/60 dark:border-indigo-800/60 dark:bg-indigo-950/30"
        : "border-border bg-surface-muted/40";
  const valueClass =
    tone === "teal"
      ? "text-teal-800 dark:text-teal-300"
      : tone === "indigo"
        ? "text-indigo-700 dark:text-indigo-300"
        : "text-foreground";
  return (
    <div className={`rounded-lg border p-2.5 ${wrap}`}>
      <span className="text-[10px] font-semibold uppercase text-muted">{label}</span>
      <p className={`${emphasize ? "text-base font-black" : "text-sm font-bold"} ${valueClass}`}>
        {value}
      </p>
    </div>
  );
}
