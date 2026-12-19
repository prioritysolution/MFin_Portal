"use client";

import { useId, useMemo, useState } from "react";
import { BarChart3, TrendingUp } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { CollapsibleCard } from "@/components/shared/CollapsibleCard";
import { Alert } from "@/components/ui/Alert";
import { Skeleton } from "@/components/ui/Skeleton";
import { parseYmd } from "@/features/deposits/savings/deposit-account.rules";
import type { LedgerTrendPoint } from "../member-ledger.utils";
import type { MemberLedgerSummary } from "../types/member-ledger.types";

type MemberLedgerAnalyticsProps = {
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  summary: MemberLedgerSummary | null;
  trendPoints: LedgerTrendPoint[];
  trendTruncated: boolean;
  loading: boolean;
  error: string | null;
  isGroupOwnedAccount: boolean;
};

const SVG_W = 420;
const SVG_H = 156;
const PAD_L = 46;
const PAD_R = 14;
const PAD_T = 14;
const PAD_B = 24;

export function MemberLedgerAnalytics({
  expanded,
  onExpandedChange,
  summary,
  trendPoints,
  trendTruncated,
  loading,
  error,
  isGroupOwnedAccount,
}: MemberLedgerAnalyticsProps) {
  const t = useTranslations("deposits.memberLedger");
  const format = useFormatter();
  const gradientId = useId();
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const money = (value: number) =>
    format.number(value, {
      style: "currency",
      currency: "INR",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });

  const compactMoney = (value: number) =>
    format.number(value, {
      notation: "compact",
      maximumFractionDigits: 1,
    });

  const formatShortDate = (value: string) => {
    const parsed = parseYmd(value);
    return parsed
      ? format.dateTime(parsed, { month: "short", day: "numeric" })
      : value;
  };

  const chartGeometry = useMemo(() => {
    if (trendPoints.length === 0) return null;
    const innerW = SVG_W - PAD_L - PAD_R;
    const innerH = SVG_H - PAD_T - PAD_B;
    const values = trendPoints.map((p) => p.balance);
    let minVal = Math.min(...values);
    let maxVal = Math.max(...values);
    if (minVal === maxVal) {
      const pad = minVal === 0 ? 100 : Math.abs(minVal) * 0.1;
      minVal = Math.max(0, minVal - pad);
      maxVal = maxVal + pad;
    }
    const span = maxVal - minVal || 1;
    const coords = trendPoints.map((point, idx) => {
      const x =
        trendPoints.length === 1
          ? PAD_L + innerW / 2
          : PAD_L + (idx / (trendPoints.length - 1)) * innerW;
      const y = PAD_T + innerH - ((point.balance - minVal) / span) * innerH;
      return { x, y, point };
    });
    const linePath = coords
      .map((c, idx) => `${idx === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(" ");
    const baselineY = PAD_T + innerH;
    const areaPath =
      coords.length >= 2
        ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${baselineY} L${coords[0].x.toFixed(1)},${baselineY} Z`
        : "";

    return { coords, linePath, areaPath, minVal, maxVal, midVal: (minVal + maxVal) / 2, baselineY };
  }, [trendPoints]);

  const activePoint =
    chartGeometry && hoveredIndex != null
      ? chartGeometry.coords[hoveredIndex] ?? null
      : chartGeometry?.coords[chartGeometry.coords.length - 1] ?? null;

  const credit = summary?.totalCredit ?? 0;
  const debit = summary?.totalDebit ?? 0;
  const netFlow = credit - debit;
  const maxFlow = Math.max(credit, debit, 1);
  const creditPct = Math.round((credit / maxFlow) * 100);
  const debitPct = Math.round((debit / maxFlow) * 100);

  return (
    <CollapsibleCard
      title={t("analytics.title")}
      expanded={expanded}
      onExpandedChange={onExpandedChange}
    >
      {error ? <Alert tone="error" className="mb-3">{error}</Alert> : null}

      {isGroupOwnedAccount ? (
        <p className="text-xs text-muted">{t("analytics.groupUnavailable")}</p>
      ) : (
        <div className="grid grid-cols-1 gap-3 @[700px]:grid-cols-2">
          {/* Balance Trend Line/Area Chart */}
          <div className="flex min-w-0 flex-col rounded-xl border border-border/80 bg-surface-muted/30 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <TrendingUp className="h-4 w-4 text-brand" aria-hidden="true" />
                <h3 className="text-xs font-semibold text-foreground">
                  {t("analytics.balanceTrend")}
                </h3>
              </div>
              {trendTruncated ? (
                <span className="text-[11px] text-muted">{t("analytics.latest200")}</span>
              ) : trendPoints.length > 0 ? (
                <span className="text-[11px] text-muted">
                  {t("analytics.pointsCount", { count: trendPoints.length })}
                </span>
              ) : null}
            </div>

            {loading ? (
              <Skeleton className="mt-3 h-36 w-full" />
            ) : !chartGeometry ? (
              <div className="flex min-h-16 items-center justify-center py-3 text-xs text-muted">
                {t("analytics.noTrendData")}
              </div>
            ) : (
              <>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="text-muted">
                    {activePoint
                      ? `${formatShortDate(activePoint.point.date)} · ${activePoint.point.transNo}`
                      : t("dash")}
                  </span>
                  <span className="font-semibold tabular-nums text-brand-ink">
                    {activePoint ? money(activePoint.point.balance) : t("dash")}
                  </span>
                </div>
                <svg
                  viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                  role="img"
                  aria-label={t("analytics.balanceTrend")}
                  className="mt-1 h-36 w-full overflow-visible"
                >
                  <defs>
                    <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--brand)" stopOpacity="0.24" />
                      <stop offset="100%" stopColor="var(--brand)" stopOpacity="0.02" />
                    </linearGradient>
                  </defs>

                  {[
                    { y: PAD_T, val: chartGeometry.maxVal },
                    { y: (PAD_T + chartGeometry.baselineY) / 2, val: chartGeometry.midVal },
                    { y: chartGeometry.baselineY, val: chartGeometry.minVal },
                  ].map((tick, idx) => (
                    <g key={idx}>
                      <line
                        x1={PAD_L}
                        x2={SVG_W - PAD_R}
                        y1={tick.y}
                        y2={tick.y}
                        stroke="var(--border)"
                        strokeDasharray="3 3"
                        strokeWidth="1"
                      />
                      <text
                        x={PAD_L - 6}
                        y={tick.y + 3}
                        textAnchor="end"
                        fill="var(--muted)"
                        fontSize="10"
                      >
                        {compactMoney(tick.val)}
                      </text>
                    </g>
                  ))}

                  {chartGeometry.areaPath ? (
                    <path d={chartGeometry.areaPath} fill={`url(#${gradientId})`} />
                  ) : null}

                  <path
                    d={chartGeometry.linePath}
                    fill="none"
                    stroke="var(--brand)"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />

                  {chartGeometry.coords.map((c, idx) => {
                    const showMarker =
                      chartGeometry.coords.length <= 24 ||
                      hoveredIndex === idx ||
                      idx === chartGeometry.coords.length - 1;
                    return (
                      <g key={c.point.transId}>
                        <circle
                          cx={c.x}
                          cy={c.y}
                          r={hoveredIndex === idx ? 4.5 : showMarker ? 3 : 2}
                          fill={hoveredIndex === idx ? "var(--brand-ink)" : "var(--surface)"}
                          stroke="var(--brand)"
                          strokeWidth={showMarker ? 2 : 0}
                          className="cursor-pointer"
                          tabIndex={0}
                          aria-label={`${formatShortDate(c.point.date)}: ${money(c.point.balance)}`}
                          onMouseEnter={() => setHoveredIndex(idx)}
                          onMouseLeave={() => setHoveredIndex(null)}
                          onFocus={() => setHoveredIndex(idx)}
                          onBlur={() => setHoveredIndex(null)}
                        />
                      </g>
                    );
                  })}

                  <text
                    x={PAD_L}
                    y={SVG_H - 4}
                    textAnchor="start"
                    fill="var(--muted)"
                    fontSize="10"
                  >
                    {formatShortDate(trendPoints[0].date)}
                  </text>
                  {trendPoints.length > 1 ? (
                    <text
                      x={SVG_W - PAD_R}
                      y={SVG_H - 4}
                      textAnchor="end"
                      fill="var(--muted)"
                      fontSize="10"
                    >
                      {formatShortDate(trendPoints[trendPoints.length - 1].date)}
                    </text>
                  ) : null}
                </svg>
              </>
            )}
          </div>

          {/* Deposits vs Withdrawals Comparison Chart */}
          <div className="flex min-w-0 flex-col justify-between rounded-xl border border-border/80 bg-surface-muted/30 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <BarChart3 className="h-4 w-4 text-brand" aria-hidden="true" />
                <h3 className="text-xs font-semibold text-foreground">
                  {t("analytics.flowComparison")}
                </h3>
              </div>
              {summary ? (
                <span
                  className={`text-xs font-semibold tabular-nums ${
                    netFlow >= 0 ? "text-brand-ink" : "text-rose-700 dark:text-rose-300"
                  }`}
                >
                  {t("analytics.netFlow", {
                    amount: `${netFlow >= 0 ? "+" : ""}${money(netFlow)}`,
                  })}
                </span>
              ) : null}
            </div>

            {!summary ? (
              <div className="flex min-h-16 items-center justify-center py-3 text-xs text-muted">
                {t("analytics.noFlowData")}
              </div>
            ) : (
              <div className="mt-3 flex flex-1 flex-col justify-center gap-3.5">
                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">{t("summary.totalDeposits")}</span>
                    <span className="font-semibold tabular-nums text-brand-ink">
                      {money(credit)}
                    </span>
                  </div>
                  <div className="h-3.5 w-full overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className="h-full rounded-full bg-brand transition-[width] duration-300"
                      style={{ width: `${credit > 0 ? Math.max(4, creditPct) : 0}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-foreground">
                      {t("summary.totalWithdrawals")}
                    </span>
                    <span className="font-semibold tabular-nums text-rose-700 dark:text-rose-300">
                      {money(debit)}
                    </span>
                  </div>
                  <div className="h-3.5 w-full overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className="h-full rounded-full bg-accent-rose transition-[width] duration-300"
                      style={{ width: `${debit > 0 ? Math.max(4, debitPct) : 0}%` }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2 border-t border-border/60 pt-2.5 text-center text-xs">
                  <div className="rounded-lg bg-surface px-2 py-1.5">
                    <p className="text-[11px] text-muted">{t("analytics.posted")}</p>
                    <p className="font-semibold tabular-nums text-foreground">
                      {format.number(summary.postedCount)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-surface px-2 py-1.5">
                    <p className="text-[11px] text-muted">{t("analytics.pending")}</p>
                    <p className="font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                      {format.number(summary.pendingCount)}
                    </p>
                  </div>
                  <div className="rounded-lg bg-surface px-2 py-1.5">
                    <p className="text-[11px] text-muted">{t("analytics.rejected")}</p>
                    <p className="font-semibold tabular-nums text-rose-700 dark:text-rose-300">
                      {format.number(summary.rejectedCount)}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </CollapsibleCard>
  );
}
