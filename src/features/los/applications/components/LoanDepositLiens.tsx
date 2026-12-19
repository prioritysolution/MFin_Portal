"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Form";
import { fetchDepositAccounts } from "@/features/deposits/savings/services/deposit-account-client";
import type { DepositAccount } from "@/features/deposits/savings/types/deposit-account.types";
import { fetchDepositCandidates, fetchDepositFreezes, isLosClientError, saveDepositFreeze } from "../../services/los-client";
import type { LoanApplicationDepositFreeze, LoanApplicationDetail } from "../../types/los.types";
import { lienRecoveryKey, lienRecoverySchema, type LienRecovery } from "../utils/lien-recovery";
import { isActiveDepositLien } from "../utils/deposit-lien-status";

export function LoanDepositLiens({ applicationId, detail, recoveryScope = null, readOnly = false }: { applicationId: number | null; detail: LoanApplicationDetail | null; recoveryScope?: string | null; readOnly?: boolean }) {
  const t = useTranslations("los.applications.workspace.liens");
  const effectiveReadOnly = readOnly || detail?.appl_status_cd === 3 || detail?.ln_status_cd === 2;
  const format = useFormatter();
  const [rows, setRows] = useState<LoanApplicationDepositFreeze[]>([]);
  const [accounts, setAccounts] = useState<{ id: number; label: string }[]>([]);
  const [accountId, setAccountId] = useState("");
  const [amount, setAmount] = useState("");
  const [kind, setKind] = useState("2");
  const [editing, setEditing] = useState<LoanApplicationDepositFreeze | null>(null);
  const [accountsUnavailable, setAccountsUnavailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [recovery, setRecovery] = useState<LienRecovery | null>(null);
  const [recoveryChecked, setRecoveryChecked] = useState(false);
  const [recoveryReviewed, setRecoveryReviewed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const storageKey = applicationId && recoveryScope ? lienRecoveryKey(recoveryScope, applicationId) : null;
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (!storageKey || event.key !== storageKey || !event.newValue) return;
      try {
        const parsed = lienRecoverySchema.safeParse(JSON.parse(event.newValue));
        if (!parsed.success || parsed.data.application_id !== applicationId) throw new Error("Invalid recovery reference");
        setRecovery(parsed.data); setRecoveryReviewed(false); setBlocked(true); setError(t("uncertain"));
      } catch { setBlocked(true); setError(t("recoveryStorageError")); }
    };
    window.addEventListener("storage", onStorage);
    const timer = setTimeout(() => {
      if (!storageKey || !applicationId) { setRecoveryChecked(true); return; }
      try {
        const raw = localStorage.getItem(storageKey);
        if (raw) {
          const parsed = lienRecoverySchema.safeParse(JSON.parse(raw));
          if (!parsed.success || parsed.data.application_id !== applicationId) throw new Error("Invalid recovery reference");
          setRecovery(parsed.data); setBlocked(true); setError(t("uncertain"));
        }
      } catch { setBlocked(true); setError(t("recoveryStorageError")); }
      finally { setRecoveryChecked(true); }
    }, 0);
    return () => { clearTimeout(timer); window.removeEventListener("storage", onStorage); };
  }, [applicationId, storageKey, t]);
  const recordRecovery = (reference: LienRecovery) => {
    if (!storageKey) throw new Error("Recovery scope unavailable");
    const existing = localStorage.getItem(storageKey);
    if (existing) {
      const parsed = lienRecoverySchema.safeParse(JSON.parse(existing));
      if (parsed.success && parsed.data.application_id === applicationId) setRecovery(parsed.data);
      throw new Error("Unresolved lien action");
    }
    localStorage.setItem(storageKey, JSON.stringify(reference));
    setRecovery(reference); setRecoveryReviewed(false);
  };
  const clearRecovery = () => {
    if (!storageKey) throw new Error("Recovery scope unavailable");
    localStorage.removeItem(storageKey); setRecovery(null); setRecoveryReviewed(false);
  };
  const read = useCallback(async (signal?: AbortSignal) => {
    if (!applicationId || !detail || detail.application_id !== applicationId) return;
    const memberIds = detail.cust_type_cd === 2 ? [detail.cust_id_primary, detail.cust_id_joint1, detail.cust_id_joint2].filter((id): id is number => Boolean(id)) : (detail.members ?? []).map((member) => member.customer_id);
    if (detail.cust_type_cd === 2) {
      const freezes = await fetchDepositFreezes(applicationId, signal);
      if (signal?.aborted) return;
      setRows(freezes);
      setLoaded(true);
      if (effectiveReadOnly) return freezes;
      try {
        const lists = await Promise.all([...new Set(memberIds)].map(async (member_id) => {
          const found: typeof accounts = [];
          for (let page = 1; page <= 1000; page++) {
            const result = await fetchDepositCandidates({ member_id, branch_id: detail.branch_id || undefined, page, per_page: 50 }, signal);
            found.push(...result.items.map((item) => ({ id: item.deposit_account_id, label: [item.account_no, item.scheme_name].filter(Boolean).join(" · ") })));
            if (!result.hasMore) return found;
          }
          throw new Error("Account list incomplete");
        }));
        if (!signal?.aborted) {
          const active = new Set(freezes.filter(isActiveDepositLien).map((row) => row.deposit_account_id));
          setAccounts([...new Map(lists.flat().filter((account) => !active.has(account.id)).map((account) => [account.id, account])).values()]);
          setAccountsUnavailable(false);
        }
      } catch {
        if (!signal?.aborted) { setAccounts([]); setAccountsUnavailable(true); }
      }
      return freezes;
    }
    const queries: { memberId?: number; groupId?: number }[] = [...new Set(memberIds)].map((memberId) => ({ memberId }));
    if (detail.cust_type_cd === 1) queries.push({ groupId: detail.cust_id_primary });
    const [freezes, lists] = await Promise.all([fetchDepositFreezes(applicationId, signal), Promise.all(queries.map(async (query) => {
      const found: DepositAccount[] = [];
      let page = 1;
      for (;;) {
        const result = await fetchDepositAccounts({ ...query, allTypes: true, isClosed: false, page, perPage: 100 }, signal);
        found.push(...result.items);
        if (!result.meta && result.items.length >= 100) throw new Error("Account list pagination unavailable");
        if (!result.meta || page >= result.meta.lastPage) break;
        if (++page > 1000) throw new Error("Account list incomplete");
      }
      return found;
    }))]);
    if (signal?.aborted) return;
    const active = new Set(freezes.filter(isActiveDepositLien).map((row) => row.deposit_account_id));
    const eligible = lists.flat().filter((a) => !a.isClosed && a.isActive && !active.has(a.accountId) && ((a.custTypeCd === 2 && memberIds.includes(a.custIdPrimary)) || (detail.cust_type_cd === 1 && a.custTypeCd === 1 && a.custIdPrimary === detail.cust_id_primary)));
    setRows(freezes);
    setAccounts([...new Map(eligible.map((a) => [a.accountId, { id: a.accountId, label: [a.fullAccountNo || a.refAcNo || a.applNo, a.holderName, a.depositTypeDesc].filter(Boolean).join(" · ") }])).values()]);
    setLoaded(true);
    return freezes;
  }, [applicationId, detail, effectiveReadOnly]);
  useEffect(() => { if (!applicationId || !detail) return; const controller = new AbortController(); const timer = setTimeout(() => { void read(controller.signal).catch(() => { if (!controller.signal.aborted) setError(t("loadError")); }); }, 0); return () => { clearTimeout(timer); controller.abort(); }; }, [applicationId, detail, read, t]);
  const refresh = async () => {
    setBusy(true);
    try {
      let filtered: LoanApplicationDepositFreeze[] | null = null;
      if (recovery && applicationId) {
        filtered = await fetchDepositFreezes(applicationId, undefined, { deposit_account_id: recovery.deposit_account_id });
      }
      const allRows = await read();
      if (recovery && filtered && allRows) {
        const ids = (rows: LoanApplicationDepositFreeze[]) => rows.map((row) => row.freeze_id).sort((a, b) => a - b).join(",");
        if (ids(filtered) !== ids(allRows.filter((row) => row.deposit_account_id === recovery.deposit_account_id))) throw new Error("Recovery lists differ");
      }
      setRecoveryReviewed(Boolean(recovery)); setBlocked(Boolean(recovery)); setError(recovery ? t("reviewRequired") : null);
    } catch { setBlocked(true); setRecoveryReviewed(false); setError(t("loadError")); } finally { setBusy(false); }
  };
  const acknowledgeRecovery = () => {
    if (!recovery || !recoveryReviewed || !window.confirm(t("reconcileConfirm"))) return;
    try { clearRecovery(); setBlocked(false); setError(null); } catch { setBlocked(true); setError(t("recoveryStorageError")); }
  };
  const submit = async () => {
    if (lock.current || blocked || effectiveReadOnly || !recoveryChecked || !storageKey || !loaded || !applicationId || (!editing && !accounts.some((account) => account.id === Number(accountId))) || !/^\d+(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0 || Number(amount) > 9999999999.99) return;
    if (!window.confirm(t("confirm"))) return;
    lock.current = true; setBusy(true); setError(null);
    let sent = false; let written = false;
    try {
      const depositId = editing?.deposit_account_id ?? Number(accountId);
      const terms = { freeze_type_cd: Number(kind), freeze_amount: Number(amount) };
      const reference = { application_id: applicationId, deposit_account_id: depositId };
      recordRecovery(editing ? { ...reference, action: "edit", freeze_id: editing.freeze_id } : { ...reference, action: "add" });
      sent = true;
      const receipt = editing
        ? await saveDepositFreeze({ freeze_id: editing.freeze_id, ...terms }, "edit")
        : await saveDepositFreeze({ application_id: applicationId, deposit_account_id: depositId, ...terms }, "add");
      written = true;
      const refreshed = await read();
      const freezeId = editing?.freeze_id ?? receipt?.freeze_id;
      if (!refreshed?.some((item) => item.freeze_id === freezeId && item.deposit_account_id === depositId && isActiveDepositLien(item)
        && Number(item.freeze_type_cd) === terms.freeze_type_cd && (terms.freeze_type_cd === 1 || Number(item.freeze_amount) === terms.freeze_amount))) {
        throw new Error("Lien read-back incomplete");
      }
      clearRecovery(); setEditing(null); setAccountId(""); setAmount("");
    }
    catch (error) { if (!sent) { setBlocked(true); setError(t("recoveryStorageError")); } else if (!written && isLosClientError(error) && [401, 403, 404, 422].includes(error.status)) { try { clearRecovery(); setError(error.message); } catch { setBlocked(true); setError(t("recoveryStorageError")); } } else { setBlocked(true); setError(t("uncertain")); } }
    finally { lock.current = false; setBusy(false); }
  };
  const beginEdit = (row: LoanApplicationDepositFreeze) => {
    setEditing(row);
    setKind(String(row.freeze_type_cd));
    setAmount(String(row.freeze_amount));
  };
  const release = async (freezeId: number) => {
    const row = rows.find((item) => item.freeze_id === freezeId);
    if (lock.current || blocked || effectiveReadOnly || !storageKey || !recoveryChecked || !applicationId || !row || !loaded) return;
    const reason = window.prompt(t("reasonPrompt"))?.trim();
    if (!reason || reason.length > 100 || !window.confirm(t("confirmRelease"))) return;
    lock.current = true; setBusy(true); setError(null);
    let sent = false; let written = false;
    try { recordRecovery({ action: "release", application_id: applicationId, deposit_account_id: row.deposit_account_id, freeze_id: freezeId }); sent = true; await saveDepositFreeze({ freeze_id: freezeId, release_reason: reason }, "status"); written = true; const refreshed = await read(); if (!refreshed?.some((item) => item.freeze_id === freezeId && item.deposit_account_id === row.deposit_account_id && Boolean(item.release_date))) throw new Error("Lien release read-back incomplete"); clearRecovery(); if (editing?.freeze_id === freezeId) { setEditing(null); setAmount(""); setKind("2"); } }
    catch (error) { if (!sent) { setBlocked(true); setError(t("recoveryStorageError")); } else if (!written && isLosClientError(error) && [401, 403, 404, 422].includes(error.status)) { try { clearRecovery(); setError(error.message); } catch { setBlocked(true); setError(t("recoveryStorageError")); } } else { setBlocked(true); setError(t("uncertain")); } }
    finally { lock.current = false; setBusy(false); }
  };
  const money = (value: number) => format.number(value, { style: "currency", currency: "INR" });
  if (!applicationId) return <Alert tone="info">{t("saveFirst")}</Alert>;
  if (!detail || detail.application_id !== applicationId) return <Alert tone="warning">{t("loadError")}</Alert>;
  return <section className="space-y-4 rounded-xl border border-border bg-surface p-4">
    <div><h3 className="text-sm font-semibold">{t("title")}</h3><p className="text-xs text-muted">{t("description")}</p></div>
    {error ? <Alert tone="warning">{error}</Alert> : null}
    {!storageKey && !effectiveReadOnly ? <Alert tone="warning">{t("recoveryStorageError")}</Alert> : null}
    {recovery ? <Alert tone="warning">{t("recoveryReference", { applicationId: recovery.application_id, accountId: recovery.deposit_account_id })}</Alert> : null}
    <Button size="sm" variant="secondary" disabled={busy} onClick={refresh}>{t("refresh")}</Button>
    {recovery && recoveryReviewed ? <Button size="sm" variant="secondary" disabled={busy} onClick={acknowledgeRecovery}>{t("reconciled")}</Button> : null}
    {rows.length ? <div className="overflow-x-auto"><table className="w-full text-start text-xs"><thead className="bg-surface-muted"><tr><th className="p-2 text-start">{t("reference")}</th><th className="p-2 text-start">{t("account")}</th><th className="p-2 text-end">{t("amount")}</th><th className="p-2 text-start">{t("status")}</th><th className="p-2"><span className="sr-only">{t("release")}</span></th></tr></thead><tbody className="divide-y divide-border">{rows.map((row) => <tr key={row.freeze_id}>
      <td className="p-2">{row.freeze_reference_no}</td><td className="p-2">{row.deposit_account_no} · {row.holder_name}</td><td className="p-2 text-end">{money(Number(row.freeze_amount))}</td><td className="p-2">{row.freeze_status}</td>
      <td className="p-2 text-end">{isActiveDepositLien(row) && !effectiveReadOnly ? <div className="flex justify-end gap-2">
        {detail.cust_type_cd === 2 ? <Button size="sm" variant="secondary" disabled={busy || blocked || !recoveryChecked || !storageKey} onClick={() => beginEdit(row)}>{t("edit")}</Button> : null}
        <Button size="sm" variant="secondary" disabled={busy || blocked || !recoveryChecked || !storageKey} onClick={() => release(row.freeze_id)}>{t("release")}</Button>
      </div> : null}</td>
    </tr>)}</tbody></table></div> : loaded ? <p className="text-xs text-muted">{t("empty")}</p> : !error ? <p role="status" className="text-xs text-muted">{t("loading")}</p> : null}
    {!effectiveReadOnly ? <div className="space-y-3 border-t border-border pt-3"><p className="text-sm font-medium">{editing ? t("edit") : t("add")}</p><p className="text-xs text-muted">{t("warning")}</p>
      {editing ? <p className="text-sm">{editing.deposit_account_no}</p> : <SelectField label={t("account")} value={accountId} onChange={setAccountId} placeholder={t("chooseAccount")} options={accounts.map((account) => ({ value: String(account.id), label: account.label }))} disabled={busy || blocked || accountsUnavailable} />}
      {accountsUnavailable && !editing ? <Alert tone="warning">{t("loadError")}</Alert> : null}
      {kind === "1" ? <Alert tone="info">{t("fullExplanation")}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-2"><SelectField label={t("type")} value={kind} onChange={setKind} options={[{value:"1",label:t("full")},{value:"2",label:t("partial")}]} disabled={busy || blocked} /><TextField label={t("amount")} value={amount} onChange={setAmount} restrict="decimal" disabled={busy || blocked} /></div>
      <div className="flex gap-2">
        <Button disabled={busy || blocked || !recoveryChecked || !storageKey || !loaded || (!editing && !accountId) || !/^\d+(?:\.\d{1,2})?$/.test(amount) || Number(amount) <= 0 || Number(amount) > 9999999999.99} loading={busy} onClick={submit}>{editing ? t("saveEdit") : t("add")}</Button>
        {editing ? <Button type="button" variant="secondary" disabled={busy} onClick={() => { setEditing(null); setAmount(""); setKind("2"); }}>{t("cancelEdit")}</Button> : null}
      </div>
    </div> : null}
  </section>;
}
