"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { Search, Wallet, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { showToast } from "@/components/ui/toast";
import { SAVINGS_DEPOSIT_TYPE } from "@/features/deposits/savings/deposit-account.constants";
import type { SavingsCustomerAccount } from "@/features/deposits/savings-transaction/types/savings-transaction.types";

const AccountPickerModal = dynamic(
  () => import("@/features/lookups").then((mod) => mod.SavingsAccountPickerModal),
  { ssr: false },
);
import {
  initialChargeAmounts,
  isDefaultSelected,
  shortAccounts,
  type ChargeAmountMap,
} from "../charge-posting.rules";
import { fetchChargeCalculation, isChargeClientError } from "../services/charge-posting-client";
import type { ChargeRow } from "../types/charge-posting.types";
import { ChargePostConfirm } from "./ChargePostConfirm";
import { ChargePostSummary, ChargeRowsTable } from "./ChargeRowsEditor";
import { useChargeFormat } from "./useChargeFormat";
import { useChargePost } from "./useChargePost";

type SingleChargePanelProps = {
  chargeDate: string;
};

export function SingleChargePanel({ chargeDate }: SingleChargePanelProps) {
  const { t, money, date } = useChargeFormat();
  const [account, setAccount] = useState<SavingsCustomerAccount | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerOpened, setPickerOpened] = useState(false);
  const [calcState, setCalcState] = useState<{
    key: string;
    rows: ChargeRow[];
    amounts: ChargeAmountMap;
    selected: string[];
    error: string | null;
  }>({ key: "", rows: [], amounts: {}, selected: [], error: null });
  const [reloadKey, setReloadKey] = useState(0);
  const flow = useChargePost("single", chargeDate, () => setReloadKey((key) => key + 1));

  const requestKey = account && chargeDate ? `${account.accountId}:${chargeDate}:${reloadKey}` : "";

  useEffect(() => {
    if (!requestKey || !account) return;
    let cancelled = false;
    fetchChargeCalculation({ mode: "single", accountId: account.accountId, chargeDate }, reloadKey)
      .then((result) => {
        if (cancelled) return;
        setCalcState({
          key: requestKey,
          rows: result.items,
          amounts: initialChargeAmounts(result.items),
          selected: result.items.filter(isDefaultSelected).map((row) => row.rowKey),
          error: null,
        });
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setCalcState({
          key: requestKey,
          rows: [],
          amounts: {},
          selected: [],
          error: isChargeClientError(reason) ? reason.message : t("loadFailed"),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [account, chargeDate, reloadKey, requestKey, t]);

  const settled = Boolean(requestKey) && calcState.key === requestKey;
  const loading = Boolean(requestKey) && !settled;
  const rows = useMemo(() => (settled ? calcState.rows : []), [calcState.rows, settled]);
  const amounts = useMemo(() => (settled ? calcState.amounts : {}), [calcState.amounts, settled]);
  const selected = useMemo(() => (settled ? calcState.selected : []), [calcState.selected, settled]);
  const error = settled ? calcState.error : null;

  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const selectedRows = useMemo(() => rows.filter((row) => selectedSet.has(row.rowKey)), [rows, selectedSet]);
  const short = useMemo(() => shortAccounts(selectedRows, amounts), [amounts, selectedRows]);
  const available = rows[0]?.availableBalance ?? account?.currentBalance ?? null;

  function choose(picked: SavingsCustomerAccount) {
    if (picked.depositTypeCd !== SAVINGS_DEPOSIT_TYPE) {
      showToast(t("single.savingsOnly"), "error");
      return;
    }
    setPickerOpen(false);
    setAccount(picked);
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
                  ["available", money(available)],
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
          <ChargeRowsTable
            rows={rows}
            amounts={amounts}
            onAmountChange={(key, value) =>
              setCalcState((current) => ({
                ...current,
                amounts: { ...current.amounts, [key]: value },
              }))
            }
            selectedKeys={selected}
            onSelectionChange={(nextSelected) =>
              setCalcState((current) => ({ ...current, selected: nextSelected }))
            }
            shortAccountIds={short}
            showAccount={false}
            title={t("single.tableTitle")}
            description={t("single.tableDescription", {
              scheme: account.schemeName || t("dash"),
              date: date(chargeDate),
            })}
            loading={loading}
            error={error}
            onRetry={() => setReloadKey((key) => key + 1)}
            emptyTitle={t("single.noChargesTitle")}
            emptyMessage={t("single.noChargesMessage")}
          />
          {rows.length > 0 ? (
            <ChargePostSummary
              rows={selectedRows}
              amounts={amounts}
              shortCount={short.size}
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
      <ChargePostConfirm
        open={flow.confirmOpen}
        rows={selectedRows}
        amounts={amounts}
        chargeDate={chargeDate}
        onClose={() => flow.setConfirmOpen(false)}
        onConfirm={() => flow.post(selectedRows, amounts)}
      />
    </div>
  );
}
