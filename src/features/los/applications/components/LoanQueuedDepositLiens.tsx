"use client";

import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Form";
import { queuedDepositFreezeSchema, type DepositCandidate, type QueuedDepositFreeze } from "../../schemas/loan-deposit-freeze.schema";
import { fetchDepositCandidates } from "../../services/los-client";

export type DraftDepositLien = { memberId: number; accountNo: string; freeze: QueuedDepositFreeze };

export function LoanQueuedDepositLiens({ borrowers, branchId, rows, onChange, disabled, submissionErrors = [] }: {
  borrowers: { memberId: number; memberName: string }[];
  branchId: number | null;
  rows: DraftDepositLien[];
  onChange: (rows: DraftDepositLien[]) => void;
  disabled: boolean;
  submissionErrors?: string[];
}) {
  const t = useTranslations("los.applications.workspace.liens");
  const format = useFormatter();
  const [selection, setSelection] = useState(0);
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [accountId, setAccountId] = useState("");
  const [kind, setKind] = useState("2");
  const [amount, setAmount] = useState("");
  const [result, setResult] = useState<{ key: string; items: DepositCandidate[]; hasMore: boolean; error: boolean } | null>(null);
  const memberId = borrowers.some((borrower) => borrower.memberId === selection) ? selection : borrowers[0]?.memberId;
  const currentPage = selection === memberId ? page : 1;
  const key = `${memberId ?? ""}:${branchId ?? ""}:${currentPage}:${attempt}`;

  useEffect(() => {
    if (!memberId) return;
    const controller = new AbortController();
    fetchDepositCandidates({ member_id: memberId, branch_id: branchId ?? undefined, page: currentPage, per_page: 50 }, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setResult({ key, ...data, error: false }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ key, items: [], hasMore: false, error: true }); });
    return () => controller.abort();
  }, [memberId, branchId, currentPage, key]);

  const current = result?.key === key ? result : null;
  const accounts = (current?.items ?? []).filter((account) => !rows.some((row) => row.freeze.deposit_account_id === account.deposit_account_id));
  const account = accounts.find((item) => String(item.deposit_account_id) === accountId);
  const freeze = queuedDepositFreezeSchema.safeParse({
    deposit_account_id: account?.deposit_account_id,
    freeze_type_cd: Number(kind),
    ...(kind === "2" ? { freeze_amount: amount } : {}),
  });
  const exceedsBalance = kind === "2" && account?.savings_available_balance != null
    && Number(amount) > Number(account.savings_available_balance);
  const add = () => {
    if (disabled || !memberId || !account || !freeze.success || exceedsBalance || rows.length >= 20) return;
    onChange([...rows, { memberId, accountNo: account.account_no, freeze: freeze.data }]);
    setAccountId("");
    setAmount("");
  };
  const changePage = (nextPage: number) => {
    setSelection(memberId ?? 0);
    setPage(nextPage);
    setAccountId("");
    setAttempt((value) => value + 1);
  };
  const money = (value: number | string) => format.number(Number(value), { style: "currency", currency: "INR" });

  return (
    <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
      <h3 className="text-sm font-semibold">{t("title")}</h3>
      <p className="text-xs text-muted">{t("queueDescription")}</p>
      {rows.length > 0 ? <ul className="divide-y divide-border">
        {rows.map((row, index) => (
          <li key={row.freeze.deposit_account_id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span>{row.accountNo} · {row.freeze.freeze_type_cd === 1 ? t("full") : money(row.freeze.freeze_amount)}
              {!borrowers.some((borrower) => borrower.memberId === row.memberId) ? <span className="block text-xs text-muted">{t("removedHolder")}</span> : null}
              {submissionErrors.filter((error) => error.startsWith(`deposit_freezes.${index}.`)).map((error) => <span key={error} role="alert" className="block text-xs text-red-700 dark:text-red-300">{error}</span>)}
            </span>
            <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => onChange(rows.filter((item) => item.freeze.deposit_account_id !== row.freeze.deposit_account_id))}>{t("removeQueued")}</Button>
          </li>
        ))}
      </ul> : null}
      {!memberId ? <Alert tone="info">{t("selectHolder")}</Alert> : (
        <>
          {borrowers.length > 1 ? <SelectField label={t("holder")} value={String(memberId)} disabled={disabled} options={borrowers.map((borrower) => ({ value: String(borrower.memberId), label: borrower.memberName }))} onChange={(value) => { setSelection(Number(value)); setPage(1); setAccountId(""); setAttempt((value) => value + 1); }} /> : null}
          {current?.error ? <Alert tone="warning">{t("loadError")} <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={() => setAttempt((value) => value + 1)}>{t("refresh")}</Button></Alert> : null}
          {!current ? <p role="status" className="text-xs text-muted">{t("loading")}</p> : null}
          {current && !current.error ? <>
            <SelectField label={t("account")} value={account ? accountId : ""} onChange={setAccountId} placeholder={t("chooseAccount")} disabled={disabled || accounts.length === 0} options={accounts.map((item) => ({ value: String(item.deposit_account_id), label: [item.account_no, item.deposit_type_cd === 1 ? t("savingsType") : t("termType"), item.scheme_name, item.savings_available_balance == null ? "" : money(item.savings_available_balance)].filter(Boolean).join(" · ") }))} />
            {currentPage > 1 || current.hasMore ? <div className="flex gap-2">
              <Button type="button" size="sm" variant="secondary" disabled={disabled || currentPage === 1} onClick={() => changePage(currentPage - 1)}>{t("previousPage")}</Button>
              <Button type="button" size="sm" variant="secondary" disabled={disabled || !current.hasMore} onClick={() => changePage(currentPage + 1)}>{t("nextPage")}</Button>
            </div> : null}
          </> : null}
          {account ? <div className="grid gap-3 sm:grid-cols-2">
            <SelectField label={t("type")} value={kind} onChange={setKind} disabled={disabled} options={[{ value: "1", label: t("full") }, { value: "2", label: t("partial") }]} />
            {kind === "2" ? <TextField label={t("amount")} value={amount} onChange={setAmount} restrict="decimal" disabled={disabled} error={exceedsBalance ? t("amountExceedsBalance") : undefined} /> : null}
          </div> : null}
          <Button type="button" disabled={disabled || !freeze.success || exceedsBalance || rows.length >= 20} onClick={add}>{t("queue")}</Button>
        </>
      )}
    </section>
  );
}
