"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { RefreshCw, Send } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { CollapsibleCard } from "@/components/shared/CollapsibleCard";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { WithdrawalMedia } from "./WithdrawalAccountDetails";
import { withdrawalMediaSource } from "../utils/withdrawal-media";
import { DateField, SelectField, TextField } from "@/components/ui/Form";
import { useBusinessDay } from "@/features/auth/hooks/useBusinessDay";
import { fetchStaffList } from "@/features/master/staff/services/staff-client";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import { SavingsCollectionGroupSelect } from "./SavingsCollectionGroupSelect";
import { TRANS_MODES, UTR_PATTERN, type DepositTransMode } from "../savings-transaction.constants";
import {
  fetchGroupCollectionMembers,
  fetchGroupCollectionBatchByRequestId,
  isSavingsTransactionClientError,
  postGroupCollectionBatch,
} from "../services/savings-transaction-client";
import type { GroupCollectionBatch, GroupCollectionInput, GroupCollectionMember, GroupCollectionType } from "../types/savings-group-collection.types";

type Entry = { accountId?: number; amount?: string };
type Draft = Omit<GroupCollectionInput, "requestId">;
const MAX_ROWS = 200;

function accountDisplay(account: GroupCollectionMember["accounts"][number]): string {
  return [account.accountNo, account.schemeName].filter(Boolean).join(" · ");
}

function fieldErrors(details: unknown) {
  if (details && typeof details === "object" && "fieldErrors" in details &&
      details.fieldErrors && typeof details.fieldErrors === "object") {
    return details.fieldErrors as Record<string, string[]>;
  }
  return {};
}

