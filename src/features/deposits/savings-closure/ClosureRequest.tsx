"use client";
import dynamic from "next/dynamic";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { SelectField, TextField } from "@/components/ui/Form";
import { AsyncSearchField } from "@/components/shared/search";
import { SAVINGS_DEPOSIT_TYPE } from "@/features/deposits/savings/deposit-account.constants";
import type { DepositAccount } from "@/features/deposits/savings/types/deposit-account.types";
import type { SavingsClosureQuote } from "@/features/deposits/savings/types/savings-closure-quote.types";
import { depositAccountToSearchItem, searchDepositAccountsPage } from "@/features/lookups";
import { bffMutate, isBffClientError } from "@/lib/client";

const AccountPicker = dynamic(() => import("./AccountPicker").then((m) => m.AccountPicker), { ssr: false });
const ConfirmDialog = dynamic(() => import("@/components/shared/ConfirmDialog").then((m) => m.ConfirmDialog), { ssr: false });

function paise(value: string): bigint | null {
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * BigInt(100) + BigInt((fraction + "00").slice(0, 2));
}

type ClosureResult = { closure_request_id: number; status_cd: 2 | 5; payout_amount: string; voucher_no?: string | null };

export function ClosureRequest({ account, quote, today }: { account: DepositAccount; quote: SavingsClosureQuote; today: string }) {
  const t = useTranslations("savingsClosureRequest");
  const [reason, setReason] = useState("");
  const [interest, setInterest] = useState("");
  const [mode, setMode] = useState("");
  const [destination, setDestination] = useState<DepositAccount | null>(null);
  const [keyword, setKeyword] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);
  const [result, setResult] = useState<ClosureResult | null>(null);
  const pending = useRef(false);
  const effectiveInterest = interest.trim() || quote.calculatedInterest;
  const balancePaise = paise(quote.currentBalance);
  const interestPaise = paise(effectiveInterest);
  const payout = balancePaise != null && interestPaise != null ? balancePaise + interestPaise : null;
  const payoutText = payout == null ? "—" : `${payout / BigInt(100)}.${String(payout % BigInt(100)).padStart(2, "0")}`;
  const eligible = (candidate: DepositAccount) => candidate.accountId !== account.accountId && candidate.custTypeCd === account.custTypeCd && candidate.custIdPrimary === account.custIdPrimary && candidate.branchId != null && candidate.branchId === account.branchId && candidate.statusCd === 1 && !candidate.isClosed;
  const destinationItem = useMemo(() => destination ? depositAccountToSearchItem(destination) : null, [destination]);
  const search = useCallback(async (term: string, signal: AbortSignal) => {
    const page = await searchDepositAccountsPage({ keyword: term, depositTypeCd: SAVINGS_DEPOSIT_TYPE, branchId: account.branchId ?? undefined, page: 1, perPage: 50 }, signal);
    return page.items.filter((item) => eligible(item.raw));
  // The eligibility check depends on the selected account.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);
  const valid = Boolean(reason.trim() && quote.closingDate === today && !account.isClosed && account.statusCd === 1 && payout != null && interestPaise != null && (quote.interestAllowed || interestPaise === BigInt(0)) && (payout === BigInt(0) || mode === "1" || (mode === "4" && destination && eligible(destination))));

  async function submit() {
    if (!valid || pending.current || uncertain || result) return;
    pending.current = true; setPosting(true); setError("");
    try {
      const response = await bffMutate<ClosureResult>("/api/deposits/accounts/savings-closure-submit", {
        account_id: account.accountId, closing_date: quote.closingDate, closing_reason: reason.trim(),
        ...(interest.trim() ? { interest_amount: interest.trim() } : {}),
        ...(payout !== BigInt(0) ? { pay_mode_cd: Number(mode), ...(mode === "4" && destination ? { sb_account_id: destination.accountId } : {}) } : {}),
      }, { invalidateKeys: ["deposits:accounts:*", "deposits:view:*", "savings-closure-quote:*"] });
      setResult(response); setConfirm(false);
    } catch (err) {
      if (!isBffClientError(err) || err.status >= 500 || err.status === 0) { setUncertain(true); setError(t("uncertain")); }
      else setError(err.message);
      setConfirm(false);
    } finally { pending.current = false; setPosting(false); }
  }

  return <Card title={t("title")} description={t("description")}>
    <div className="space-y-4">
      {result ? <Alert tone="success">{result.status_cd === 2 ? t("pending", { id: result.closure_request_id }) : t("closed", { id: result.closure_request_id })} {t("resultPayout", { amount: result.payout_amount })}{result.voucher_no ? ` · ${result.voucher_no}` : ""}</Alert> : <>
        {quote.closingDate !== today && <Alert tone="warning">{t("todayOnly")}</Alert>}
        {(account.isClosed || account.statusCd !== 1) && <Alert tone="warning">{t("accountIneligible")}</Alert>}
        <div className="grid gap-4 md:grid-cols-2">
          <TextField label={t("reason")} required maxLength={150} value={reason} onChange={setReason} />
          <TextField label={t("interest")} inputMode="decimal" value={interest} onChange={setInterest} disabled={!quote.interestAllowed} placeholder={quote.calculatedInterest} hint={t("interestHint")} error={interest && interestPaise == null ? t("interestError") : undefined} />
        </div>
        <div className="rounded-xl border border-border bg-surface-muted/40 p-4 text-sm"><span className="text-muted">{t("payout")}</span><strong className="ml-3 tabular-nums">₹{payoutText}</strong></div>
        {payout != null && payout > BigInt(0) && <div className="grid gap-4 md:grid-cols-2"><SelectField label={t("mode")} required value={mode} onChange={(value) => { setMode(value); setDestination(null); setKeyword(""); }} options={[{ value: "1", label: t("cash") }, { value: "4", label: t("transfer") }]} placeholder={t("chooseMode")} />
          {mode === "4" && <AsyncSearchField<DepositAccount> label={t("destination")} placeholder={t("destinationPlaceholder")} keyword={keyword} selectedItem={destinationItem} searchItems={search} onKeywordChange={(value) => { setKeyword(value); setDestination(null); }} onSelect={(item) => { setDestination(item.raw); setKeyword(item.raw.fullAccountNo || item.raw.applNo); }} onClear={() => { setDestination(null); setKeyword(""); }} onOpenPicker={() => setPickerOpen(true)} pickerButtonLabel={t("destination")} />}</div>}
        <p className="text-xs text-muted">{t("eligibilityHint")}</p>
        {error && <Alert tone="error">{error}</Alert>}
        <div className="flex justify-end"><Button type="button" disabled={!valid || posting || uncertain} onClick={() => setConfirm(true)}>{t("submit")}</Button></div>
      </>}
    </div>
    {pickerOpen && <AccountPicker open onClose={() => setPickerOpen(false)} initialKeyword={keyword} selectedId={destination?.accountId ?? null} onSelect={(value) => { setPickerOpen(false); if (!eligible(value)) { setError(t("destinationError")); return; } setError(""); setDestination(value); setKeyword(value.fullAccountNo || value.applNo); }} />}
    {confirm && <ConfirmDialog open onClose={() => { if (!posting) setConfirm(false); }} onConfirm={submit} title={t("confirmTitle")} description={t("confirmDescription", { amount: payoutText, account: account.fullAccountNo || account.applNo })} confirmLabel={t("submit")} loading={posting} disableBackdropClick={posting} />}
  </Card>;
}
