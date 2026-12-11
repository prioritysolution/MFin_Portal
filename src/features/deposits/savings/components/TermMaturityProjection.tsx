"use client";

import { Calculator } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { formatDateDMY } from "@/lib/date-format";
import type { TermQuote } from "../term-quote";
import { parseYmd } from "../deposit-account.rules";

export function TermMaturityProjection({ quote, status, error, onRetry }: { quote: TermQuote | null; status: "idle" | "loading" | "ready" | "error"; error: string; onRetry: () => void }) {
  const t = useTranslations("deposits.savings.form.term");
  const common = useTranslations("common");
  const format = useFormatter();
  const locale = useLocale();
  const money = (value: string) => format.number(Number(value), { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const rows = quote ? [
    { label: t("projectionPrincipal"), value: money(quote.principal_amount), tone: "text-blue-700 dark:text-blue-300" },
    { label: t("roi"), value: `${quote.interest_rate}%`, tone: "text-violet-700 dark:text-violet-300" },
    { label: t("totalInterestQuote"), value: money(quote.total_interest), tone: "text-emerald-700 dark:text-emerald-300" },
    { label: t("maturityDatePreview"), value: parseYmd(quote.maturity_date) ? formatDateDMY(quote.maturity_date) : "—", tone: "text-cyan-700 dark:text-cyan-300" },
    { label: t("projectionInterestType"), value: quote.interest_type_desc || "—", tone: "text-foreground" },
    { label: t("projectionPayoutFrequency"), value: quote.interest_payout_desc || "—", tone: "text-foreground" },
    ...(quote.payout_count > 0 ? [{ label: t("interestPerPayoutQuote"), value: quote.interest_per_payout != null ? money(quote.interest_per_payout) : t("payoutVaries"), tone: "text-foreground" }] : []),
  ] : [];
  return <section aria-label={t("calculationTitle")} className="space-y-3 rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
    <h2 className="flex items-center gap-2 text-base font-semibold text-foreground"><Calculator className="h-4 w-4 text-brand-ink" aria-hidden />{t("calculationTitle")}</h2>
    {status === "loading" ? <div role="status" aria-label={t("quoteLoading")} className="space-y-2"><div className="h-4 w-2/3 rounded bg-surface-muted" /><div className="h-4 rounded bg-surface-muted" /><div className="h-16 rounded bg-surface-muted" /></div> : status === "error" ? <div role="alert" className="space-y-2 text-sm text-danger"><p>{error || t("quoteFailed")}</p><Button type="button" size="sm" variant="secondary" onClick={onRetry}>{common("retry")}</Button></div> : !quote ? <><p className="text-sm text-muted">{t("projectionEmpty")}</p><div className="rounded-lg bg-surface-muted p-3"><p className="text-xs text-muted">{t("maturityAmountPreview")}</p><p className="text-xl font-semibold">—</p></div></> : <>
      <p className="text-xs text-muted">{quote.amounts_before_tax ? t("projectionBeforeTax") : t("projectionConfirmed")}</p>
      <dl className="space-y-2">{rows.map((row) => <div key={row.label} className="flex items-start justify-between gap-3 text-sm"><dt className="text-muted">{row.label}</dt><dd className={`min-w-0 break-words text-end font-semibold tabular-nums ${row.tone}`}>{row.value}</dd></div>)}</dl>
      <div className="rounded-lg bg-emerald-50 p-3 dark:bg-emerald-950/40"><p className="text-xs text-muted">{t("maturityAmountPreview")}</p><p className="mt-1 break-words text-xl font-semibold tabular-nums text-emerald-800 dark:text-emerald-200">{money(quote.maturity_amount)}</p></div>
      {parseYmd(quote.start_date) && parseYmd(quote.maturity_date) && quote.maturity_date >= quote.start_date && <><div className="grid grid-cols-2 gap-3 border-t border-border pt-3 text-xs"><div><p className="text-muted">{t("startDate")}</p><p className="font-semibold text-cyan-700 dark:text-cyan-300">{formatDateDMY(quote.start_date)}</p></div><div className="text-end"><p className="text-muted">{t("maturityDatePreview")}</p><p className="font-semibold text-emerald-700 dark:text-emerald-300">{formatDateDMY(quote.maturity_date)}</p></div></div>
      <div className="h-1 rounded-full bg-gradient-to-r from-cyan-500 to-emerald-500" aria-hidden /><p className="text-xs text-muted">{t("period")}: {([[quote.period_yy, "year"], [quote.period_mm, "month"], [quote.period_dd, "day"]] as const).filter(([value]) => value > 0).map(([value, unit]) => new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "long" }).format(value)).join(", ") || "—"}</p></>}
      <p className="text-xs text-muted">{t("interestAtMaturity", { amount: money(quote.interest_at_maturity) })}</p>
      {quote.payouts.length > 0 && <details className="border-t border-border pt-2"><summary className="cursor-pointer text-sm font-semibold text-foreground">{t("payoutSchedule")}</summary><ul className="mt-2 space-y-1 text-sm">{quote.payouts.map((payout, index) => <li key={`${payout.due_date}-${index}`} className="flex justify-between gap-3"><span>{formatDateDMY(payout.due_date)}</span><span className="font-medium tabular-nums">{money(payout.amount)}</span></li>)}</ul></details>}
    </>}
  </section>;
}
