"use client";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Form";
import { TD_PROD_RECURRING, TERM_DEPOSIT_TYPE } from "@/features/deposits/savings/deposit-account.constants";
import { fetchDepositAccounts, fetchDepositAccountView, isDepositAccountClientError, updateDepositAccount } from "@/features/deposits/savings/services/deposit-account-client";
import type { DepositAccount, DepositAccountDetail } from "@/features/deposits/savings/types/deposit-account.types";

const ConfirmDialog = dynamic(() => import("@/components/shared/ConfirmDialog").then((module) => module.ConfirmDialog), { ssr: false });

export function MandateSetup({ onChanged }: { onChanged: () => void }) {
  const t = useTranslations("rdMandate");
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState("");
  const [revision, setRevision] = useState(0);
  const [accounts, setAccounts] = useState<DepositAccount[]>([]);
  const [selected, setSelected] = useState("");
  const [account, setAccount] = useState<DepositAccountDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [decision, setDecision] = useState<boolean | null>(null);

  useEffect(() => {
    if (!searched) return;
    const controller = new AbortController();
    setLoading(true); setError("");
    void fetchDepositAccounts({ depositTypeCd: TERM_DEPOSIT_TYPE, prodTypeCd: TD_PROD_RECURRING, isClosed: false, search: searched, page: 1, perPage: 50 }, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setAccounts(result.items); })
      .catch((err: unknown) => { if (!controller.signal.aborted) setError(isDepositAccountClientError(err) ? err.message : t("loadError")); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [searched, revision, t]);

  useEffect(() => {
    if (!selected) { setAccount(null); return; }
    const controller = new AbortController();
    setAccount(null); setLoading(true); setError("");
    void fetchDepositAccountView(Number(selected), 1, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setAccount(result); })
      .catch((err: unknown) => { if (!controller.signal.aborted) setError(isDepositAccountClientError(err) ? err.message : t("loadError")); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [selected, t]);

  async function save() {
    if (decision == null || !account || busyRef.current) return;
    busyRef.current = true; setBusy(true); setError(""); setMessage("");
    try {
      await updateDepositAccount({ accountId: account.accountId, td: { autoDebit: decision } });
      const fresh = await fetchDepositAccountView(account.accountId, 1);
      setAccount(fresh); setMessage(t("saved")); setDecision(null); onChanged();
    } catch (err) {
      setDecision(null); setAccount(null); setError(isDepositAccountClientError(err) ? err.message : t("saveError")); onChanged();
    } finally { busyRef.current = false; setBusy(false); }
  }

  return <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
    <h2 className="font-semibold text-foreground">{t("manage")}</h2><p className="text-sm text-muted">{t("existingHint")}</p>
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <div className="min-w-0 flex-1"><TextField label={t("searchAccount")} value={query} maxLength={100} onChange={setQuery} /></div>
      <Button type="button" variant="secondary" disabled={query.trim().length < 2 || loading} onClick={() => { setAccounts([]); setSelected(""); setAccount(null); setMessage(""); setSearched(query.trim()); setRevision((value) => value + 1); }}>{t("search")}</Button>
    </div>
    {searched && <SelectField label={t("chooseAccount")} value={selected} onChange={(value) => { setSelected(value); setMessage(""); }} placeholder={loading ? t("loading") : t("chooseAccount")} options={accounts.map((item) => ({ value: String(item.accountId), label: `${item.fullAccountNo || item.applNo} · ${item.holderName || item.primaryName}` }))} />}
    {searched && !loading && accounts.length === 0 && !error && <p className="text-sm text-muted">{t("noAccounts")}</p>}
    {error && <Alert tone="error">{error}</Alert>}{message && <Alert tone="success">{message}</Alert>}
    {account && <div className="space-y-3 rounded-lg border border-border p-3 text-sm">
      <p>{t("currentStatus")}: <strong>{account.td?.autoDebit == null ? t("unknown") : account.td.autoDebit ? t("enabled") : t("disabled")}</strong></p>
      <p>{t("linkedAccount")}: {account.td?.sbCreditAcId ? `#${account.td.sbCreditAcId}` : "—"}</p>
      {!account.td?.sbCreditAcId && <Alert tone="warning">{t("noLinkedAccount")}</Alert>}
      {account.td?.autoDebit == null && <Alert tone="warning">{t("unknownHint")}</Alert>}
      <Button type="button" disabled={busy || loading || account.isClosed || account.td?.autoDebit == null || (!account.td.autoDebit && !account.td.sbCreditAcId)} onClick={() => setDecision(!account.td?.autoDebit)}>{account.td?.autoDebit ? t("disable") : t("enableAction")}</Button>
    </div>}
    {decision != null && <ConfirmDialog open title={decision ? t("enableConfirm") : t("disableConfirm")} description={t("confirmHint")} confirmLabel={decision ? t("enableAction") : t("disable")} loading={busy} disableBackdropClick={busy} onClose={() => { if (!busy) setDecision(null); }} onConfirm={save} />}
  </section>;
}
