"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Calculator, RotateCcw, Search, Send } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { CollapsibleCard } from "@/components/shared/CollapsibleCard";
import { AsyncSearchField } from "@/components/shared/search";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { CheckboxField, DateField, SelectField, TextField } from "@/components/ui/Form";
import { SAVINGS_DEPOSIT_TYPE } from "@/features/deposits/savings/deposit-account.constants";
import {
  exactLookupSavingsCustomerAccount,
  savingsCustomerAccountToSearchItem,
  searchSavingsCustomerAccountsPage,
} from "@/features/lookups/adapters/account-lookup.adapter";
import {
  STATUS_PENDING,
  STATUS_POSTED,
  TRANS_DEPOSIT,
  TRANS_WITHDRAWAL,
  type DepositTransMode,
  type TransMode,
} from "../savings-transaction.constants";
import {
  addSavingsTransaction,
  fetchSavingsTransactions,
  isSavingsTransactionClientError,
} from "../services/savings-transaction-client";
import type { GroupCollectionType } from "../types/savings-group-collection.types";
import type {
  SavingsAccountBalance,
  SavingsCustomerAccount,
  SavingsTransaction,
} from "../types/savings-transaction.types";
import {
  cents,
  formatAccountLabel,
  moneyAmount,
  validateSavingsTransactionFields,
  type ValidationFailure,
} from "../utils/savings-transaction-rules";
import type { AccountLookupState } from "../hooks/useSavingsAccountSelection";
import { SavingsAccountDetails } from "./SavingsAccountDetails";
import { WithdrawalAccountDetails } from "./WithdrawalAccountDetails";

type Notice = { tone: "success" | "warning" | "error"; text: string };

