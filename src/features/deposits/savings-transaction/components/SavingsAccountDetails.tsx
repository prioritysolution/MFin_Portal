"use client";

import { memo } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { parseYmd } from "@/features/deposits/savings/deposit-account.rules";
import type {
  SavingsAccountBalance,
  SavingsCustomerAccount,
} from "../types/savings-transaction.types";

type SavingsAccountDetailsProps = {
  selected: SavingsCustomerAccount;
  balance: SavingsAccountBalance | null;
  currentBalance: number | null;
  balanceError: boolean;
  postingVouchers: boolean;
  writesEnabled: boolean;
  money: (value: number | null) => string;
  onPostVouchers: () => void;
  onRetryBalance: () => void;
};

export const SavingsAccountDetails = memo(function SavingsAccountDetails({
  selected,
  balance,
  currentBalance,
  balanceError,
  postingVouchers,
  writesEnabled,
  money,
  onPostVouchers,
  onRetryBalance,
}: SavingsAccountDetailsProps) {
  const t = useTranslations("deposits.savingsTransaction");
  const format = useFormatter();

  const startDate = balance?.startDate ?? null;
  const parsedStartDate = startDate ? parseYmd(startDate) : null;

  return (
    <>
      <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-background p-3 text-sm sm:col-span-2 sm:grid-cols-4">
        <p>
          <span className="block text-muted">{t("form.applNo")}</span>
          {selected.applNo || "—"}
        </p>
        <p>
          <span className="block text-muted">{t("form.accountNo")}</span>
          {selected.fullAccountNo || "—"}
        </p>
        <p>
          <span className="block text-muted">{t("form.holder")}</span>
          {selected.holderName || "—"}
        </p>
        <p>
          <span className="block text-muted">{t("picker.columns.group")}</span>
          {selected.groupName || "—"}
        </p>
        <p>
          <span className="block text-muted">{t("form.groupId")}</span>
          {selected.groupId ?? "—"}
        </p>
        <p>
          <span className="block text-muted">{t("form.groupCode")}</span>
          {selected.groupCode || "—"}
        </p>
        <p>
          <span className="block text-muted">{t("form.scheme")}</span>
          {[selected.schemeCode, selected.schemeName].filter(Boolean).join(" · ") || "—"}
        </p>
        <p>
          <span className="block text-muted">{t("form.depositType")}</span>
          {selected.depositTypeDesc || "—"}
        </p>
        <p>
          <span className="block text-muted">{t("form.accountStatus")}</span>
          {balance?.statusDesc || selected.statusDesc || "—"}
        </p>
        <p>
          <span className="block text-muted">{t("form.balance")}</span>
          {money(currentBalance)}
        </p>
        <p>
          <span className="block text-muted">{t("form.available")}</span>
          {money(balance?.availableBalance ?? selected.availableBalance)}
        </p>
        <p>
          <span className="block text-muted">{t("form.pending")}</span>
          {balance?.pendingCount ?? "—"}
        </p>
        <p>
          <span className="block text-muted">{t("form.pendingWithdrawals")}</span>
          {money(balance?.pendingWithdrawals ?? null)}
        </p>
        <p>
          <span className="block text-muted">{t("form.minimumBalance")}</span>
          {money(balance?.minBalance ?? null)}
        </p>
        {balance?.depositRemaining != null ? (
          <p>
            <span className="block text-muted">{t("form.depositRemaining")}</span>
            {money(balance.depositRemaining)}
          </p>
        ) : null}
        <p>
          <span className="block text-muted">{t("form.branch")}</span>
          {selected.branchName || "—"}
        </p>
        <p>
          <span className="block text-muted">{t("form.startDate")}</span>
          {parsedStartDate
            ? format.dateTime(parsedStartDate, {
                day: "2-digit",
                month: "2-digit",
                year: "numeric",
              })
            : "—"}
        </p>
        {balance && balance.vouchersMissing > 0 ? (
          <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 sm:col-span-4">
            <p className="text-sm text-muted">
              {t("form.vouchersMissing", { count: balance.vouchersMissing })}
            </p>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={postingVouchers}
              disabled={!writesEnabled}
              onClick={onPostVouchers}
            >
              {postingVouchers ? t("form.postingVouchers") : t("form.postVouchers")}
            </Button>
          </div>
        ) : null}
      </div>
      {balanceError ? (
        <div className="sm:col-span-2">
          <Alert tone="error">{t("form.balanceRequired")}</Alert>
          <Button type="button" size="sm" variant="secondary" onClick={onRetryBalance}>
            {t("form.retryBalance")}
          </Button>
        </div>
      ) : null}
    </>
  );
});
