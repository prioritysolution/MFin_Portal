"use client";

import { memo, useEffect, useRef, useState, type FormEvent } from "react";
import { Search, Send, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { CollapsibleCard } from "@/components/shared/CollapsibleCard";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { DateField, SelectField, TextField } from "@/components/ui/Form";
import { SAVINGS_DEPOSIT_TYPE } from "@/features/deposits/savings/deposit-account.constants";
import {
  STATUS_PENDING,
  STATUS_POSTED,
  TRANS_DEPOSIT,
  TRANS_WITHDRAWAL,
  TRANS_MODES,
  type DepositTransMode,
  type TransMode,
} from "../savings-transaction.constants";
import {
  addSavingsTransaction,
  isSavingsTransactionClientError,
} from "../services/savings-transaction-client";
import type { GroupCollectionType } from "../types/savings-group-collection.types";
import type {
  SavingsAccountBalance,
  SavingsCustomerAccount,
} from "../types/savings-transaction.types";
import {
  cents,
  moneyAmount,
  validateSavingsTransactionFields,
  type ValidationFailure,
} from "../utils/savings-transaction-rules";
import type { AccountLookupState } from "../hooks/useSavingsAccountSelection";
import { SavingsAccountDetails } from "./SavingsAccountDetails";

type Notice = { tone: "success" | "warning" | "error"; text: string };

type SavingsTransactionFormProps = {
  transactionType: GroupCollectionType;
  writesEnabled: boolean;
  today: string;
  selected: SavingsCustomerAccount | null;
  accountQuery: string;
  accountLookup: AccountLookupState;
  balance: SavingsAccountBalance | null;
  balanceError: boolean;
  postingVouchers: boolean;
  typeOptions: { value: string; label: string }[];
  depositModeOptions: { value: DepositTransMode; label: string }[];
  officers: { value: string; label: string }[];
  foId: string;
  money: (value: number | null) => string;
  onAccountInputChange: (next: string) => void;
  onClearAccount: () => void;
  onOpenPicker: (keyword?: string) => void;
  onDirectAccountLookup: () => Promise<void>;
  onPostVouchers: () => void;
  onRetryBalance: () => void;
  onOfficerChange: (value: string) => void;
  onFormError: (message: string | null) => void;
  onNotice: (notice: Notice | null) => void;
  onSubmitted: () => void;
};

export const SavingsTransactionForm = memo(function SavingsTransactionForm({
  transactionType,
  writesEnabled,
  today,
  selected,
  accountQuery,
  accountLookup,
  balance,
  balanceError,
  postingVouchers,
  typeOptions,
  depositModeOptions,
  officers,
  foId,
  money,
  onAccountInputChange,
  onClearAccount,
  onOpenPicker,
  onDirectAccountLookup,
  onPostVouchers,
  onRetryBalance,
  onOfficerChange,
  onFormError,
  onNotice,
  onSubmitted,
}: SavingsTransactionFormProps) {
  const t = useTranslations("deposits.savingsTransaction");
  const format = useFormatter();

  const transTypeCd = String(transactionType);
  const withdrawal = transactionType === TRANS_WITHDRAWAL;

  const [amount, setAmount] = useState("");
  const [userMode, setUserMode] = useState<TransMode>("CA");
  const [utrNo, setUtrNo] = useState("");
  const [utrError, setUtrError] = useState("");
  const [transDate, setTransDate] = useState(today);
  const [effectDate, setEffectDate] = useState(today);
  const [narration, setNarration] = useState("");
  const [remarks, setRemarks] = useState("");
  const [saving, setSaving] = useState(false);
  const submittingRef = useRef(false);
  const prevBusinessDateRef = useRef(today);

  useEffect(() => {
    const prev = prevBusinessDateRef.current;
    if (prev === today) return;
    prevBusinessDateRef.current = today;
    queueMicrotask(() => {
      setTransDate((current) => (current === prev ? today : current));
      setEffectDate((current) => (current === prev ? today : current));
    });
  }, [today]);

  const activeEntryModeOptions =
    withdrawal ? TRANS_MODES.map((value) => ({ value, label: t(`modes.${value}`) })) : depositModeOptions;
  const mode: TransMode = activeEntryModeOptions.some((option) => option.value === userMode)
    ? userMode
    : (activeEntryModeOptions[0]?.value ?? "CA");

  const currentBalance = balance?.currentBalance ?? selected?.currentBalance ?? null;
  const startDate = balance?.startDate ?? null;
  const withdrawalBlocked = !balance || !balance.canWithdraw;
  const depositBlocked = !balance || !balance.canDeposit;
  const transactionBlocked = withdrawal ? withdrawalBlocked : depositBlocked;

  function formatFailure(failure: ValidationFailure): string {
    switch (failure.code) {
      case "exceedsBalance":
        return t("form.exceedsBalance", {
          balance: format.number(failure.limit, { style: "currency", currency: "INR" }),
        });
      case "minimumBalanceRule":
        return t("form.minimumBalanceRule", {
          amount: money(failure.maxPartialWithdrawal),
        });
      case "utrRequired": {
        const message = t("form.utrRequired");
        setUtrError(message);
        return message;
      }
      default:
        return t(`form.${failure.code}`);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!writesEnabled || saving || submittingRef.current) return;

    const failure = validateSavingsTransactionFields({
      selected,
      balance,
      transTypeCd,
      amount,
      mode,
      utrNo,
      transDate,
      effectDate,
      today,
    });
    if (failure) {
      if (failure.code !== "utrRequired") setUtrError("");
      onFormError(formatFailure(failure));
      return;
    }

    setUtrError("");
    onFormError(null);
    if (!selected) return;
    const parsed = moneyAmount(amount);
    if (parsed == null) return;

    submittingRef.current = true;
    setSaving(true);
    onNotice(null);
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
      const { item, message } = result;
      const pending = item.statusCd === STATUS_PENDING;
      const posted = item.statusCd === STATUS_POSTED;
      const voucherUnconfirmed = posted && (!item.voucherId || !item.voucherNo);
      onNotice({
        tone: voucherUnconfirmed ? "warning" : "success",
        text: voucherUnconfirmed
          ? t("form.voucherUnconfirmed")
          : [message || (pending ? t("form.sentForApproval") : ""), posted ? item.voucherNo : ""]
              .filter(Boolean)
              .join(" · "),
      });
      setAmount("");
      setUtrNo("");
      setUtrError("");
      setNarration("");
      setRemarks("");
      setTransDate(today);
      setEffectDate(today);
      onSubmitted();
    } catch (caught) {
      onNotice({
        tone: "error",
        text: isSavingsTransactionClientError(caught) ? caught.message : t("form.amountInvalid"),
      });
    } finally {
      submittingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <CollapsibleCard title={t("form.title")}>
      <form autoComplete="off" onSubmit={(event) => void submit(event)}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          <div className="sm:col-span-2">
            <div className="grid w-full max-w-2xl grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
              <TextField
                label={t("form.accountSearch")}
                value={accountQuery}
                required
                maxLength={150}
                placeholder={t("form.accountPlaceholder")}
                onChange={onAccountInputChange}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  void onDirectAccountLookup();
                }}
                trailing={
                  accountQuery ? (
                    <button
                      type="button"
                      onClick={onClearAccount}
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
                onClick={() => onOpenPicker(selected ? "" : accountQuery)}
              >
                {t("form.search")}
              </Button>
            </div>
            {accountLookup !== "idle" ? (
              <p role={accountLookup === "error" ? "alert" : "status"} className="mt-1 text-xs text-muted">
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
            <SavingsAccountDetails
              selected={selected}
              balance={balance}
              currentBalance={currentBalance}
              balanceError={balanceError}
              postingVouchers={postingVouchers}
              writesEnabled={writesEnabled}
              money={money}
              onPostVouchers={onPostVouchers}
              onRetryBalance={onRetryBalance}
            />
          ) : null}

          <TextField
            label={t("form.type")}
            value={
              typeOptions.find((option) => option.value === transTypeCd)?.label ??
              t(`types.${transactionType}`)
            }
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
              cents(moneyAmount(amount) ?? 0) > cents(balance?.withdrawableAmount ?? currentBalance)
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
          {transTypeCd === String(TRANS_WITHDRAWAL) &&
          balance?.availableBalance != null &&
          balance.withdrawableAmount != null &&
          balance.availableBalance > 0 &&
          cents(balance.availableBalance) <= cents(balance.withdrawableAmount) ? (
            <div className="flex items-end">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setAmount(balance.availableBalance!.toFixed(2))}
              >
                {t("form.withdrawFull")}
              </Button>
            </div>
          ) : null}

          <SelectField
            label={t("form.mode")}
            value={activeEntryModeOptions.some((option) => option.value === mode) ? mode : ""}
            clearable={false}
            options={activeEntryModeOptions}
            onChange={(value) => {
              const nextMode = value as TransMode;
              setUserMode(nextMode);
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
                onFormError(null);
              }}
            />
          ) : null}
          <SelectField
            label={t("form.officer")}
            value={foId}
            placeholder={t("form.officerPlaceholder")}
            options={officers}
            onChange={onOfficerChange}
          />
          <DateField
            label={t("form.transDate")}
            value={transDate}
            max={today}
            min={startDate ?? undefined}
            onChange={(value) => {
              setEffectDate((current) => (current === transDate ? value : current));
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
          <Alert tone="warning" className="mt-4">
            {t(withdrawal ? "form.withdrawalBlocked" : "form.depositBlocked")}
          </Alert>
        ) : null}
        <div className="mt-4 flex justify-end">
          <Button
            type="submit"
            icon={Send}
            loading={saving}
            disabled={
              !writesEnabled || saving ||
              transactionBlocked ||
              !selected ||
              !balance ||
              balance.accountId !== selected.accountId ||
              selected.depositTypeCd !== SAVINGS_DEPOSIT_TYPE ||
              !activeEntryModeOptions.some((option) => option.value === mode)
            }
          >
            {saving ? t("form.saving") : t(withdrawal ? "pages.postWithdrawal" : "pages.postDeposit")}
          </Button>
        </div>
      </form>
    </CollapsibleCard>
  );
});
