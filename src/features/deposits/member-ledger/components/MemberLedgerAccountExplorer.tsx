"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Landmark, PiggyBank, Search, Users, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Skeleton } from "@/components/ui/Skeleton";
import { getAccountDisplayNumber, type LedgerAccountItem } from "../member-ledger.utils";
import type { MemberLedgerSectionKey } from "../types/member-ledger.types";

type MemberLedgerAccountExplorerProps = {
  tab: MemberLedgerSectionKey;
  accounts: LedgerAccountItem[];
  accountsTotal: number;
  accountsHasMore: boolean;
  loading: boolean;
  selectedAccountId: number | null;
  selectedAccount: LedgerAccountItem | null;
  searchKeyword: string;
  groupMemberLimitReached: boolean;
  groupSection?: { totalBalance: number | null; unknownCount: number } | null;
  mobileOpen: boolean;
  onToggleMobile: (open: boolean) => void;
  onSearchChange: (value: string) => void;
  onSelectAccount: (accountId: number) => void;
  onLoadMore: () => void;
};

export function MemberLedgerAccountExplorer({
  tab,
  accounts,
  accountsTotal,
  accountsHasMore,
  loading,
  selectedAccountId,
  selectedAccount,
  searchKeyword,
  groupMemberLimitReached,
  groupSection,
  mobileOpen,
  onToggleMobile,
  onSearchChange,
  onSelectAccount,
  onLoadMore,
}: MemberLedgerAccountExplorerProps) {
  const t = useTranslations("deposits.memberLedger");
  const format = useFormatter();
  const desktopRef = useRef<HTMLElement>(null);
  const [availableHeight, setAvailableHeight] = useState<number | null>(null);

  useEffect(() => {
    const main = desktopRef.current?.closest("main");
    if (!main) return;
    let active = true;
    const update = () => { if (active) setAvailableHeight(Math.max(0, main.clientHeight - 32)); };
    queueMicrotask(update);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
    observer?.observe(main);
    window.addEventListener("resize", update);
    return () => { active = false; observer?.disconnect(); window.removeEventListener("resize", update); };
  }, []);

  const SectionIcon = tab === "term" ? Landmark : PiggyBank;

  const money = (value: number | null | undefined) =>
    value == null
      ? t("dash")
      : format.number(value, {
          style: "currency",
          currency: "INR",
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });

  const selectedLabel = selectedAccount
    ? `${getAccountDisplayNumber(selectedAccount) || t("dash")} · ${
        selectedAccount.holderName || selectedAccount.primaryName || t("dash")
      }`
    : t("selectAccount");

  const explorerBody = (
    <div className="flex min-h-0 min-w-0 flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">{t("explorer.title")}</h2>
          <p className="text-xs text-muted">
            {t("explorer.matchingCount", { count: accountsTotal })}
          </p>
        </div>
        <Badge tone="neutral" caps={false}>
          {format.number(accountsTotal)}
        </Badge>
      </div>

      {groupSection ? (
        <div className="shrink-0 rounded-lg border border-border bg-surface-muted/50 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            <span className="text-muted">{t("summary.groupBalance")}</span>
            <strong className="tabular-nums text-foreground">{money(groupSection.totalBalance)}</strong>
          </div>
          {groupSection.unknownCount > 0 ? <p className="mt-1 text-amber-700 dark:text-amber-300">{t("summary.groupBalanceIncomplete", { count: groupSection.unknownCount })}</p> : null}
        </div>
      ) : null}

      <div className="relative shrink-0">
        <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-soft" aria-hidden="true" />
        <Input autoComplete="off" value={searchKeyword} onChange={(event) => onSearchChange(event.target.value)} placeholder={t("search.placeholder")} aria-label={t("search.label")} className="ps-9 pe-9" />
        {searchKeyword ? (
          <button type="button" onClick={() => onSearchChange("")} aria-label={t("search.clear")} title={t("search.clear")} className="absolute end-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40">
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {groupMemberLimitReached ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
          {t("explorer.groupMemberLimitHint")}
        </p>
      ) : null}

      {loading && accounts.length === 0 ? (
        <div className="space-y-2" aria-busy="true" aria-label={t("loading")}>
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="rounded-xl border border-border bg-surface-muted/40 p-3">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="mt-2 h-3 w-40" />
              <Skeleton className="mt-2 h-4 w-20" />
            </div>
          ))}
        </div>
      ) : !loading && accounts.length === 0 ? (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-xl border border-dashed border-border bg-surface-muted/60 px-3 py-3"
        >
          <span
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-ink"
          >
            <SectionIcon className="h-4 w-4" />
          </span>
          <p className="text-xs text-muted">{t("noAccounts")}</p>
        </div>
      ) : (
        <ul
          className="max-h-[50dvh] min-h-0 space-y-1.5 overflow-y-auto overscroll-contain pe-0.5 @[960px]:max-h-none"
          aria-label={t("explorer.listLabel")}
        >
          {accounts.map((row) => {
            const active = row.accountId === selectedAccountId;
            const title = getAccountDisplayNumber(row);
            const holder = row.holderName || row.primaryName || t("dash");
            return (
              <li key={row.accountId}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectAccount(row.accountId)}
                  className={`w-full cursor-pointer rounded-xl border px-3 py-2.5 text-start transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                    row.isClosed && !active ? "opacity-75" : ""
                  } ${
                    active
                      ? "border-brand bg-brand-soft/60 shadow-xs"
                      : "border-border/70 bg-surface hover:border-border-strong hover:bg-surface-muted/70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-foreground">
                      {title || t("dash")}
                    </span>
                    <Badge
                      tone={row.isClosed ? "neutral" : row.statusCd === 1 ? "success" : "warning"}
                      caps={false}
                      className="shrink-0"
                    >
                      {row.isClosed ? t("closed") : row.statusDesc || t("explorer.active")}
                    </Badge>
                  </div>

                  <p className="mt-1 truncate text-xs font-medium text-foreground/90">{holder}</p>

                  {row.schemeName ? (
                    <p className="mt-0.5 truncate text-[11px] text-muted">
                      {[row.schemeCode, row.schemeName].filter(Boolean).join(" · ")}
                    </p>
                  ) : null}

                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-border/50 pt-1.5">
                    <span className="inline-flex min-w-0 items-center gap-1 text-[11px] text-muted">
                      {row.groupName ? (
                        <>
                          <Users className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span className="truncate">{row.groupName}</span>
                        </>
                      ) : (
                        <span className="truncate">{row.branchName || t("dash")}</span>
                      )}
                    </span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-foreground">
                      {money(row.currentBalance)}
                    </span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {accountsHasMore ? (
        <div className="flex flex-col gap-1.5 pt-1">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={loading}
            onClick={onLoadMore}
            className="w-full justify-center"
          >
            {t("explorer.loadMore", {
              loaded: accounts.length,
              total: accountsTotal,
            })}
          </Button>
        </div>
      ) : accounts.length > 0 ? (
        <p className="text-center text-[11px] text-muted">
          {t("explorer.showingRange", {
            loaded: accounts.length,
            total: accountsTotal,
          })}
        </p>
      ) : null}
    </div>
  );

  return (
    <>
      {/* Mobile / Tablet collapsible account selector */}
      <div className="@[960px]:hidden">
        <Card className="!p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                {t("explorer.title")} ({format.number(accountsTotal)})
              </p>
              <p className="truncate text-sm font-semibold text-foreground">{selectedLabel}</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={mobileOpen ? ChevronUp : ChevronDown}
              aria-expanded={mobileOpen}
              onClick={() => onToggleMobile(!mobileOpen)}
            >
              {mobileOpen ? t("explorer.hideAccounts") : t("explorer.chooseAccount")}
            </Button>
          </div>
          {mobileOpen ? <div className="mt-3 border-t border-border pt-3">{explorerBody}</div> : null}
        </Card>
      </div>

      {/* Desktop sticky/compact sidebar explorer */}
      <aside ref={desktopRef} className="hidden min-w-0 @[960px]:block" style={{ maxHeight: availableHeight == null ? "calc(100dvh - 12rem)" : availableHeight }} aria-label={t("explorer.title")}>
        <Card className="flex min-h-0 flex-col [max-height:inherit] !p-3">{explorerBody}</Card>
      </aside>
    </>
  );
}
