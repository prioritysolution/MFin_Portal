"use client";

import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/Form";
import { Link } from "@/i18n/navigation";
import { fetchDepositCandidates, isLosClientError } from "../services/los-client";
import type { DepositCandidate } from "../schemas/loan-deposit-freeze.schema";
import type { LoanFeePaymentResult } from "../schemas/loan-fee-payment.schema";
import type { LoanFeeChoice, PayableLoanFeeStage } from "../utils/loan-fees";

export function LoanFeePayment({ stage, amount, memberId, branchId, quoteKey, choice, onChange, disabled, error }: {
  stage: PayableLoanFeeStage;
  amount: number;
  memberId: number | null | undefined;
  branchId?: number | null;
  quoteKey: string;
  choice?: LoanFeeChoice | null;
  onChange: (choice: LoanFeeChoice | null) => void;
  disabled?: boolean;
  error?: string;
}) {
  const t = useTranslations("loanFees");
  const common = useTranslations("common");
  const format = useFormatter();
  const current = choice?.key === quoteKey ? choice : null;
  const [page, setPage] = useState(1);
  const [refresh, setRefresh] = useState(0);
  const [accounts, setAccounts] = useState<DepositCandidate[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const money = (value: number) => format.number(value, { style: "currency", currency: "INR" });

  useEffect(() => {
    if (current?.mode !== 4 || !memberId) return;
    const controller = new AbortController();
    fetchDepositCandidates({ member_id: memberId, branch_id: branchId ?? undefined, deposit_type_cd: 1, page, per_page: 50 }, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        const eligible = result.items.filter((item) => item.deposit_type_cd === 1 && item.is_primary_holder === true);
        setAccounts((previous) => page === 1 ? eligible : Array.from(new Map([...previous, ...eligible].map((item) => [item.deposit_account_id, item])).values()));
        setHasMore(result.hasMore);
      }).catch((reason: unknown) => {
        if (!controller.signal.aborted) setLoadError(isLosClientError(reason) ? reason.message : t("accountError"));
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [branchId, current?.mode, memberId, page, refresh, t]);

  if (!(amount > 0)) return null;
  const available = (account: DepositCandidate) => account.savings_available_balance != null &&
    Math.round(Number(account.savings_available_balance) * 100) >= Math.round(amount * 100);
  const selected = accounts.find((item) => item.deposit_account_id === current?.accountId);
  const options = accounts.filter(available).map((account) => ({
    value: String(account.deposit_account_id),
    label: `${account.account_no} · ${account.scheme_name} · ${money(Number(account.savings_available_balance))}`,
  }));
  if (current?.accountId && !selected) {
    options.unshift({ value: String(current.accountId), label: `#${current.accountId}` });
  }
  return <section className="min-w-0 space-y-3 rounded-xl border border-border bg-surface-muted/40 p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">{t(stage === "application" ? "applicationPayment" : "sanctionPayment")}</h3>
      <strong className="text-base tabular-nums">{money(amount)}</strong>
    </div>
    {error ? <Alert tone="error">{error}</Alert> : null}
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <SelectField label={t("method")} value={current ? String(current.mode) : ""} required disabled={disabled} clearable placeholder={t("selectMethod")}
        options={[{ value: "1", label: t("cash") }, { value: "4", label: t("savings") }]}
        onChange={(value) => {
          setAccounts([]); setLoadError(""); setHasMore(false); setPage(1); setLoading(value === "4"); setRefresh((n) => n + 1);
          onChange(value === "1" || value === "4" ? { key: quoteKey, mode: value === "1" ? 1 : 4 } : null);
        }} />
      {current?.mode === 4 ? <SelectField label={t("sourceAccount")} required searchable value={current.accountId ? String(current.accountId) : ""}
        disabled={disabled || !memberId || (!options.length && loading)} placeholder={t("selectAccount")} options={options}
        error={selected && !available(selected) ? t("insufficient") : undefined}
        onChange={(value) => onChange({ key: quoteKey, mode: 4, accountId: Number(value) || undefined })} /> : null}
    </div>
    {current?.mode === 4 ? <>
      <p className="text-xs text-muted">{t("savingsHint")}</p>
      {!memberId ? <p className="text-xs text-muted">{t("noPrimary")}</p> : null}
      {loading ? <p role="status" className="text-xs text-muted">{t("loadingAccounts")}</p> : null}
      {loadError ? <Alert tone="error">{loadError} <Button size="sm" variant="secondary" onClick={() => { setLoadError(""); setLoading(true); setRefresh((n) => n + 1); }}>{common("retry")}</Button></Alert> : null}
      {!loading && !loadError && memberId && !options.length && !hasMore ? <p className="text-xs text-muted">{t("noAccounts")}</p> : null}
      {hasMore ? <Button size="sm" variant="secondary" loading={loading} onClick={() => { setLoadError(""); setLoading(true); setPage((n) => n + 1); }}>{t("moreAccounts")}</Button> : null}
    </> : null}
  </section>;
}

export function LoanFeeReceipt({ payment }: { payment: LoanFeePaymentResult }) {
  const t = useTranslations("loanFees");
  const format = useFormatter();
  const voucher = payment.voucher_no || payment.voucher_id;
  const transaction = payment.savings_trans_no || payment.savings_trans_id;
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
    <Badge tone={payment.payment_status === "paid" ? "success" : payment.payment_status === "payment_rejected" ? "danger" : "warning"}>{t(`status.${payment.payment_status}`)}</Badge>
    <strong className="tabular-nums">{format.number(Number(payment.amount), { style: "currency", currency: "INR" })}</strong>
    {voucher ? <span>{t("voucher")} {voucher}</span> : null}
    {transaction ? <span>{t("savingsReference")} {transaction}</span> : null}
  </div>;
}

export function PendingLoanFeeApproval() {
  const t = useTranslations("loanFees");
  return <Link href="/approval/deposit" className="text-sm font-medium text-brand-ink underline underline-offset-2">
    {t("depositApproval")}
  </Link>;
}
