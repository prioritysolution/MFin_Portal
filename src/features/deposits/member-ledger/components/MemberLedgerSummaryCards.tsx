"use client";

import { ArrowDownLeft, ArrowUpRight, Info, Scale, Wallet } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Skeleton } from "@/components/ui/Skeleton";
import type { MemberLedgerSummary } from "../types/member-ledger.types";

type MemberLedgerSummaryCardsProps = {
  summary: MemberLedgerSummary | null;
  currentBalance: number | null;
  isGroupOwnedAccount: boolean;
  hasDateRange: boolean;
  loading: boolean;
};

export function MemberLedgerSummaryCards({
  summary,
  currentBalance,
  isGroupOwnedAccount,
  hasDateRange,
  loading,
}: MemberLedgerSummaryCardsProps) {
  const t = useTranslations("deposits.memberLedger");
  const format = useFormatter();

  const money = (value: number | null | undefined) =>
    value == null
      ? t("dash")
      : format.number(value, {
          style: "currency",
          currency: "INR",
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });

  if (loading && !summary) {
    return (
      <div className="grid grid-cols-2 gap-2 @[800px]:grid-cols-4" aria-busy="true">
        {[0, 1, 2, 3].map((idx) => (
          <Card key={idx} className="!p-3.5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="mt-2.5 h-6 w-28" />
          </Card>
        ))}
      </div>
    );
  }

  const cards = [
    {
      id: "opening",
      label: t("summary.opening"),
      value: summary ? money(summary.openingBalance) : t("dash"),
      icon: Wallet,
      chipClass: "bg-surface-muted text-muted",
      valueClass: "text-foreground",
    },
    {
      id: "credit",
      label: t("summary.totalDeposits"),
      value: summary ? money(summary.totalCredit) : t("dash"),
      icon: ArrowDownLeft,
      chipClass: "bg-brand-soft text-brand-ink",
      valueClass: "text-brand-ink",
    },
    {
      id: "debit",
      label: t("summary.totalWithdrawals"),
      value: summary ? money(summary.totalDebit) : t("dash"),
      icon: ArrowUpRight,
      chipClass: "bg-accent-rose-soft text-rose-700 dark:bg-rose-950/50 dark:text-rose-300",
      valueClass: "text-rose-700 dark:text-rose-300",
    },
    {
      id: "closing",
      label: hasDateRange ? t("summary.periodClosing") : t("summary.closing"),
      value: summary ? money(summary.closingBalance) : t("dash"),
      icon: Scale,
      chipClass: "bg-accent-blue-soft text-blue-700 dark:bg-blue-950/50 dark:text-blue-300",
      valueClass: "text-blue-700 dark:text-blue-300",
    },
  ];

  const showHistoricalComparison =
    summary != null &&
    currentBalance != null &&
    (hasDateRange || Math.abs(summary.closingBalance - currentBalance) > 0.005);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      <div className="grid grid-cols-2 gap-2 @[800px]:grid-cols-4">
        {cards.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.id} className="min-w-0 !p-3">
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-medium text-muted">{item.label}</span>
                <span
                  aria-hidden="true"
                  className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${item.chipClass}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
              </div>
              <p className={`mt-1 break-words text-base font-semibold tabular-nums ${item.valueClass}`}>
                {item.value}
              </p>
            </Card>
          );
        })}
      </div>

      {summary ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone="success" caps={false}>
              {t("summary.postedCount", { count: summary.postedCount })}
            </Badge>
            <Badge tone="warning" caps={false}>
              {t("summary.pendingCount", { count: summary.pendingCount })}
            </Badge>
            <Badge tone="danger" caps={false}>
              {t("summary.rejectedCount", { count: summary.rejectedCount })}
            </Badge>
          </div>
          {showHistoricalComparison ? (
            <span className="inline-flex items-center gap-1.5 text-muted">
              <Info className="h-3.5 w-3.5 shrink-0 text-blue-600 dark:text-blue-400" aria-hidden="true" />
              <span>
                {t("summary.currentBalanceComparison", {
                  current: money(currentBalance),
                })}
              </span>
            </span>
          ) : null}
        </div>
      ) : isGroupOwnedAccount ? (
        <p className="flex items-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 py-2 text-xs text-muted">
          <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{t("summary.groupSummaryUnavailable")}</span>
        </p>
      ) : null}
    </div>
  );
}
