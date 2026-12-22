"use client";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/shared/PageHeader";
import { AsyncSearchField } from "@/components/shared/search";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DateField } from "@/components/ui/Form";
import { useBusinessDay } from "@/features/auth/hooks/useBusinessDay";
import { SAVINGS_DEPOSIT_TYPE } from "@/features/deposits/savings/deposit-account.constants";
import type { DepositAccount } from "@/features/deposits/savings/types/deposit-account.types";
import type { SavingsClosureQuote } from "@/features/deposits/savings/types/savings-closure-quote.types";
import { depositAccountToSearchItem, searchDepositAccountsPage } from "@/features/lookups";
import { bffGet, isBffClientError } from "@/lib/client";
import { formatDateDMY } from "@/lib/date-format";

const AccountPicker = dynamic(() => import("./AccountPicker").then((module) => module.AccountPicker), { ssr: false });
const ClosureRequest = dynamic(() => import("./ClosureRequest").then((module) => module.ClosureRequest), { ssr: false });

export function SavingsClosureView() {
  const t = useTranslations("savingsClosurePreview");
  const { businessDate, businessDay } = useBusinessDay();
  const today = useMemo(() => {
    try {
      const parts = new Intl.DateTimeFormat("en-CA", { timeZone: businessDay?.timezone || "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
      const part = (type: string) => parts.find((item) => item.type === type)?.value;
      const year = part("year"), month = part("month"), day = part("day");
      return year && month && day ? `${year}-${month}-${day}` : businessDate;
    } catch { return businessDate; }
  }, [businessDate, businessDay]);
  const [date, setDate] = useState(today);
  const [dateEdited, setDateEdited] = useState(false);
  const [account, setAccount] = useState<DepositAccount | null>(null);
  const [keyword, setKeyword] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [quote, setQuote] = useState<SavingsClosureQuote | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const selectedItem = useMemo(() => account ? depositAccountToSearchItem(account) : null, [account]);
  const invalidDate = Boolean(date && (date > today || (account?.applDate && date < account.applDate)));

  useEffect(() => { if (!dateEdited) setDate(today); }, [today, dateEdited]);
  const searchItems = useCallback((term: string, page: number, signal: AbortSignal) =>
    searchDepositAccountsPage({ keyword: term, depositTypeCd: SAVINGS_DEPOSIT_TYPE, page, perPage: 50 }, signal), []);

  useEffect(() => {
    if (!account || !date || invalidDate) { setQuote(null); setError(""); setLoading(false); return; }
    const controller = new AbortController();
    const params = new URLSearchParams({ account_id: String(account.accountId), closing_date: date });
    setQuote(null); setError(""); setLoading(true);
    void bffGet<SavingsClosureQuote>(`/api/deposits/accounts/savings-closure-quote?${params}`, { signal: controller.signal, dedupeKey: `savings-closure-quote:${params}`, ttlMs: 0, scope: "auth" })
      .then((result) => { if (!controller.signal.aborted) setQuote(result); })
      .catch((err: unknown) => { if (!controller.signal.aborted) setError(isBffClientError(err) ? err.message : t("loadError")); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [account, date, invalidDate, reload, t]);

  function selectAccount(value: DepositAccount) {
    setQuote(null); setError(""); setAccount(value); setKeyword(value.fullAccountNo || value.applNo); setPickerOpen(false);
  }

  return <div className="flex min-w-0 flex-col gap-4">
    <PageHeader title={t("pageTitle")} description={t("pageDescription")} />
    <Card title={t("selectAccount")} description={t("searchHelp")}>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(12rem,16rem)] lg:items-end">
        <AsyncSearchField<DepositAccount> label={t("account")} placeholder={t("searchPlaceholder")} keyword={keyword}
          onKeywordChange={(value) => { setKeyword(value); if (account) { setAccount(null); setQuote(null); setError(""); } }} selectedItem={selectedItem}
          searchPage={searchItems} allowEmptySearch replacePageResults onSelect={(item) => selectAccount(item.raw)} onClear={() => { setAccount(null); setKeyword(""); setQuote(null); setError(""); }}
          onOpenPicker={() => setPickerOpen(true)} pickerButtonLabel={t("selectAccount")} />
        <DateField label={t("date")} required value={date} min={account?.applDate || undefined} max={today} error={invalidDate ? t("dateInvalid") : undefined} onChange={(value) => { setQuote(null); setError(""); setDate(value); setDateEdited(true); }} />
      </div>
    </Card>
    {account ? <Card title={t("accountDetails")}>
      <div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand"><Wallet className="h-5 w-5" aria-hidden="true" /></span>
        <dl className="grid min-w-0 flex-1 grid-cols-1 gap-3 text-sm sm:grid-cols-2 xl:grid-cols-4">
          {([[t("account"), account.fullAccountNo || account.applNo], [t("holder"), account.holderName || account.primaryName], [t("scheme"), account.schemeName], [t("branch"), account.branchName]] as const).map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted">{label}</dt><dd className="mt-1 break-words font-semibold">{value || "—"}</dd></div>)}
        </dl>
      </div>
    </Card> : <Card><p className="text-sm text-muted">{t("chooseFirst")}</p></Card>}
    {account && <Card title={t("title")} trailing={<Button type="button" variant="secondary" icon={RefreshCw} disabled={loading || !date || invalidDate} onClick={() => setReload((value) => value + 1)}>{t("refresh")}</Button>}>
      <div aria-live="polite" className="space-y-4">
        {loading && <p className="text-sm text-muted">{t("loading")}</p>}
        {error && <div className="space-y-2"><Alert tone="error">{error}</Alert><Button type="button" size="sm" variant="secondary" onClick={() => setReload((value) => value + 1)}>{t("retry")}</Button></div>}
        {!date && <Alert tone="warning">{t("dateRequired")}</Alert>}
        {quote && <>{!quote.interestAllowed && <Alert tone="info">{t("interestDisabled")}</Alert>}
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {([[t("date"), formatDateDMY(quote.closingDate)], [t("balance"), `₹${quote.currentBalance}`], [t("rate"), `${quote.rate}%`], [t("lastInterest"), formatDateDMY(quote.lastInterestDate)], [t("interestFrom"), formatDateDMY(quote.interestFromDate)], [t("days"), String(quote.interestDays)], [t("balanceDays"), quote.balanceDays], [t("interest"), `₹${quote.calculatedInterest}`]] as const).map(([label, value]) => <div key={label} className="rounded-xl border border-border bg-surface-muted/40 p-3"><dt className="text-xs text-muted">{label}</dt><dd className="mt-1 break-words text-sm font-semibold tabular-nums">{value}</dd></div>)}
          </dl>
        </>}
      </div>
    </Card>}
    {account && quote && <ClosureRequest key={`${account.accountId}:${quote.closingDate}`} account={account} quote={quote} today={today} />}
    {pickerOpen && <AccountPicker open onClose={() => setPickerOpen(false)} onSelect={selectAccount} initialKeyword={keyword} selectedId={account?.accountId ?? null} />}
  </div>;
}
