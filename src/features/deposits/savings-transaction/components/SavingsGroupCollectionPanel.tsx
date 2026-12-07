"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { RefreshCw, Send } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { CollapsibleCard } from "@/components/shared/CollapsibleCard";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DateField, SelectField, TextField } from "@/components/ui/Form";
import { todayYmd } from "@/features/deposits/savings/deposit-account.rules";
import { fetchStaffList } from "@/features/master/staff/services/staff-client";
import { fetchGroups } from "@/features/onboarding/group-management/services/group-client";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import { TRANS_MODES } from "../savings-transaction.constants";
import {
  fetchGroupCollectionBatch,
  fetchGroupCollectionMembers,
  isSavingsTransactionClientError,
  postGroupCollectionBatch,
} from "../services/savings-transaction-client";
import type { GroupCollectionBatch, GroupCollectionInput, GroupCollectionMember, GroupCollectionType } from "../types/savings-group-collection.types";

type Entry = { accountId?: number; amount?: string };
type Draft = Omit<GroupCollectionInput, "requestId">;
type BatchItem = GroupCollectionBatch["items"][number];
const MAX_ROWS = 200;

function fieldErrors(details: unknown) {
  if (details && typeof details === "object" && "fieldErrors" in details &&
      details.fieldErrors && typeof details.fieldErrors === "object") {
    return details.fieldErrors as Record<string, string[]>;
  }
  return {};
}

