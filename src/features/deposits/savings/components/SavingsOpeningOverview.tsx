"use client";

import { CheckCircle2, CircleAlert, Wallet } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

type Item = { id: number; label: string; ready: boolean };
type SummarySection = { title: string; rows: { label: string; value: string }[] };

export function SavingsOpeningProgress({ items }: { items: Item[] }) {
  const t = useTranslations("deposits.savings.form.openingWorkspace");
  const current = items.findIndex((item) => !item.ready);
  return <nav aria-label={t("progress")}><ol className="grid grid-cols-2 gap-2 lg:grid-cols-4">
    {items.map((item, index) => <li key={item.id}><a href={`#deposit-account-section-${item.id}`} aria-current={index === current ? "step" : undefined} className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-brand ${item.ready ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200" : index === current ? "border-brand bg-brand-soft text-brand-ink" : "border-border bg-surface text-muted"}`}>
      {item.ready ? <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden /> : <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-current text-xs">{index + 1}</span>}<span className="min-w-0 break-words">{item.label}</span>
    </a></li>)}
  </ol></nav>;
}

export function SavingsOpeningOverview({ amount, rate, minimum, items, sections, projection, overviewRows, hideOpeningMetrics = false }: { amount: number; rate: string; minimum: number | null; items: Item[]; sections: SummarySection[]; projection?: ReactNode; overviewRows?: { label: string; value: string }[]; hideOpeningMetrics?: boolean }) {
  const t = useTranslations("deposits.savings.form");
  const f = useFormatter();
  const money = (value: number) => f.number(value, { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const content = <div className="space-y-4">
    {!hideOpeningMetrics && <><div className="rounded-lg bg-emerald-50 p-3 dark:bg-emerald-950/40"><div className="flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-200"><Wallet className="h-4 w-4" aria-hidden />{t("sb.opening")}</div><p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-800 dark:text-emerald-200">{money(Number.isFinite(amount) && amount >= 0 ? amount : 0)}</p></div>
    <div className="grid grid-cols-2 gap-2 text-sm"><div className="rounded-lg bg-violet-50 p-3 dark:bg-violet-950/40"><p className="text-xs text-muted">{t("sb.roi")}</p><p className="font-semibold tabular-nums text-violet-800 dark:text-violet-200">{rate ? `${rate}%` : "—"}</p></div><div className="rounded-lg bg-cyan-50 p-3 dark:bg-cyan-950/40"><p className="text-xs text-muted">{t("schemeMinBalance")}</p><p className="break-words font-semibold tabular-nums text-cyan-800 dark:text-cyan-200">{minimum != null ? money(minimum) : "—"}</p></div></div></>}
    {overviewRows && <dl className="space-y-1.5">{overviewRows.map((row) => <div key={row.label} className="flex justify-between gap-3 text-xs"><dt className="text-muted">{row.label}</dt><dd className="min-w-0 break-words text-end font-medium text-foreground">{row.value}</dd></div>)}</dl>}
    <div><h3 className="text-sm font-semibold text-foreground">{t("openingWorkspace.checklist")}</h3><ul className="mt-2 space-y-1">{items.map((item) => <li key={item.id}><a href={`#deposit-account-section-${item.id}`} className="flex items-start gap-2 rounded px-1 py-1 text-sm hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-brand">{item.ready ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-300" aria-hidden /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden />}<span className="min-w-0 break-words">{item.label}</span><span className="sr-only">{item.ready ? t("openingWorkspace.complete") : t("openingWorkspace.incomplete")}</span></a></li>)}</ul></div>
    <details className="border-t border-border pt-3"><summary className="cursor-pointer text-sm font-semibold text-foreground">{t("openingWorkspace.fullReview")}</summary><div className="mt-3 space-y-3">{sections.map((section) => <section key={section.title}><h4 className="text-xs font-semibold text-foreground">{section.title}</h4><dl className="mt-1 space-y-1">{section.rows.map((row) => <div key={row.label} className="flex justify-between gap-3 text-xs"><dt className="text-muted">{row.label}</dt><dd className="min-w-0 break-words text-end text-foreground">{row.value}</dd></div>)}</dl></section>)}</div></details>
  </div>;
  return <aside className="min-w-0 space-y-3 xl:sticky xl:top-4 xl:col-span-4">{projection}<div className="hidden rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)] xl:block"><h2 className="mb-3 text-base font-semibold text-foreground">{t("stepSummary")}</h2>{content}</div><details className="rounded-xl border border-border bg-surface p-4 xl:hidden"><summary className="cursor-pointer text-sm font-semibold text-foreground">{t("stepSummary")}</summary><div className="mt-3">{content}</div></details></aside>;
}
