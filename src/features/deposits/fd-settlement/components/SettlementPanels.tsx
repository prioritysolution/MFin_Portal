"use client";

import { useCallback, type ReactNode } from "react";
import {
  Building2,
  CircleAlert,
  Banknote,
  Landmark,
  Percent,
  TrendingUp,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { parseYmd } from "@/features/deposits/savings/deposit-account.rules";
import { apiDateToIso } from "@/lib/date-format";
import { Alert } from "@/components/ui/Alert";
import { depositTimeline } from "../utils/deposit-timeline";
import type { KycState, SettlementAccount, SettlementQuote } from "../types/fd-settlement.types";

const KYC_TONE: Record<KycState, BadgeTone> = {
  verified: "success",
  due: "warning",
  restricted: "danger",
};

function readNumber(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export function useSettlementFormat() {
  const t = useTranslations("deposits.fdSettlement");
  const format = useFormatter();

  const money = useCallback(
    (value: number | null, signed = false) =>
      value == null
        ? t("dash")
        : format.number(value, {
            style: "currency",
            currency: "INR",
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
            signDisplay: signed ? "exceptZero" : "auto",
          }),
    [format, t],
  );

  const dateLabel = useCallback(
    (value: string) => {
      const parsed = parseYmd(value);
      return parsed
        ? format.dateTime(parsed, { month: "short", day: "numeric", year: "numeric" })
        : t("dash");
    },
    [format, t],
  );

  const rate = useCallback(
    (value: number) => format.number(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    [format],
  );

  return { money, dateLabel, rate };
}

export function Panel({
  title,
  icon: Icon,
  trailing,
  children,
}: {
  title: string;
  icon?: LucideIcon;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground">
          {Icon ? (
            <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <Icon className="h-4 w-4" aria-hidden />
            </span>
          ) : null}
          {title}
        </h2>
        {trailing}
      </div>
      <div className="mt-3 flex flex-col gap-2.5">{children}</div>
    </section>
  );
}

export function InfoTile({ icon: Icon, label, value }: { icon: LucideIcon; label: string; value: string }) {
  return (
    <div className="flex min-w-0 items-start gap-2 rounded-lg border border-border px-2.5 py-2">
      <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-surface-muted text-muted">
        <Icon className="h-3.5 w-3.5" aria-hidden />
      </span>
      <span className="min-w-0">
        <span className="block text-xs text-muted">{label}</span>
        <span className="block break-words text-sm font-semibold text-foreground">{value}</span>
      </span>
    </div>
  );
}

export function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-3 text-sm">
      <span className="text-muted">{label}</span>
      <span className="text-end font-medium break-words tabular-nums text-foreground">{value}</span>
    </div>
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function CustomerPanel({ account }: { account: SettlementAccount }) {
  const t = useTranslations("deposits.fdSettlement");
  return (
    <Panel title={t("workspace.customer")} icon={UserRound}>
      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-surface-muted p-3">
        <span
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-sm font-semibold text-brand"
          aria-hidden
        >
          {initials(account.customerName)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{account.customerName || t("dash")}</p>
          <p className="flex flex-wrap gap-x-1.5 text-xs text-muted">
            <span>{t("workspace.customerId")}</span>
            <span className="font-medium text-foreground">{account.customerId || t("dash")}</span>
          </p>
        </div>
        <Badge tone={KYC_TONE[account.kyc]} caps={false}>
          {t("workspace.kycStatus", { status: t(`kyc.${account.kyc}`) })}
        </Badge>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <InfoTile icon={Users} label={t("workspace.holding")} value={t(`holding.${account.holding}`)} />
        <InfoTile icon={Building2} label={t("workspace.branch")} value={account.branchName || t("dash")} />
      </div>
    </Panel>
  );
}

export function FinancialSummary({ account }: { account: SettlementAccount }) {
  const t = useTranslations("deposits.fdSettlement");
  const { money, rate } = useSettlementFormat();
  const cards = [
    { label: t("workspace.principal"), value: money(account.principal), icon: Wallet, colors: "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300" },
    { label: t("maturityAmount"), value: money(account.maturityAmount ?? null), icon: TrendingUp, colors: "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300" },
    { label: t("workspace.rate"), value: t("workspace.rateValue", { rate: rate(account.ratePercent) }), icon: Percent, colors: "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-300" },
    { label: t("fundedBalance"), value: money(account.currentBalance ?? null), icon: Banknote, colors: "border-cyan-200 bg-cyan-50 text-cyan-700 dark:border-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-300" },
  ];
  return <div className="grid min-w-0 gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map(({ label, value, icon: Icon, colors }) => (
    <div key={label} className={`min-w-0 rounded-xl border p-4 ${colors}`}>
      <div className="flex items-center gap-2 text-xs font-medium"><Icon className="h-4 w-4 shrink-0" aria-hidden />{label}</div>
      <p className="mt-2 break-words text-xl font-semibold tabular-nums sm:text-2xl">{value}</p>
    </div>
  ))}</div>;
}

export function DepositPanel({ account, businessDate, quote }: { account: SettlementAccount; businessDate?: string | null; quote?: SettlementQuote | null }) {
  const t = useTranslations("deposits.fdSettlement");
  const { dateLabel, rate, money } = useSettlementFormat();
  const currentDate = businessDate || account.defaultSettlementDate || "";
  const timeline = depositTimeline(account.openDate, account.maturityDate, currentDate, account.lockEndDate ?? "");
  const [years, months, days] = account.period;
  const period = [
    years ? t("workspace.durationYears", { count: years }) : null,
    months ? t("workspace.durationMonths", { count: months }) : null,
    days ? t("workspace.durationDays", { count: days }) : null,
  ].filter(Boolean).join(", ");
  const tenure = period || (account.period.some((value) => value != null) ? t("dash") : t("workspace.tenureValue", { count: account.tenureMonths }));
  const openingSlabId = readNumber(account.openingSlab?.id ?? account.openingSlab?.slab_id);
  const confirmedRate = readNumber(account.confirmedTerms?.interest_rate);
  const total = quote ? (Math.round(quote.principal * 100) + Math.round(quote.interest * 100) + Math.round(quote.overdueInterest * 100)) / 100 : null;
  const lock = timeline?.lock;
  const markers = [{ label: t("workspace.open"), date: account.openDate }, ...(account.lockEndDate ? [{ label: t("lockEndDate"), date: account.lockEndDate }] : []), { label: t("workspace.maturity"), date: account.maturityDate }];
  return (
    <Panel title={t("workspace.deposit")} icon={Landmark} trailing={<Badge tone="info" caps={false}>{[account.schemeCode, account.schemeName || account.productName || t(`schemes.${account.scheme}`)].filter(Boolean).join(" · ")}</Badge>}>
      <div className="rounded-lg bg-surface-muted px-3 py-3 sm:px-4">
        <div className="flex justify-between gap-3 text-xs">
          <div><p className="text-cyan-700 dark:text-cyan-300">{t("workspace.open")}</p><p className="mt-1 font-semibold text-foreground">{dateLabel(account.openDate)}</p></div>
          <div className="text-end"><p className="text-emerald-700 dark:text-emerald-300">{t("workspace.maturity")}</p><p className="mt-1 font-semibold text-foreground">{dateLabel(account.maturityDate)}</p></div>
        </div>
        <div className="mx-2 mt-4">
          <div className="relative h-2 rounded-full bg-emerald-200 dark:bg-emerald-900" aria-hidden="true">
            {lock != null && <span className="absolute inset-y-0 left-0 rounded-l-full bg-amber-200 dark:bg-amber-900" style={{ width: `${lock}%` }} />}
            {timeline && <span className="absolute inset-y-0 left-0 rounded-full bg-cyan-600 transition-[width] duration-200 motion-reduce:transition-none" style={{ width: `${timeline.progress}%` }} />}
            <span className="absolute left-0 top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-cyan-600" />
            {lock != null && <span className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-amber-600" style={{ left: `${lock}%` }} />}
            <span className="absolute right-0 top-1/2 h-3 w-3 translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-emerald-600" />
            {timeline && <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-cyan-700 bg-surface shadow-sm dark:border-cyan-300" style={{ left: `${timeline.progress}%` }} />}
          </div>
          {lock != null && <div className="relative mt-2 hidden h-8 sm:block"><div className="absolute top-0 w-max max-w-[50%] text-xs" style={{ left: `${lock}%`, transform: `translateX(${lock > 80 ? "-100%" : lock < 20 ? "0%" : "-50%"})` }}><span className="text-amber-700 dark:text-amber-300">{t("lockEndDate")}</span><span className="ml-1 font-medium text-foreground">{dateLabel(account.lockEndDate ?? "")}</span></div></div>}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs sm:hidden">{markers.map((point) => <span key={point.label}><span className="text-muted">{point.label}: </span><span className="font-medium text-foreground">{dateLabel(point.date)}</span></span>)}</div>
        {account.lockEndDate && lock == null && <p className="mt-2 text-xs text-muted">{t("lockEndDate")}: {dateLabel(account.lockEndDate)}</p>}
        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-border pt-3 text-xs sm:grid-cols-4 xl:grid-cols-5">
          <div><p className="text-muted">{t("workspace.timelineCurrent")}</p><p className="mt-1 font-semibold text-foreground">{dateLabel(currentDate)}</p></div>
          <div><p className="text-muted">{t("elapsedDays")}</p><p className="mt-1 font-semibold tabular-nums text-foreground">{timeline?.elapsed ?? t("dash")}</p></div>
          <div><p className="text-muted">{t("workspace.remainingDays")}</p><p className="mt-1 font-semibold tabular-nums text-foreground">{timeline?.remaining ?? t("dash")}</p></div>
          <div><p className="text-muted">{t("workspace.tenureCompleted")}</p><p className="mt-1 font-semibold tabular-nums text-foreground">{timeline ? `${Math.round(timeline.progress)}%` : t("dash")}</p></div>
          <div><p className="text-muted">{t("workspace.principalPlusInterest")}</p><p className="mt-1 font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">{money(total)}</p>{quote && <p className="text-muted">{t("workspace.beforeDeductions")} · {t("workspace.date")}: {dateLabel(quote.settlementDate)}</p>}</div>
        </div>
        {timeline?.matured && <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">{t("statuses.matured")}</p>}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-1 sm:grid-cols-3 xl:grid-cols-4">
        {[
          { label: t("workspace.tenure"), value: tenure },
          { label: t("workspace.payoutFrequency"), value: t(`workspace.${account.payoutFrequency}`) },
          ...(openingSlabId != null ? [{ label: t("openingSlab"), value: `#${openingSlabId}` }] : []),
          ...(confirmedRate != null ? [{ label: t("confirmedRate"), value: t("workspace.rateValue", { rate: rate(confirmedRate) }) }] : []),
          { label: t("serverDatetime"), value: account.serverDatetime || t("dash") },
          ...(account.installmentCount != null ? [{ label: t("installmentCount"), value: String(account.installmentCount) }] : []),
        ].map((item) => <div key={item.label} className="min-w-0"><dt className="text-xs text-muted">{item.label}</dt><dd className="mt-0.5 break-words text-sm font-semibold tabular-nums text-foreground">{item.value}</dd></div>)}
      </dl>
    </Panel>
  );
}
export function MisPanel({ account }: { account: SettlementAccount }) {
  const t = useTranslations("deposits.fdSettlement");
  const { money, dateLabel } = useSettlementFormat();
  if (!account.mis) return null;
  return (
    <Panel title={t("mis.title")}>
      <Fact label={t("mis.monthly")} value={money(account.mis.monthlyInterest)} />
      <Fact label={t("mis.lastPaid")} value={dateLabel(account.mis.lastPaidDate)} />
      <Fact label={t("mis.totalPaid")} value={money(account.mis.totalInterestPaid)} />
      <Fact label={t("mis.unpaid")} value={String(account.mis.unpaidInstallments)} />
      <Fact label={t("mis.pending")} value={money(account.mis.pendingInterest)} />
      <Fact label={t("mis.excess")} value={money(account.mis.recoverableExcess)} />
    </Panel>
  );
}

export function QuoteBreakdown({ quote }: { quote: SettlementQuote }) {
  const t = useTranslations("deposits.fdSettlement");
  const { money, dateLabel } = useSettlementFormat();
  const terms = quote.renewal?.terms;
  const slab = quote.renewal?.slab;
  const appliedSlab = quote.appliedSlab;
  const appliedMin = readNumber(appliedSlab?.min_duration);
  const appliedMax = readNumber(appliedSlab?.max_duration);
  const appliedFrom = typeof appliedSlab?.effect_frm === "string" ? dateLabel(apiDateToIso(appliedSlab.effect_frm) ?? "") : null;
  const appliedUntil = typeof appliedSlab?.effect_upto === "string" ? dateLabel(apiDateToIso(appliedSlab.effect_upto) ?? "") : null;
  const termDate = typeof terms?.maturity_date === "string" ? dateLabel(apiDateToIso(terms.maturity_date) ?? "") : null;
  const nextAmount = readNumber(terms?.maturity_amount ?? terms?.maturity_amt);
  const nextRate = readNumber(terms?.interest_rate ?? terms?.roi ?? slab?.roi);
  const tenure = [terms?.period_yy, terms?.period_mm, terms?.period_dd].map(readNumber);
  const slabId = readNumber(slab?.id ?? slab?.slab_id ?? terms?.slab_id);
  const slabMin = readNumber(slab?.min_duration);
  const slabMax = readNumber(slab?.max_duration);
  const slabUnit = typeof slab?.term_desc === "string" ? slab.term_desc : "";
  const from = typeof slab?.effect_frm === "string" ? dateLabel(apiDateToIso(slab.effect_frm) ?? "") : null;
  const until = typeof slab?.effect_upto === "string" ? dateLabel(apiDateToIso(slab.effect_upto) ?? "") : null;
  const schedule = Array.isArray(terms?.payouts) ? terms.payouts.flatMap((row: unknown) => {
    if (!row || typeof row !== "object" || !("due_date" in row) || typeof row.due_date !== "string" || !("amount" in row)) return [];
    const value = readNumber(row.amount);
    return value == null ? [] : [{ date: dateLabel(apiDateToIso(row.due_date) ?? ""), value }];
  }) : [];
  const lines = [
    { key: "principal", amount: quote.principal, signed: false },
    { key: "interest", amount: quote.interest, signed: true },
    { key: "overdue", amount: quote.overdueInterest, signed: true },
    { key: "recovery", amount: -quote.interestRecovery, signed: true },
    { key: "penalty", amount: -quote.penalty, signed: true },
    { key: "tds", amount: -quote.tds, signed: true },
    { key: "other", amount: -quote.otherDeductions, signed: true },
  ].filter((line) => line.key === "principal" || line.amount !== 0);

  return (
    <>
      {quote.settlementType === "premature" ? <div className="flex items-start gap-2 rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm text-orange-800 dark:border-orange-900 dark:bg-orange-950/40 dark:text-orange-200"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /><div><p className="font-semibold">{t("workspace.types.premature")}</p>{quote.warning && <p className="mt-1">{quote.warning}</p>}</div></div> : quote.warning ? <Alert tone="warning">{quote.warning}</Alert> : null}
      {lines.map((line) => (
        <div key={line.key} className="flex justify-between gap-3 text-sm"><span className="text-muted">{t(`workspace.lines.${line.key}`)}</span><span className={`text-end font-medium tabular-nums ${line.amount < 0 ? "text-red-700 dark:text-red-400" : line.signed && line.amount > 0 ? "text-emerald-700 dark:text-emerald-300" : "text-foreground"}`}>{money(line.amount, line.signed)}</span></div>
      ))}
      {quote.chargeContext && (quote.chargeContext.overdueDays != null || quote.chargeContext.overdueRate != null || quote.chargeContext.overdueBaseAmount != null) && <div className="grid gap-1.5 rounded-lg bg-surface-muted p-3 text-sm">
        {quote.chargeContext.overdueDays != null && <Fact label={t("workspace.overdueDays")} value={String(quote.chargeContext.overdueDays)} />}
        {quote.chargeContext.overdueRate != null && <Fact label={t("workspace.overdueRate")} value={t("workspace.rateValue", { rate: quote.chargeContext.overdueRate })} />}
        {quote.chargeContext.overdueBaseAmount != null && <Fact label={t("workspace.overdueBase")} value={money(quote.chargeContext.overdueBaseAmount)} />}
      </div>}
      {quote.settlementType === "premature" && quote.chargeContext && <div className="grid gap-1.5 rounded-lg bg-surface-muted p-3">
        {(quote.chargeContext.interestMethodDesc || quote.chargeContext.interestMethod != null) && <Fact label={t("workspace.interestMethod")} value={quote.chargeContext.interestMethodDesc || `#${quote.chargeContext.interestMethod}`} />}
        {quote.chargeContext.baseRate != null && <Fact label={t("workspace.baseRate")} value={t("workspace.rateValue", { rate: quote.chargeContext.baseRate })} />}
        {quote.chargeContext.rateSlabId != null && <Fact label={t("workspace.rateSlab")} value={`#${quote.chargeContext.rateSlabId}`} />}
        {quote.appliedSlab && readNumber(quote.appliedSlab.roi) != null && <Fact label={t("workspace.rateSlabRate")} value={t("workspace.rateValue", { rate: readNumber(quote.appliedSlab.roi) ?? 0 })} />}
        {appliedMin != null && appliedMax != null && <Fact label={t("workspace.rateSlabDuration")} value={`${appliedMin}–${appliedMax} ${typeof appliedSlab?.term_desc === "string" ? appliedSlab.term_desc : ""}`} />}
        {(appliedFrom || appliedUntil) && <Fact label={t("workspace.rateSlabEffective")} value={[appliedFrom, appliedUntil].filter(Boolean).join(" – ")} />}
        {quote.chargeContext.savingsRateAccountId != null && <Fact label={t("workspace.savingsRateAccount")} value={`#${quote.chargeContext.savingsRateAccountId}`} />}
        {quote.chargeContext.openingSlabId != null && <Fact label={t("openingSlab")} value={`#${quote.chargeContext.openingSlabId}`} />}
        {quote.chargeContext.penaltyBaseAmount != null && <Fact label={t("workspace.penaltyBase")} value={money(quote.chargeContext.penaltyBaseAmount)} />}
        {quote.chargeContext.defaultPenaltyRate != null && <Fact label={t("workspace.defaultPenaltyRate")} value={`${quote.chargeContext.defaultPenaltyRate}%`} />}
        {quote.chargeContext.penaltyRateOverride != null && <Fact label={t("penaltyOverride")} value={`${quote.chargeContext.penaltyRateOverride}%`} />}
      </div>}
      {quote.chargeContext?.penaltyRate != null && <div className="flex justify-between gap-3 text-sm text-orange-700 dark:text-orange-300"><span>{t(quote.chargeContext.penaltyBasis === "principal" || quote.chargeContext.penaltyBasis === "principal_plus_interest_due" ? "oneTimePenaltyRate" : "penaltyRate")}</span><span className="font-medium tabular-nums">{quote.chargeContext.penaltyRate}%</span></div>}
      <div className="mt-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-3 dark:border-emerald-900 dark:bg-emerald-950/40">
        <p className="text-xs text-muted">{t("workspace.lines.net")}</p>
        <p className="mt-1 break-words text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">{money(quote.netPayable)}</p>
      </div>
      {quote.renewal && (
        <div className="grid gap-2 rounded-lg border border-brand/20 bg-surface-muted p-3">
          <Fact label={t("renewalPrincipal")} value={money(quote.renewal.principal)} />
          <Fact label={t("renewalPayout")} value={money(quote.renewal.payout)} />
          {nextRate != null && <Fact label={t("workspace.rate")} value={t("workspace.rateValue", { rate: nextRate })} />}
          {tenure.some((value) => value != null) && <Fact label={t("workspace.tenure")} value={t("renewalTenure", { years: tenure[0] ?? 0, months: tenure[1] ?? 0, days: tenure[2] ?? 0 })} />}
          {termDate && <Fact label={t("workspace.maturity")} value={termDate} />}
          {nextAmount != null && <Fact label={t("maturityAmount")} value={money(nextAmount)} />}
          {slabId != null && <Fact label={t("renewalSlab")} value={[`#${slabId}`, slabMin != null && slabMax != null ? `${slabMin}–${slabMax} ${slabUnit}` : "", [from, until].filter(Boolean).join(" – ")].filter(Boolean).join(" · ")} />}
          {schedule.length > 0 && (
            <details className="border-t border-border pt-2 text-sm">
              <summary className="cursor-pointer font-medium text-foreground focus-visible:outline-2 focus-visible:outline-brand">{t("renewalSchedule")}</summary>
              <div className="mt-2 grid max-h-48 gap-1 overflow-auto">
                {schedule.map((entry, index) => <Fact key={`${entry.date}-${index}`} label={entry.date} value={money(entry.value)} />)}
              </div>
            </details>
          )}
        </div>
      )}
      {quote.expiresOn && <p className="text-xs text-muted">{t("workspace.validUntil")}: {dateLabel(quote.expiresOn)}</p>}
      {quote.quoteId ? (
        <details className="text-xs text-muted"><summary className="cursor-pointer">{t("workspace.quoteReference")}</summary><p className="mt-1 break-all">
          {quote.quoteId}
        </p></details>
      ) : null}
      {quote.chargeContext?.bandId != null ? <p className="text-xs text-muted">{t("chargeContext", { slab: String(quote.chargeContext.slabId ?? "—"), band: String(quote.chargeContext.bandId), rate: quote.chargeContext.penaltyRate == null ? "—" : String(quote.chargeContext.penaltyRate) })}</p> : null}
    </>
  );
}