export function SavingsGroupCollectionPanel({
  transactionType,
  writesEnabled,
  depositModeOptions,
  group,
  members,
  onMembersChange,
  onGroupChange,
  expanded: controlledExpanded,
  onExpandedChange,
  onLockChange,
  onSaved,
}: {
  transactionType: GroupCollectionType;
  writesEnabled: boolean;
  depositModeOptions?: { value: DepositTransMode; label: string }[];
  group: Group | null;
  onGroupChange: (group: Group | null) => void;
  members: GroupCollectionMember[];
  onMembersChange: (items: GroupCollectionMember[]) => void;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  onLockChange: (locked: boolean) => void;
  onSaved: (batch: GroupCollectionBatch, message: string) => void;
}) {
  const t = useTranslations("deposits.savingsTransaction");
  const w = useTranslations("withdrawalDashboard");
  const ui = useTranslations("ui");
  const format = useFormatter();
  const money = (value: number) => format.number(value, { style: "currency", currency: "INR" });
  const { businessDate: today } = useBusinessDay();
  const withdrawal = transactionType === 2;
  const submitLabel = t(withdrawal ? "bulk.postWithdrawal" : "bulk.postDeposit");
  const groupId = group?.groupId;
  const [localExpanded, setLocalExpanded] = useState(true);
  const expanded = controlledExpanded ?? localExpanded;
  const setExpanded = (next: boolean) => {
    if (controlledExpanded == null) setLocalExpanded(next);
    onExpandedChange?.(next);
  };
  const [memberSearch, setMemberSearch] = useState("");
  const [memberPage, setMemberPage] = useState(1);
  const [memberPageSize, setMemberPageSize] = useState(20);
  const [loadingMembers, setLoadingMembers] = useState(Boolean(groupId));
  const [memberError, setMemberError] = useState("");
  const [memberReload, setMemberReload] = useState(0);
  const [entries, setEntries] = useState<Record<number, Entry>>({});
  const [verification, setVerification] = useState<{ name: string; account: GroupCollectionMember["accounts"][number] } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [rowErrors, setRowErrors] = useState<Record<number, string>>({});
  const [mode, setMode] = useState<Draft["mode"]>("CA");
  const [utrNo, setUtrNo] = useState("");
  const [utrError, setUtrError] = useState("");
  const [transDate, setTransDate] = useState(today);
  const [effectDate, setEffectDate] = useState(today);
  const prevBusinessDateRef = useRef(today);

  useEffect(() => {
    const prev = prevBusinessDateRef.current;
    if (prev === today) return;
    prevBusinessDateRef.current = today;
    setTransDate((current) => (current === prev ? today : current));
    setEffectDate((current) => (current === prev ? today : current));
  }, [today]);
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
  const entryLocked = busy || unconfirmed != null;
  const groupModeOptions = withdrawal
    ? TRANS_MODES.map((value) => ({ value, label: t(`modes.${value}`) }))
    : (depositModeOptions ?? []);
  const selectedModeValid = groupModeOptions.some((option) => option.value === mode);

  useEffect(() => {
    if (!groupModeOptions.some((option) => option.value === mode)) {
      const next = groupModeOptions[0]?.value;
      if (next !== mode) setMode(next);
    }
  }, [groupModeOptions, mode, withdrawal]);
  const hasAmounts = Object.values(entries).some((entry) => Boolean(entry.amount?.trim()));
  const needsConfirmation = hasAmounts || entryLocked;

  useEffect(() => {
    if (!needsConfirmation) return;

    const message = ui("formDiscardMessage");
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const navigation = (window as Window & {
      navigation?: EventTarget;
    }).navigation;
    const onNavigate = (event: Event) => {
      const next = event as Event & {
        hashChange?: boolean;
        destination?: { url: string };
      };
      if (!next.cancelable || next.hashChange || !next.destination?.url) return;
      const target = new URL(next.destination.url);
      if (target.origin !== window.location.origin) return;
      if (target.pathname === window.location.pathname) return;
      if (entryLocked || !window.confirm(message)) event.preventDefault();
    };
    const onClick = (event: MouseEvent) => {
      if (navigation || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.hasAttribute("download") || (anchor.target && anchor.target !== "_self")) return;
      const target = new URL(anchor.href, window.location.href);
      if (target.origin !== window.location.origin || target.pathname === window.location.pathname) return;
      if (entryLocked || !window.confirm(message)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    navigation?.addEventListener("navigate", onNavigate);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      navigation?.removeEventListener("navigate", onNavigate);
      document.removeEventListener("click", onClick, true);
    };
  }, [needsConfirmation, entryLocked, ui]);

  useEffect(() => {
    if (!groupId) return;
    let cancelled = false;
    setLoadingMembers(true);
    setMemberError("");
    fetchGroupCollectionMembers(groupId)
      .then((result) => {
        if (!cancelled) onMembersChange(result);
      })
      .catch((err: unknown) => {
        if (!cancelled) setMemberError(isSavingsTransactionClientError(err) ? err.message : t("bulk.membersFailed"));
      })
      .finally(() => {
        if (!cancelled) setLoadingMembers(false);
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, memberReload, onMembersChange, t]);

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
        if (!officerEdited.current && group?.foId != null &&
            result.items.some((staff) => staff.staffId === group.foId)) {
          setFoId(String(group.foId));
        }
      })
      .catch(() => {
        if (active) setOfficers([]);
      });
    return () => { active = false; };
  }, [groupId, group?.branchId, group?.foId]);

  function updateEntry(memberId: number, change: Entry) {
    setEntries((current) => ({ ...current, [memberId]: { ...current[memberId], ...change } }));
    setRowErrors((current) => ({ ...current, [memberId]: "" }));
    setError("");
  }

  function showRowErrors(issues: Record<number, string>) {
    setRowErrors(issues);
    const first = members.findIndex((member) => Boolean(issues[member.memberId]));
    if (first >= 0) {
      setMemberSearch("");
      setMemberPage(Math.floor(first / memberPageSize) + 1);
    }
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
    if (!writesEnabled || !groupId || entryLocked || loadingMembers || memberError || !selectedModeValid) return;
    setError("");
    setUtrError("");
    if (entered.length < 1 || entered.length > MAX_ROWS) {
      setError(t("bulk.rowLimit", { max: MAX_ROWS }));
      return;
    }
    const normalizedUtr = utrNo.trim().toUpperCase();
    if (!withdrawal && mode === "OL" && !UTR_PATTERN.test(normalizedUtr)) {
      const message = t("form.utrRequired");
      setUtrError(message);
      setError(message);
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
    showRowErrors(issues);
    if (Object.keys(issues).length) {
      setError(t("bulk.fixRows"));
      return;
    }
    setReview({
      groupId, transactionType, mode,
      utrNo: !withdrawal && mode === "OL" ? normalizedUtr : undefined,
      transDate: transDate || undefined,
      effectDate: effectDate || undefined,
      foId: foId ? Number(foId) : undefined,
      narration: narration.trim() || undefined,
      remarks: remarks.trim() || undefined,
      items,
    });
  }

  async function save(draft: Draft) {
    if (!writesEnabled || submitting.current) return;
    submitting.current = true;
    setBusy(true);
    onLockChange(true);
    setError("");
    const key = JSON.stringify(draft);
    let keepLocked = false;
    try {
      const requestId = requestIds.current.get(key) ?? crypto.randomUUID();
      requestIds.current.set(key, requestId);
      let result: { batch: GroupCollectionBatch; message: string };
      if (unconfirmed) {
        try {
          const batch = await fetchGroupCollectionBatchByRequestId(requestId);
          const expected = new Map(draft.items.map((item) => [item.memberId, item]));
          if (batch.groupId !== draft.groupId || batch.transactionType !== draft.transactionType ||
              batch.items.length !== expected.size || new Set(batch.items.map((item) => item.memberId)).size !== expected.size ||
              batch.items.some((item) => { const original = expected.get(item.memberId); return !original || original.accountId !== item.accountId || Number(original.amount) !== item.amount; })) {
            throw new Error("Saved batch does not match the original request");
          }
          result = { batch, message: "" };
        } catch (lookupError) {
          if (!isSavingsTransactionClientError(lookupError) || lookupError.status !== 404) throw lookupError;
          result = await postGroupCollectionBatch({ ...draft, requestId });
        }
      } else {
        result = await postGroupCollectionBatch({ ...draft, requestId });
      }
      requestIds.current.delete(key);
      setUnconfirmed(null);
      setEntries({});
      setRowErrors({});
      setUtrNo("");
      setUtrError("");
      setTransDate(today);
      setEffectDate(today);
      setMemberReload((value) => value + 1);
      onSaved(result.batch, result.message);
    } catch (err) {
      if (isSavingsTransactionClientError(err) && err.status === 422) {
        const fields = fieldErrors(err.details);
        const issues: Record<number, string> = {};
        draft.items.forEach((item, index) => {
          const field = fields[`items.${index}.amount`]?.[0] || fields[`items.${index}.account_id`]?.[0];
          if (field) issues[item.memberId] = field;
        });
        showRowErrors(issues);
      }
      const outcomeKnown = isSavingsTransactionClientError(err) && err.status >= 400 && err.status < 500 && err.status !== 408;
      keepLocked = !outcomeKnown;
      setUnconfirmed(outcomeKnown ? null : draft);
      setError(outcomeKnown ? err.message : t("bulk.retrySame"));
    } finally {
      setReview(null);
      setBusy(false);
      submitting.current = false;
      onLockChange(keepLocked);
    }
  }

  const memberColumns: DataTableColumn<GroupCollectionMember>[] = [
    { id: "serial", header: t("print.serial"), cell: (member) => member.serialNo },
    { id: "member", header: t("table.member"), cell: (member) => (
      <div><p className="font-medium">{member.name}</p><p className="text-xs text-muted">{member.memberNo}</p></div>
    ) },
    { id: "account", header: t("bulk.passbookAccount"), cell: (member) => {
      if (member.accounts.length === 0) return t("bulk.noAccount");
      if (member.accounts.length === 1) return accountDisplay(member.accounts[0]!);
      return (
        <SelectField label={t("bulk.accountFor", { member: member.name })} hideLabel
          value={String(entries[member.memberId]?.accountId ?? "")}
          options={member.accounts.map((account) => ({
            value: String(account.accountId),
            label: accountDisplay(account),
          }))}
          placeholder={t("bulk.selectAccount")} disabled={entryLocked || loadingMembers}
          onChange={(value) => updateEntry(member.memberId, { accountId: value ? Number(value) : undefined })} />
      );
    } },
    { id: "available", header: t("form.available"), align: "end", cell: (member) => {
      const account = accountFor(member);
      return account ? money(account.availableBalance) : "—";
    } },
    ...(withdrawal ? [{ id: "verification", header: w("verification"), cell: (member: GroupCollectionMember) => {
      const account = accountFor(member);
      return <Button type="button" size="sm" variant="secondary" disabled={!account} onClick={() => { if (account) setVerification({ name: member.name, account }); }}>{w("verification")}</Button>;
    } }] : []),
    { id: "amount", header: t("form.amount"), className: "min-w-44", cell: (member) => (
      <TextField label={t("bulk.amountFor", { member: member.name })} className="[&>span:first-child]:sr-only"
        placeholder="0.00" value={entries[member.memberId]?.amount ?? ""} error={rowErrors[member.memberId]}
        inputMode="decimal" disabled={!accountFor(member) || entryLocked || loadingMembers}
        onChange={(value) => updateEntry(member.memberId, { amount: value })} />
    ) },
  ];

  const keyword = memberSearch.trim().toLocaleLowerCase();
  const filteredMembers = members.filter((member) =>
    [
      member.name,
      member.memberNo,
      ...member.accounts.flatMap((account) => [account.accountNo, account.schemeName ?? ""]),
    ].some((value) => value.toLocaleLowerCase().includes(keyword)),
  );
  const activePage = Math.min(memberPage, Math.max(1, Math.ceil(filteredMembers.length / memberPageSize)));
  const groupSelector = (
    <SavingsCollectionGroupSelect value={group} disabled={entryLocked} onChange={(next) => {
      if (next?.groupId === group?.groupId) return;
      if (hasAmounts && !window.confirm(ui("formDiscardMessage"))) return;
      onGroupChange(next);
    }} />
  );

  return (
    <div className="space-y-4">
      <CollapsibleCard
        title={submitLabel}
        expanded={expanded}
        onExpandedChange={setExpanded}
        actions={
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={RefreshCw}
            disabled={!group || entryLocked || loadingMembers}
            onClick={() => setMemberReload((value) => value + 1)}
          >
            {t("bulk.refreshMembers")}
          </Button>
        }
      >
        <form onSubmit={prepare} className="space-y-4" autoComplete="off">
          <DataTable data={group ? filteredMembers.slice((activePage - 1) * memberPageSize, activePage * memberPageSize) : []} columns={memberColumns}
            getRowKey={(row) => String(row.memberId)} loading={Boolean(group) && loadingMembers} error={Boolean(group && memberError)}
            errorMessage={memberError} onRetry={() => setMemberReload((value) => value + 1)}
            toolbar={<div className="grid gap-3 sm:grid-cols-2">{groupSelector}<TextField label={t("bulk.searchMembers")} value={memberSearch} maxLength={150}
              disabled={!group || entryLocked}
              onKeyDown={(event) => { if (event.key === "Enter") event.preventDefault(); }}
              onChange={(value) => { setMemberSearch(value); setMemberPage(1); }} /></div>}
            pagination={group && filteredMembers.length > 0 ? { page: activePage, pageSize: memberPageSize, total: filteredMembers.length,
              onPageChange: setMemberPage, onPageSizeChange: (size) => { setMemberPageSize(size); setMemberPage(1); } } : undefined}
            emptyTitle={t(!group ? "bulk.selectGroup" : keyword ? "bulk.noMatchingMembers" : "bulk.noMembers")} minWidth="660px"
            className={!group || filteredMembers.length === 0 ? "[&>div:first-child]:!mb-2 [&>div:first-child]:!pb-3 [&>div:last-child]:!py-3" : undefined}
            minHeight={!group || filteredMembers.length === 0 ? "0px" : undefined}
            maxVisibleRows={!group || filteredMembers.length === 0 ? undefined : 8} />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <SelectField label={t("form.mode")} value={selectedModeValid && mode ? mode : ""} clearable={false} disabled={!group || entryLocked}
              options={groupModeOptions}
              onChange={(value) => {
                const nextMode = TRANS_MODES.find((code) => code === value);
                setMode(nextMode);
                if (nextMode !== "OL") {
                  setUtrNo("");
                  setUtrError("");
                }
              }} />
            {!withdrawal && mode === "OL" ? (
              <TextField
                label={t("form.utr")}
                value={utrNo}
                required
                maxLength={25}
                disabled={!group || entryLocked}
                placeholder={t("form.utrPlaceholder")}
                hint={t("form.utrHint")}
                error={utrError || undefined}
                onChange={(value) => {
                  setUtrNo(value.toUpperCase().slice(0, 25));
                  if (utrError) setUtrError("");
                  if (error) setError("");
                }}
              />
            ) : null}
            <DateField label={t("form.transDate")} value={transDate} max={today} disabled={!group || entryLocked}
              onChange={(value) => {
                setEffectDate((current) =>
                  current === transDate || (value && current > value) ? value : current,
                );
                setTransDate(value);
              }} />
            <DateField label={t("form.effectDate")} value={effectDate} max={transDate || today} disabled={!group || entryLocked} onChange={setEffectDate} />
            <SelectField label={t("form.officer")} value={foId} disabled={!group || entryLocked}
              placeholder={t("form.officerPlaceholder")} options={officers} onChange={(value) => {
                officerEdited.current = true;
                setFoId(value);
              }} />
            <TextField label={t("form.narration")} value={narration} maxLength={75} disabled={!group || entryLocked} onChange={setNarration} />
            <TextField label={t("form.remarks")} value={remarks} maxLength={250} disabled={!group || entryLocked} onChange={setRemarks} />
          </div>
          {error && !unconfirmed ? <Alert tone="error">{error}</Alert> : null}
          {unconfirmed ? (
            <Alert tone="warning" className="flex flex-wrap items-center justify-between gap-2">
              <span>{t("bulk.retrySame")}</span>
              <Button type="button" size="sm" variant="secondary" loading={busy} disabled={!writesEnabled}
                onClick={() => void save(unconfirmed)}>{t("bulk.retryBatch")}</Button>
            </Alert>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
            <p className="text-sm font-medium" aria-live="polite">{t("bulk.total", { count: entered.length, amount: money(total) })}</p>
            <Button type="submit" icon={Send} loading={busy} disabled={!writesEnabled || !group || entryLocked || loadingMembers || Boolean(memberError) || entered.length === 0 || !selectedModeValid}>
              {submitLabel}
            </Button>
          </div>
        </form>
      </CollapsibleCard>
      <ConfirmDialog open={review !== null} onClose={() => setReview(null)} onConfirm={() => review ? save(review) : undefined}
        title={submitLabel} confirmLabel={submitLabel}
        description={
          review
            ? [
                t("bulk.confirm", { group: group?.groupName ?? "", count: review.items.length, amount: money(total) }),
                review.utrNo ? `UTR: ${review.utrNo}` : "",
              ]
                .filter(Boolean)
                .join(" · ")
            : undefined
        } />
      <Modal open={verification != null} onClose={() => setVerification(null)} title={w("verification")} subtitle={verification?.name}>
        {verification ? <div className="grid grid-cols-2 gap-3"><WithdrawalMedia key={`${verification.account.accountId}-photo`} source={withdrawalMediaSource(verification.account.photoUrl, verification.account.accountId, "photo")} label={w("photoUnavailable")} onExpand={setPreview} /><WithdrawalMedia key={`${verification.account.accountId}-signature`} source={withdrawalMediaSource(verification.account.signatureUrl, verification.account.accountId, "signature")} label={w("signatureUnavailable")} onExpand={setPreview} /></div> : null}
      </Modal>
      <Modal open={preview != null} onClose={() => setPreview(null)} title={w("preview")}>{preview ? <img src={preview} alt={w("preview")} className="max-h-[65vh] w-full object-contain" /> : null}</Modal>
    </div>
  );
}
