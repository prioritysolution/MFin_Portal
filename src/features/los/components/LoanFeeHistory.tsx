"use client";

import { useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { getStoredAuthUser } from "@/features/auth/utils/auth-user-storage";
import { collectLoanFee, fetchCharges, fetchLoanApplicationDetail, isLosClientError } from "../services/los-client";
import { canModifyLoanFee, feePaymentInput, loanFeeDue, loanFeeStage, type LoanFeeChoice, type PayableLoanFeeStage } from "../utils/loan-fees";
import type { LoanApplicationCharge } from "../types/los.types";
import type { LoanFeePaymentResult } from "../schemas/loan-fee-payment.schema";
import { LoanFeePayment, LoanFeeReceipt, PendingLoanFeeApproval } from "./LoanFeePayment";

const stages = ["application", "sanction"] as const;
const unresolvedPayments = new Map<string, { baseline: string; pendingRequest: boolean }>();

function stageSnapshot(rows: readonly LoanApplicationCharge[], stage: PayableLoanFeeStage) {
  return JSON.stringify(rows.filter((row) => loanFeeStage(row.deduct_during_cd) === stage)
    .map((row) => [row.loan_charge_id, row.payment_status, row.net_amount, row.voucher_id, row.savings_trans_id])
    .sort((a, b) => Number(a[0]) - Number(b[0])));
}

export function LoanFeeHistory({ applicationId, memberId, branchId, collectStages, onUpdate, onDelete, version = 0 }: {
  applicationId: number;
  memberId?: number | null;
  branchId?: number | null;
  collectStages: readonly PayableLoanFeeStage[];
  onUpdate?: () => void;
  onDelete?: (id: number) => Promise<void>;
  version?: number;
}) {
  const t = useTranslations("loanFees");
  const format = useFormatter();
  const [rows, setRows] = useState<LoanApplicationCharge[] | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState("");
  const [refreshedByUser, setRefreshedByUser] = useState(false);
  const [error, setError] = useState("");
  const [stage, setStage] = useState<PayableLoanFeeStage | null>(null);
  const [choice, setChoice] = useState<LoanFeeChoice | null>(null);
  const [receipt, setReceipt] = useState<LoanFeePaymentResult | null>(null);
  const [borrower, setBorrower] = useState<{ id: number; branchId: number } | null>(null);
  const lock = useRef(false);
  const auth = getStoredAuthUser();
  const money = (amount: number | string | null | undefined) => amount == null ? "—" :
    format.number(Number(amount), { style: "currency", currency: "INR" });
  const attemptKey = (value: PayableLoanFeeStage) => `${auth?.orgId ?? ""}:${auth?.userId ?? ""}:${applicationId}:${value}`;

  function reload() {
    setLoading(true);
    setReadError("");
    setRefresh((value) => value + 1);
  }

  useEffect(() => {
    const controller = new AbortController();
    fetchCharges(applicationId, controller.signal).then((result) => {
      if (controller.signal.aborted) return;
      setRows(result);
      for (const value of stages) {
        const key = `${auth?.orgId ?? ""}:${auth?.userId ?? ""}:${applicationId}:${value}`;
        const unresolved = unresolvedPayments.get(key);
        if (unresolved && !unresolved.pendingRequest && unresolved.baseline !== stageSnapshot(result, value)) unresolvedPayments.delete(key);
      }
    }).catch((reason: unknown) => {
      if (!controller.signal.aborted) setReadError(isLosClientError(reason) ? reason.message : t("historyError"));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [applicationId, auth?.orgId, auth?.userId, refresh, t, version]);

  useEffect(() => {
    if (!stage || memberId) return;
    const controller = new AbortController();
    fetchLoanApplicationDetail(applicationId, controller.signal).then((detail) => {
      if (!controller.signal.aborted && detail.application_id === applicationId) {
        setBorrower({ id: detail.cust_id_primary, branchId: detail.branch_id });
      }
    }).catch(() => {});
    return () => controller.abort();
  }, [applicationId, memberId, stage]);

  function blocked(value: PayableLoanFeeStage) {
    return unresolvedPayments.has(attemptKey(value));
  }

  const amount = stage && rows ? loanFeeDue(rows, stage) : 0;
  const quoteKey = stage && rows ? stageSnapshot(rows, stage) : "";
  const payment = feePaymentInput(amount, quoteKey, choice);
  async function submit() {
    if (lock.current || !stage || !payment || !rows || loading || readError || blocked(stage)) return;
    lock.current = true;
    setBusy(true);
    setError("");
    setRefreshedByUser(false);
    const key = attemptKey(stage);
    let dispatched = false;
    try {
      const current = await fetchCharges(applicationId);
      if (stageSnapshot(current, stage) !== quoteKey) {
        setRows(current);
        setChoice(null);
        setError(t("amountChanged"));
        return;
      }
      unresolvedPayments.set(key, { baseline: quoteKey, pendingRequest: true });
      dispatched = true;
      const result = await collectLoanFee(applicationId, stage, payment);
      unresolvedPayments.set(key, { baseline: quoteKey, pendingRequest: false });
      setReceipt(result);
      setStage(null);
      setChoice(null);
      onUpdate?.();
      reload();
    } catch (reason) {
      const uncertain = dispatched && (!isLosClientError(reason) || reason.status === 0 || reason.status >= 500 || reason.status === 408);
      if (!uncertain && dispatched) unresolvedPayments.delete(key);
      if (uncertain) unresolvedPayments.set(key, { baseline: quoteKey, pendingRequest: false });
      setError(uncertain ? t("paymentUncertain") : isLosClientError(reason) ? reason.message : t("historyError"));
      setChoice(null);
      reload();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <section className="min-w-0 space-y-3 rounded-xl border border-border bg-surface p-3 sm:p-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-sm font-semibold">{t("history")}</h3>
      <Button size="sm" variant="secondary" loading={loading} disabled={busy} onClick={() => { setRefreshedByUser(true); reload(); }}>{t("refresh")}</Button>
    </div>
    {readError ? <Alert tone="error">{readError}</Alert> : null}
    {error && !stage ? <Alert tone="warning">{error}</Alert> : null}
    {receipt ? <Alert tone={receipt.payment_status === "paid" ? "success" : "info"}><LoanFeeReceipt payment={receipt} /></Alert> : null}
    {rows?.length ? <ul className="divide-y divide-border">
      {rows.map((row) => {
        const feeStage = loanFeeStage(row.deduct_during_cd);
        const status = row.payment_status;
        const transaction = row.savings_trans_no || row.savings_trans_id;
        const voucher = row.voucher_no || row.voucher_id;
        return <li key={row.loan_charge_id} className="flex flex-wrap items-start justify-between gap-2 py-2.5 text-sm">
          <div className="min-w-0">
            <p className="break-words font-medium">{row.charge_name}</p>
            <p className="text-xs text-muted">{feeStage ? t(`stage.${feeStage}`) : row.deduct_during} · {t("tax")} {money(row.tax_amount)} · {t("waived")} {money(row.waived_amount)}</p>
            {voucher || transaction || row.paid_amount != null || row.payment_mode_cd != null ? <p className="break-words text-xs text-muted">
              {[row.payment_mode_cd === 1 ? t("cash") : row.payment_mode_cd === 4 ? t("savings") : null, voucher && `${t("voucher")} ${voucher}`, transaction && `${t("savingsReference")} ${transaction}`, row.paid_amount != null && `${t("status.paid")} ${money(row.paid_amount)}`].filter(Boolean).join(" · ")}
            </p> : null}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <strong className="tabular-nums">{money(row.net_amount)}</strong>
            {status || row.tr_status ? <Badge tone={status === "paid" ? "success" : status === "payment_rejected" ? "danger" : "neutral"}>{status ? t(`status.${status}`) : row.tr_status}</Badge> : null}
            {status === "pending_approval" ? <PendingLoanFeeApproval /> : null}
            {onDelete && canModifyLoanFee(row) ? <Button size="sm" variant="ghost" disabled={busy || loading} onClick={() => void onDelete(row.loan_charge_id).finally(reload)}>{t("removeFee")}</Button> : null}
          </div>
        </li>;
      })}
    </ul> : rows ? <p className="text-sm text-muted">{t("empty")}</p> : null}
    {rows ? <div className="flex flex-wrap gap-2">
      {stages.filter((value) => collectStages.includes(value)).map((value) => {
        const due = loanFeeDue(rows, value);
        const pending = rows.some((row) => loanFeeStage(row.deduct_during_cd) === value && row.payment_status === "pending_approval");
        return <div key={value} className="min-w-0 space-y-1">
          {blocked(value) ? <>
            <p className="text-sm text-muted">{t("paymentUncertain")}</p>
            {refreshedByUser && !loading && !readError && !pending && due > 0 && !unresolvedPayments.get(attemptKey(value))?.pendingRequest ?
              <Button size="sm" variant="secondary" onClick={() => {
                unresolvedPayments.delete(attemptKey(value)); setStage(value); setChoice(null); setError("");
              }}>{t(value === "application" ? "collectApplication" : "collectSanction")} · {money(due)}</Button> : null}
          </> : pending ?
            <p className="text-sm text-muted">{t("status.pending_approval")} · {t(`stage.${value}`)}</p> : due > 0 ?
            <Button size="sm" disabled={loading || !!readError || busy} onClick={() => { setStage(value); setChoice(null); setError(""); setReceipt(null); }}>
              {t(value === "application" ? "collectApplication" : "collectSanction")} · {money(due)}
            </Button> : null}
        </div>;
      })}
    </div> : null}
    <Modal open={stage != null} size="sm" title={t("confirmPayment")} confirmOnSave={false} confirmOnClose={false}
      onClose={() => { if (!lock.current) { setStage(null); setError(""); } }}
      footer={<Button loading={busy} disabled={!stage || !payment || loading || !!readError || blocked(stage)} onClick={() => void submit()}>{t("confirmPayment")}</Button>}>
      {stage ? <div className="space-y-3">
        {error ? <Alert tone="error">{error}</Alert> : null}
        {blocked(stage) ? <Alert tone="warning">
          <p>{t("paymentUncertain")}</p>
          <Button size="sm" variant="secondary" loading={loading} onClick={() => {
            setStage(null); setRefreshedByUser(true); reload();
          }}>{t("refresh")}</Button>
        </Alert> : null}
        {amount ? <LoanFeePayment key={quoteKey} stage={stage} amount={amount} memberId={memberId ?? borrower?.id} branchId={branchId ?? borrower?.branchId}
          quoteKey={quoteKey} choice={choice} onChange={setChoice} disabled={busy || blocked(stage)} /> : <p className="text-sm text-muted">{t("empty")}</p>}
      </div> : null}
    </Modal>
  </section>;
}