export function SavingsGroupCollectionPanel({
  transactionType,
  onSaved,
}: {
  transactionType: GroupCollectionType;
  onSaved: () => void;
}) {
  const t = useTranslations("deposits.savingsTransaction");
  const format = useFormatter();
  const money = (value: number) => format.number(value, { style: "currency", currency: "INR" });
  const today = todayYmd();
  const withdrawal = transactionType === 2;
  const submitLabel = t(withdrawal ? "bulk.postWithdrawal" : "bulk.postDeposit");
  const [keyword, setKeyword] = useState("");
  const [groupPage, setGroupPage] = useState(1);
  const [groupList, setGroupList] = useState<Group[]>([]);
  const [moreGroups, setMoreGroups] = useState(false);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [groupsError, setGroupsError] = useState(false);
  const [searchReload, setSearchReload] = useState(0);
  const [group, setGroup] = useState<Group | null>(null);
  const groupId = group?.groupId;
  const [members, setMembers] = useState<GroupCollectionMember[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [memberError, setMemberError] = useState("");
  const [memberReload, setMemberReload] = useState(0);
  const [entries, setEntries] = useState<Record<number, Entry>>({});
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [mode, setMode] = useState<Draft["mode"]>("CA");
  const [transDate, setTransDate] = useState("");
  const [effectDate, setEffectDate] = useState("");
  const [foId, setFoId] = useState("");
  const officerEdited = useRef(false);
  const [officers, setOfficers] = useState<{ value: string; label: string }[]>([]);
  const [narration, setNarration] = useState("");
  const [remarks, setRemarks] = useState("");
  const [review, setReview] = useState<Draft | null>(null);
  const [unconfirmed, setUnconfirmed] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const requestIds = useRef(new Map<string, string>());
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [batch, setBatch] = useState<GroupCollectionBatch | null>(null);
  const [batchId, setBatchId] = useState("");
  const [readingBatch, setReadingBatch] = useState(false);
  const [batchError, setBatchError] = useState("");

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      setGroupsLoading(true);
      setGroupsError(false);
      try {
        const result = await fetchGroups({ keyword: keyword.trim(), statusCd: 1, page: groupPage, perPage: 40 });
        if (!active) return;
        setGroupList(result.items);
        setMoreGroups(result.meta.hasMore);
      } catch {
        if (active) {
          setGroupList([]);
          setMoreGroups(false);
          setGroupsError(true);
        }
      } finally {
        if (active) setGroupsLoading(false);
      }
    }, 300);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [keyword, groupPage, searchReload]);

  useEffect(() => {
    if (!groupId) return;
    const controller = new AbortController();
    setLoadingMembers(true);
    setMemberError("");
    fetchGroupCollectionMembers(groupId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setMembers(result);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setMemberError(isSavingsTransactionClientError(err) ? err.message : t("bulk.membersFailed"));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingMembers(false);
      });
    return () => controller.abort();
  }, [groupId, memberReload, t]);

  useEffect(() => {
    const branchId = group?.branchId;
    if (!branchId) return;
    let active = true;
    officerEdited.current = false;
    setFoId("");
    fetchStaffList({ branchId, perPage: 200, status: 1 })
      .then((result) => {
        if (!active) return;
        setOfficers(result.items.map((staff) => ({
          value: String(staff.staffId),
          label: [staff.employeeCode, staff.fullName].filter(Boolean).join(" · "),
        })));
        if (!officerEdited.current && group.foId != null &&
            result.items.some((staff) => staff.staffId === group.foId)) {
          setFoId(String(group.foId));
        }
      })
      .catch(() => {
        if (active) setOfficers([]);
      });
    return () => { active = false; };
  }, [group?.groupId, group?.branchId, group?.foId]);

  function chooseGroup(value: string) {
    if (value === String(groupId ?? "")) return;
    const next = groupList.find((item) => String(item.groupId) === value) ?? null;
    setGroup(next);
    setLoadingMembers(next !== null);
    setMembers([]);
    setMemberError("");
    setEntries({});
    setRowErrors({});
    if (next?.branchId !== group?.branchId) setOfficers([]);
    setFoId("");
    setError("");
    setUnconfirmed(null);
  }

  function updateEntry(memberId: number, change: Entry) {
    setEntries((current) => ({ ...current, [memberId]: { ...current[memberId], ...change } }));
    setRowErrors((current) => ({ ...current, [memberId]: "" }));
    setError("");
  }

  function accountFor(member: GroupCollectionMember) {
    const accountId = entries[member.memberId]?.accountId;
    if (accountId == null) return member.accounts.length === 1 ? member.accounts[0] : undefined;
    return member.accounts.find((account) => account.accountId === accountId);
  }

  const entered = members.filter((member) => entries[member.memberId]?.amount?.trim());
  const total = entered.reduce((paise, member) => {
    const value = Number(entries[member.memberId]?.amount);
    return paise + (Number.isFinite(value) ? Math.round(value * 100) : 0);
  }, 0) / 100;

  function prepare(event: FormEvent) {
    event.preventDefault();
    if (!groupId || busy || unconfirmed || readingBatch || loadingMembers || memberError) return;
    setError("");
    if (entered.length < 1 || entered.length > MAX_ROWS) {
      setError(t("bulk.rowLimit", { max: MAX_ROWS }));
      return;
    }
    if (transDate > today || effectDate > (transDate || today)) {
      setError(t("form.effectRange"));
      return;
    }
    const issues: Record<number, string> = {};
    const items: Draft["items"] = [];
    for (const member of entered) {
      const account = accountFor(member);
      const raw = entries[member.memberId]?.amount?.trim() ?? "";
      const amount = Number(raw);
      if (!account) {
        issues[member.memberId] = t("bulk.selectAccount");
      } else if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(raw) || amount <= 0) {
        issues[member.memberId] = t("bulk.invalidAmount");
      } else if (withdrawal && Math.round(amount * 100) > Math.round(account.availableBalance * 100)) {
        issues[member.memberId] = t("form.exceedsBalance", { balance: money(account.availableBalance) });
      } else {
        items.push({ memberId: member.memberId, accountId: account.accountId, amount: amount.toFixed(2) });
      }
    }
    setRowErrors(issues);
    if (Object.keys(issues).length) {
      setError(t("bulk.fixRows"));
      return;
    }
    setReview({
      groupId, transactionType, mode,
      transDate: transDate || undefined,
      effectDate: effectDate || undefined,
      foId: foId ? Number(foId) : undefined,
      narration: narration.trim() || undefined,
      remarks: remarks.trim() || undefined,
      items,
    });
  }

  async function save(draft: Draft) {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    const key = JSON.stringify(draft);
    try {
      const requestId = requestIds.current.get(key) ?? crypto.randomUUID();
      requestIds.current.set(key, requestId);
      const result = await postGroupCollectionBatch({ ...draft, requestId });
      requestIds.current.delete(key);
      setUnconfirmed(null);
      setBatch(result.batch);
      setBatchId(String(result.batch.batchId));
      setBatchError("");
      setEntries({});
      setRowErrors({});
      setMessage(result.message);
      setMemberReload((value) => value + 1);
      onSaved();
    } catch (err) {
      if (isSavingsTransactionClientError(err) && err.status === 422) {
        const fields = fieldErrors(err.details);
        const issues: Record<number, string> = {};
        draft.items.forEach((item, index) => {
          const field = fields[`items.${index}.amount`]?.[0] || fields[`items.${index}.account_id`]?.[0];
          if (field) issues[item.memberId] = field;
        });
        setRowErrors(issues);
      }
      const outcomeKnown = isSavingsTransactionClientError(err) && err.status >= 400 && err.status < 500 && err.status !== 408;
      setUnconfirmed(outcomeKnown ? null : draft);
      setError(outcomeKnown ? err.message : t("bulk.retrySame"));
    } finally {
      setReview(null);
      setBusy(false);
      submitting.current = false;
    }
  }

  async function lookupBatch(id: string) {
    if (readingBatch || busy) return;
    const parsed = Number(id.trim());
    if (!/^\d+$/.test(id.trim()) || !Number.isSafeInteger(parsed) || parsed <= 0) {
      setBatchError(t("bulk.invalidBatchId"));
      return;
    }
    setReadingBatch(true);
    setBatchError("");
    try {
      const result = await fetchGroupCollectionBatch(parsed);
      if (result.transactionType !== transactionType) {
        setBatchError(t("bulk.incorrectType"));
        return;
      }
      setBatch(result);
      setBatchId(String(result.batchId));
    } catch (err) {
      setBatchError(isSavingsTransactionClientError(err) ? err.message : t("bulk.batchFailed"));
    } finally {
      setReadingBatch(false);
    }
  }

  const memberColumns: DataTableColumn<GroupCollectionMember>[] = [
    { id: "serial", header: t("print.serial"), cell: (member) => member.serialNo },
    { id: "member", header: t("table.member"), cell: (member) => (
      <div><p className="font-medium">{member.name}</p><p className="text-xs text-muted">{member.memberNo}</p></div>
    ) },
    { id: "account", header: t("form.accountNo"), cell: (member) => {
      if (member.accounts.length <= 1) return member.accounts[0]?.accountNo ?? t("bulk.noAccount");
      return (
        <SelectField label={t("bulk.accountFor", { member: member.name })} hideLabel
          value={String(entries[member.memberId]?.accountId ?? "")}
          options={member.accounts.map((account) => ({ value: String(account.accountId), label: account.accountNo }))}
          placeholder={t("bulk.selectAccount")} disabled={busy || loadingMembers}
          onChange={(value) => updateEntry(member.memberId, { accountId: value ? Number(value) : undefined })} />
      );
    } },
    { id: "available", header: t("form.available"), align: "end", cell: (member) => {
      const account = accountFor(member);
      return account ? money(account.availableBalance) : "—";
    } },
    { id: "amount", header: t("form.amount"), className: "min-w-44", cell: (member) => (
      <TextField label={t("bulk.amountFor", { member: member.name })} className="[&>span:first-child]:sr-only"
        placeholder="0.00" value={entries[member.memberId]?.amount ?? ""} error={rowErrors[member.memberId]}
        inputMode="decimal" disabled={!member.accounts.length || busy || loadingMembers}
        onChange={(value) => updateEntry(member.memberId, { amount: value })} />
    ) },
  ];

  const batchColumns: DataTableColumn<BatchItem>[] = [
    { id: "member", header: t("table.member"), cell: (item) => {
      const member = batch?.groupId === groupId ? members.find((row) => row.memberId === item.memberId) : undefined;
      return member ? `${member.name} · ${member.memberNo}` : t("bulk.memberId", { id: item.memberId });
    } },
    { id: "account", header: t("form.accountNo"), cell: (item) => {
      const member = batch?.groupId === groupId ? members.find((row) => row.memberId === item.memberId) : undefined;
      return member?.accounts.find((account) => account.accountId === item.accountId)?.accountNo ?? item.accountId;
    } },
    { id: "transaction", header: t("table.transNo"), cell: (item) => item.transactionNo || item.transactionId },
    { id: "amount", header: t("form.amount"), align: "end", cell: (item) => money(item.amount) },
    { id: "balance", header: t("form.balanceAfter"), align: "end", cell: (item) => item.balanceAfter == null ? "—" : money(item.balanceAfter) },
    { id: "voucher", header: t("bulk.voucherId"), cell: (item) => item.voucherId ?? "—" },
    { id: "status", header: t("table.status"), cell: (item) => (
      <Badge caps={false} tone={item.status === 1 ? "success" : item.status === 2 ? "warning" : "danger"}>{t(`statuses.${item.status}`)}</Badge>
    ) },
  ];

  const groupOptions = group && !groupList.some((item) => item.groupId === groupId)
    ? [group, ...groupList] : groupList;

  return (
    <div className="space-y-4">
      <CollapsibleCard title={submitLabel}>
      <form onSubmit={prepare} className="space-y-4" autoComplete="off">
        <div className="space-y-4">
          <p className="text-sm text-muted">{t("bulk.hint", { max: MAX_ROWS })}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label={t("bulk.findGroup")} value={keyword} disabled={busy}
              maxLength={150} onChange={(value) => {
                if (value === keyword) return;
                setKeyword(value);
                setGroupPage(1);
                setGroupsLoading(true);
              }} />
            <SelectField label={t("bulk.group")} value={String(groupId ?? "")} onChange={chooseGroup}
              disabled={busy || Boolean(unconfirmed) || groupsLoading} searchable={false} required
              options={groupOptions.map((item) => ({
                value: String(item.groupId),
                label: [item.groupCode, item.groupName, item.branchName].filter(Boolean).join(" · "),
              }))} />
          </div>
          {groupsError ? (
            <div className="flex flex-wrap items-center gap-2">
              <Alert tone="error">{t("bulk.groupsFailed")}</Alert>
              <Button type="button" size="sm" variant="secondary" onClick={() => setSearchReload((value) => value + 1)}>{t("form.search")}</Button>
            </div>
          ) : null}
          {groupPage > 1 || moreGroups ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" disabled={busy || groupsLoading || groupPage <= 1}
                onClick={() => { setGroupsLoading(true); setGroupPage((value) => value - 1); }}>{t("picker.previous")}</Button>
              <Button type="button" size="sm" variant="secondary" disabled={busy || groupsLoading || !moreGroups}
                onClick={() => { setGroupsLoading(true); setGroupPage((value) => value + 1); }}>{t("picker.next")}</Button>
            </div>
          ) : null}
          {group ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <SelectField label={t("form.mode")} value={mode ?? ""} clearable={false} disabled={busy}
                options={TRANS_MODES.map((value) => ({ value, label: t(`modes.${value}`) }))}
                onChange={(value) => setMode(TRANS_MODES.find((code) => code === value))} />
              <DateField label={t("form.transDate")} value={transDate} max={today} disabled={busy}
                onChange={(value) => {
                  if (effectDate > (value || today)) setEffectDate("");
                  setTransDate(value);
                }} />
              <DateField label={t("form.effectDate")} value={effectDate} max={transDate || today} disabled={busy} onChange={setEffectDate} />
              <SelectField label={t("form.officer")} value={foId} disabled={busy}
                placeholder={t("form.officerPlaceholder")} options={officers} onChange={(value) => {
                  officerEdited.current = true;
                  setFoId(value);
                }} />
              <TextField label={t("form.narration")} value={narration} maxLength={75} disabled={busy} onChange={setNarration} />
              <TextField label={t("form.remarks")} value={remarks} maxLength={250} disabled={busy} onChange={setRemarks} />
            </div>
          ) : null}
        </div>
        {group ? (
          <>
            <DataTable data={members} columns={memberColumns} title={group.groupName}
              getRowKey={(row) => String(row.memberId)} loading={loadingMembers} error={Boolean(memberError)}
              errorMessage={memberError} onRetry={() => setMemberReload((value) => value + 1)}
              actions={<Button type="button" variant="secondary" size="sm" icon={RefreshCw}
                disabled={busy || loadingMembers} onClick={() => setMemberReload((value) => value + 1)}>{t("bulk.refreshMembers")}</Button>}
              emptyTitle={t("bulk.noMembers")} minWidth="660px" maxVisibleRows={10} />
            {error && !unconfirmed ? <Alert tone="error">{error}</Alert> : null}
            {unconfirmed ? (
              <Alert tone="warning" className="flex flex-wrap items-center justify-between gap-2">
                <span>{t("bulk.retrySame")}</span>
                <Button type="button" size="sm" variant="secondary" loading={busy}
                  disabled={readingBatch} onClick={() => void save(unconfirmed)}>{t("bulk.retryBatch")}</Button>
              </Alert>
            ) : null}
            {message ? <Alert tone="success">{message}</Alert> : null}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-4">
              <p className="text-sm font-medium" aria-live="polite">{t("bulk.total", { count: entered.length, amount: money(total) })}</p>
              <Button type="submit" icon={Send} loading={busy} disabled={busy || Boolean(unconfirmed) || readingBatch || loadingMembers || Boolean(memberError) || entered.length === 0}>
                {submitLabel}
              </Button>
            </div>
          </>
        ) : null}
      </form>
      </CollapsibleCard>
      <form className="space-y-3 rounded-[var(--radius-card)] border border-border bg-surface p-4"
        onSubmit={(event) => { event.preventDefault(); void lookupBatch(batchId); }}>
        <div className="flex flex-wrap items-end gap-2">
          <TextField label={t("bulk.batchId")} value={batchId} inputMode="numeric" restrict="digits" onChange={setBatchId} disabled={readingBatch || busy} />
          <Button type="submit" variant="secondary" loading={readingBatch} disabled={busy || !batchId}>{t("bulk.viewBatch")}</Button>
        </div>
        {batchError ? <Alert tone="error">{batchError}</Alert> : null}
      </form>
      {batch ? (
        <DataTable data={batch.items} columns={batchColumns} getRowKey={(row) => String(row.transactionId)}
          title={t("bulk.batchTitle", { id: batch.batchId })}
          description={t("bulk.batchSummary", { posted: batch.items.filter((item) => item.status === 1).length,
            pending: batch.items.filter((item) => item.status === 2).length,
            rejected: batch.items.filter((item) => item.status === 3).length })}
          minWidth="680px" maxVisibleRows={10}
          actions={<Button type="button" variant="secondary" size="sm" icon={RefreshCw}
            disabled={busy || readingBatch} onClick={() => void lookupBatch(String(batch.batchId))}>{t("bulk.refreshBatch")}</Button>} />
      ) : null}
      <ConfirmDialog open={review !== null} onClose={() => setReview(null)} onConfirm={() => review ? save(review) : undefined}
        title={submitLabel} confirmLabel={submitLabel}
        description={review ? t("bulk.confirm", { group: group?.groupName ?? "", count: review.items.length, amount: money(total) }) : undefined} />
    </div>
  );
}