type SavingsTransactionFormProps = {
  transactionType: GroupCollectionType;
  writesEnabled: boolean;
  recoveryScope?: string | null;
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
  onPickAccount: (account: SavingsCustomerAccount) => void;
  onClearAccount: () => void;
  onOpenPicker: (keyword?: string) => void;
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
  recoveryScope = null,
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
  onPickAccount,
  onClearAccount,
  onOpenPicker,
  onPostVouchers,
  onRetryBalance,
  onOfficerChange,
  onFormError,
  onNotice,
  onSubmitted,
}: SavingsTransactionFormProps) {
  const t = useTranslations("deposits.savingsTransaction");
  const w = useTranslations("withdrawalDashboard");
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
  const [recovery, setRecovery] = useState<{ accountId: number; transTypeCd: 1 | 2 } | null>(null);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [recoveryReviewed, setRecoveryReviewed] = useState(false);
  const [recoveryRows, setRecoveryRows] = useState<SavingsTransaction[]>([]);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const recoveryKey = recoveryScope ? `mfin.savings.recovery.v1:${recoveryScope}` : null;
  const submittingRef = useRef(false);
  const prevBusinessDateRef = useRef(today);

  useEffect(() => {
    const load = () => {
      if (!recoveryKey) { setRecoveryError(t("form.recoveryStorageUnavailable")); setRecoveryReady(true); return; }
      try {
        const raw = localStorage.getItem(recoveryKey);
        if (raw) {
          const value = JSON.parse(raw) as { accountId?: unknown; transTypeCd?: unknown };
          if (!Number.isInteger(value.accountId) || Number(value.accountId) <= 0 || (value.transTypeCd !== 1 && value.transTypeCd !== 2) || Object.keys(value).some((key) => key !== "accountId" && key !== "transTypeCd")) throw new Error("Invalid recovery reference");
          setRecovery({ accountId: Number(value.accountId), transTypeCd: value.transTypeCd }); setRecoveryReviewed(false);
        }
      } catch { setRecoveryError(t("form.recoveryStorageUnavailable")); }
      finally { setRecoveryReady(true); }
    };
    const timer = setTimeout(load, 0);
    const onStorage = (event: StorageEvent) => { if (event.key === recoveryKey && event.newValue) load(); };
    window.addEventListener("storage", onStorage);
    return () => { clearTimeout(timer); window.removeEventListener("storage", onStorage); };
  }, [recoveryKey, t]);

  const reviewRecovery = async () => {
    if (!recovery) return;
    setSaving(true);
    try {
      const result = await fetchSavingsTransactions({ accountId: recovery.accountId, transTypeCd: recovery.transTypeCd, page: 1, perPage: 50 });
      if (!result.meta || result.items.some((item) => item.accountId !== recovery.accountId || item.transTypeCd !== recovery.transTypeCd)) throw new Error("Invalid recovery history");
      setRecoveryRows(result.items); setRecoveryReviewed(true); setRecoveryError(null); onSubmitted();
    } catch { setRecoveryReviewed(false); setRecoveryError(t("form.recoveryReadFailed")); }
    finally { setSaving(false); }
  };
  const acknowledgeRecovery = () => {
    if (!recoveryKey || !recoveryReviewed || !window.confirm(t("form.recoveryConfirm"))) return;
    try { localStorage.removeItem(recoveryKey); setRecovery(null); setRecoveryReviewed(false); setRecoveryRows([]); setRecoveryError(null); }
    catch { setRecoveryError(t("form.recoveryStorageUnavailable")); }
  };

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
    withdrawal ? [{ value: "CA" as const, label: t("modes.CA") }] : depositModeOptions;
  const mode: TransMode = activeEntryModeOptions.some((option) => option.value === userMode)
    ? userMode
    : (activeEntryModeOptions[0]?.value ?? "CA");

  const selectedSearchItem = useMemo(
    () => (selected ? savingsCustomerAccountToSearchItem(selected) : null),
    [selected],
  );

  const searchAccounts = useCallback(
    (keyword: string, page: number, signal: AbortSignal) => {
      const effectiveKeyword =
        selected && keyword.trim() === formatAccountLabel(selected) ? "" : keyword;
      return searchSavingsCustomerAccountsPage(effectiveKeyword, page, signal);
    },
    [selected],
  );

  const exactLookupAccount = useCallback(
    async (keyword: string, signal: AbortSignal) => {
      const outcome = await exactLookupSavingsCustomerAccount(keyword, signal);
      if (outcome.status === "ambiguous" || outcome.status === "incomplete") {
        onOpenPicker(keyword);
      }
      return outcome;
    },
    [onOpenPicker],
  );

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
    if (!writesEnabled || saving || submittingRef.current || !recoveryReady || !recoveryKey || recovery || recoveryError || !activeEntryModeOptions.some((option) => option.value === mode)) return;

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
      const existing = localStorage.getItem(recoveryKey);
      if (existing) {
        const value = JSON.parse(existing) as { accountId?: unknown; transTypeCd?: unknown };
        if (Number.isInteger(value.accountId) && Number(value.accountId) > 0 && (value.transTypeCd === 1 || value.transTypeCd === 2)) setRecovery({ accountId: Number(value.accountId), transTypeCd: value.transTypeCd });
        throw new Error("Unresolved transaction");
      }
      localStorage.setItem(recoveryKey, JSON.stringify({ accountId: selected.accountId, transTypeCd: transactionType }));
      setRecovery({ accountId: selected.accountId, transTypeCd: transactionType });
    } catch { setRecoveryError(t("form.recoveryStorageUnavailable")); setSaving(false); submittingRef.current = false; return; }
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
      if ((!pending && !posted) || item.accountId !== selected.accountId || item.transTypeCd !== transactionType || item.transAmount !== parsed) throw new Error("Transaction response mismatch");
      const voucherUnconfirmed = posted && (!item.voucherId || !item.voucherNo);
      if (voucherUnconfirmed || (pending && (item.voucherId || item.voucherNo || item.balanceAfter != null))) throw new Error("Transaction receipt is incomplete");
      localStorage.removeItem(recoveryKey); setRecovery(null); setRecoveryReviewed(false);
      onNotice({
        tone: pending || voucherUnconfirmed ? "warning" : "success",
        text: voucherUnconfirmed
          ? t("form.voucherUnconfirmed")
          : [message || (pending ? t("form.sentForApproval") : t("form.posted")), posted ? item.voucherNo : ""]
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
      if (isSavingsTransactionClientError(caught) && [401, 403, 404, 422].includes(caught.status)) {
        try { localStorage.removeItem(recoveryKey); setRecovery(null); } catch { setRecoveryError(t("form.recoveryStorageUnavailable")); }
      } else { setRecoveryError(t("form.recoveryUncertain")); onSubmitted(); }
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
    <CollapsibleCard title={t("form.title")} defaultExpanded>
      {recoveryError ? <Alert tone="warning">{recoveryError}</Alert> : null}
      {recovery ? <Alert tone="warning"><p>{t("form.recoveryReference", { accountId: recovery.accountId })}</p><p>{t("form.recoveryUncertain")}</p>{recoveryReviewed ? <div className="mt-2 space-y-1"><p>{t("form.recoveryRecent")}</p>{recoveryRows.map((row) => <p key={row.transId}>{row.transNo || `#${row.transId}`} · {row.transDate} · {money(row.transAmount)} · {row.statusDesc || "—"}</p>)}</div> : null}<div className="mt-2 flex flex-wrap gap-2"><Button type="button" size="sm" variant="secondary" disabled={saving} onClick={reviewRecovery}>{t("form.recoveryReview")}</Button>{recoveryReviewed ? <Button type="button" size="sm" variant="secondary" disabled={saving} onClick={acknowledgeRecovery}>{t("form.recoveryAcknowledge")}</Button> : null}</div></Alert> : null}
      <form autoComplete="off" onSubmit={(event) => void submit(event)}>
        <div className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${withdrawal ? "lg:grid-cols-4" : ""} [&>*]:min-w-0`}>
          <div className={withdrawal ? "sm:col-span-2 lg:col-span-4" : "sm:col-span-2"}>
            <div className={withdrawal ? "flex w-full max-w-4xl items-end gap-2" : "w-full max-w-2xl"}>
              <div className="min-w-0 flex-1">
              <AsyncSearchField<SavingsCustomerAccount>
                label={t("form.accountSearch")}
                required
                maxLength={150}
                placeholder={t("form.accountPlaceholder")}
                keyword={accountQuery}
                onKeywordChange={onAccountInputChange}
                selectedItem={selectedSearchItem}
                onSelect={(item) => onPickAccount(item.raw)}
                onClear={onClearAccount}
                allowEmptySearch
                searchPage={searchAccounts}
                replacePageResults
                exactLookup={exactLookupAccount}
                onOpenPicker={() => onOpenPicker(selected ? "" : accountQuery)}
                pickerButtonLabel={t("form.search")}
                emptyMessage={t("picker.empty")}
                errorMessage={t("form.accountLookupError")}
                exactStatusMessages={{
                  loading: t("form.accountLookupLoading"),
                  notFound: t("form.accountLookupNotFound"),
                  ambiguous: t("form.accountLookupAmbiguous"),
                  incomplete: t("form.accountLookupAmbiguous"),
                  error: t("form.accountLookupError"),
                }}
              />
              </div>
              {withdrawal ? <Button type="button" icon={Search} onClick={() => onOpenPicker(selected ? "" : accountQuery)}>{t("form.search")}</Button> : null}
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

          {selected && withdrawal ? <div className="sm:col-span-2 lg:col-span-4"><WithdrawalAccountDetails key={selected.accountId} selected={selected} balance={balance} balanceError={balanceError} postingVouchers={postingVouchers} writesEnabled={writesEnabled} money={money} onPostVouchers={onPostVouchers} onRetryBalance={onRetryBalance} /></div> : selected ? (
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

          {!withdrawal ? <TextField
            label={t("form.type")}
            value={
              typeOptions.find((option) => option.value === transTypeCd)?.label ??
              t(`types.${transactionType}`)
            }
            readOnly
          /> : null}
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
          cents(balance.availableBalance) === cents(balance.withdrawableAmount) ? (
            <div className="flex items-end">
              <CheckboxField label={t("form.withdrawFull")} checked={moneyAmount(amount) != null && cents(moneyAmount(amount) ?? 0) === cents(balance.availableBalance)} onChange={(checked) => setAmount(checked ? balance.availableBalance!.toFixed(2) : "")} />
            </div>
          ) : null}

          <SelectField
            label={t("form.mode")}
            value={activeEntryModeOptions.some((option) => option.value === mode) ? mode : ""}
            clearable={false}
            disabled={withdrawal}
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
        <div className={withdrawal ? "sticky bottom-0 z-10 mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-emerald-100 bg-emerald-50 p-3" : "mt-4 flex justify-end"}>
          {withdrawal ? <div className="flex items-center gap-2 text-emerald-900"><Calculator className="h-5 w-5" /><div><p className="text-xs">{w("projected")}</p><p className="font-bold">{money(balance?.availableBalance != null && (!amount.trim() || moneyAmount(amount) != null) ? (cents(balance.availableBalance) - cents(moneyAmount(amount) ?? 0)) / 100 : null)}</p></div></div> : null}
          <div className="flex flex-wrap gap-2">{withdrawal ? <Button type="button" variant="secondary" icon={RotateCcw} disabled={saving} onClick={() => { setAmount(""); setUserMode("CA"); setUtrNo(""); setUtrError(""); setTransDate(today); setEffectDate(today); setNarration(""); setRemarks(""); onOfficerChange(""); onFormError(null); }}>{w("reset")}</Button> : null}
          <Button
            type="submit"
            icon={Send}
            loading={saving}
            disabled={
              !writesEnabled || saving || !recoveryReady || !recoveryKey || Boolean(recovery) || Boolean(recoveryError) ||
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
        </div>
      </form>
    </CollapsibleCard>
  );
});
