"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { Info, Search, Wallet, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { showToast } from "@/components/ui/toast";
import { SAVINGS_DEPOSIT_TYPE } from "@/features/deposits/savings/deposit-account.constants";
import type { SavingsCustomerAccount } from "@/features/deposits/savings-transaction/types/savings-transaction.types";

const AccountPickerModal = dynamic(
  () => import("@/features/lookups").then((mod) => mod.SavingsAccountPickerModal),
  { ssr: false },
);
import { initialAmounts, isPostable, parseAmount, type AmountMap } from "../interest-posting.rules";
import { fetchInterestCalculation, isInterestClientError } from "../services/interest-posting-client";
import type { InterestRow } from "../types/interest-posting.types";
import { InterestPostConfirm } from "./InterestPostConfirm";
import { InterestPostSummary, InterestRowsTable } from "./InterestRowsEditor";
import { useInterestFormat } from "./useInterestFormat";
import { useInterestPost } from "./useInterestPost";

type SingleInterestPanelProps = {
  asOnDate: string;
  postingDate: string;
};

export function SingleInterestPanel({ asOnDate, postingDate }: SingleInterestPanelProps) {
  const { t, money, date } = useInterestFormat();
  const [account, setAccount] = useState<SavingsCustomerAccount | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerOpened, setPickerOpened] = useState(false);
  const [calcState, setCalcState] = useState<{
    key: string;
    rows: InterestRow[];
    amounts: AmountMap;
    error: string | null;
  }>({ key: "", rows: [], amounts: {}, error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const flow = useInterestPost("single", asOnDate, postingDate, () => setReloadKey((key) => key + 1));

  const requestKey = account && asOnDate ? `${account.accountId}:${asOnDate}:${reloadKey}` : "";

  useEffect(() => {
    if (!requestKey || !account) return;
    let cancelled = false;
    fetchInterestCalculation({ mode: "single", accountId: account.accountId, asOnDate }, reloadKey)
      .then((result) => {
        if (cancelled) return;
        setCalcState({
          key: requestKey,
          rows: result.items,
          amounts: initialAmounts(result.items),
          error: null,
        });
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setCalcState({
          key: requestKey,
          rows: [],
          amounts: {},
          error: isInterestClientError(reason) ? reason.message : t("loadFailed"),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [account, asOnDate, reloadKey, requestKey, t]);

  const settled = Boolean(requestKey) && calcState.key === requestKey;
  const loading = Boolean(requestKey) && !settled;
  const rows = useMemo(() => (settled ? calcState.rows : []), [calcState.rows, settled]);
  const amounts = useMemo(() => (settled ? calcState.amounts : {}), [calcState.amounts, settled]);
  const error = settled ? calcState.error : null;

  const postable = useMemo(() => rows.filter(isPostable), [rows]);
  const upToDate = rows.length > 0 && postable.length === 0 ? rows[0] : null;
  const total = postable.reduce((sum, row) => sum + (parseAmount(amounts[row.accountId]) ?? 0), 0);

  function choose(selected: SavingsCustomerAccount) {
    if (selected.depositTypeCd !== SAVINGS_DEPOSIT_TYPE) {
      showToast(t("single.savingsOnly"), "error");
      return;
    }
    setPickerOpen(false);
    setAccount(selected);
    flow.setRemarks("");
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)] sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand">
            <Wallet className="h-5 w-5" aria-hidden />
          </span>
          {account ? (
            <dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-6 gap-y-2 text-sm lg:grid-cols-4">
              {(
                [
                  ["account", account.fullAccountNo || account.applNo],
                  ["holder", account.holderName],
                  ["scheme", account.schemeName],
                  ["balance", money(account.currentBalance)],
                ] as const
              ).map(([key, value]) => (
                <div key={key} className="min-w-0">
                  <dt className="text-xs text-muted">{t(`single.${key}`)}</dt>
                  <dd className="truncate font-semibold text-foreground">{value || t("dash")}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-foreground">{t("single.emptyTitle")}</p>
              <p className="text-sm text-muted">{t("single.emptyMessage")}</p>
            </div>
          )}
          <div className="flex shrink-0 gap-2">
            <Button type="button" icon={Search} onClick={() => { setPickerOpened(true); setPickerOpen(true); }}>
              {account ? t("single.change") : t("single.choose")}
            </Button>
            {account ? (
              <Button
                type="button"
                variant="secondary"
                icon={X}
                onClick={() => {
                  setAccount(null);
                  flow.setRemarks("");
                }}
              >
                {t("single.clear")}
              </Button>
            ) : null}
          </div>
        </div>
      </section>

      {account ? (
        <>
          {upToDate ? (
            <p className="flex items-start gap-2 rounded-2xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {upToDate.lastPostedDate
                ? t("single.upToDate", { date: date(upToDate.lastPostedDate), asOn: date(asOnDate) })
                : t("single.notDue", { asOn: date(asOnDate) })}
            </p>
          ) : null}
          <InterestRowsTable
            rows={rows}
            amounts={amounts}
            onAmountChange={(id, value) =>
              setCalcState((current) => ({
                ...current,
                amounts: { ...current.amounts, [id]: value },
              }))
            }
            title={t("single.tableTitle")}
            description={t("single.tableDescription", { asOn: date(asOnDate) })}
            loading={loading}
            error={error}
            onRetry={() => setReloadKey((key) => key + 1)}
            emptyTitle={t("single.noInterestTitle")}
            emptyMessage={t("single.noInterestMessage")}
          />
          {postable.length > 0 ? (
            <InterestPostSummary
              rows={postable}
              amounts={amounts}
              remarks={flow.remarks}
              onRemarksChange={flow.setRemarks}
              posting={flow.posting}
              onPost={() => flow.setConfirmOpen(true)}
            />
          ) : null}
        </>
      ) : null}

      {(pickerOpen || pickerOpened) ? (
        <AccountPickerModal
          open={pickerOpen}
          selectedAccountId={account?.accountId ?? null}
          onClose={() => setPickerOpen(false)}
          onSelect={choose}
        />
      ) : null}
      <InterestPostConfirm
        open={flow.confirmOpen}
        count={postable.length}
        total={total}
        asOnDate={asOnDate}
        postingDate={postingDate}
        onClose={() => flow.setConfirmOpen(false)}
        onConfirm={() => flow.post(postable, amounts)}
      />
    </div>
  );
}
