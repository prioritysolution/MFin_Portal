"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRightLeft, Save, UserMinus, UserPlus, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Skeleton } from "@/components/ui/Skeleton";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { DateField, SelectField, TextAreaField, TextField } from "@/components/ui/Form";
import { Select, type SelectOption } from "@/components/ui/Select";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { showToast } from "@/components/ui/toast";
import {
  DEFAULT_SEARCH_DEBOUNCE_MS,
  isAbortError,
  useAbortableRequest,
  useDebouncedValue,
} from "@/hooks";
import { fetchGroups } from "@/features/onboarding/group-management/services/group-client";
import { fetchMembers, isMemberClientError } from "@/features/onboarding/member-registration/services/member-client";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import type { Member } from "@/features/onboarding/member-registration/types/member.types";
import {
  assignMembers,
  editMembership,
  exitMember,
  fetchMemberships,
  isMemberGroupClientError,
  reassignMember,
} from "@/features/onboarding/group-member-mapping/services/member-group-client";
import type {
  GroupMembership,
  MemberRole,
} from "@/features/onboarding/group-member-mapping/types/member-group.types";
import {
  MEMBER_ROLES,
  genderBlock,
  groupCapacity,
  normalizeRole,
  todayYmd,
} from "@/features/onboarding/group-member-mapping/lib/group-rules";
import { MIN_GROUP_MEMBERS } from "@/features/onboarding/group-member-mapping/types/member-group.types";

function messageField(message: string): "group" | "role" | "date" | "reason" | "general" {
  const text = message.toLowerCase();
  if (text.includes("exit reason")) return "reason";
  if (text.includes("date")) return "date";
  if (text.includes("already has a")) return "role";
  if (
    text.includes("is full") ||
    text.includes("already in group") ||
    text.includes("women") ||
    text.includes("men") ||
    text.includes("branch") ||
    text.includes("center")
  ) {
    return "group";
  }
  return "general";
}

function heldRoles(roster: GroupMembership[], exceptMemberId?: number): Set<MemberRole> {
  const held = new Set<MemberRole>();
  for (const row of roster) {
    if (!row.isActive || row.memberId === exceptMemberId) continue;
    const role = normalizeRole(row.memberRole);
    if (role !== "Member") held.add(role);
  }
  return held;
}

export function AssignMembersModal({
  open,
  group,
  roster,
  onClose,
  onSaved,
}: {
  open: boolean;
  group: Group | null;
  roster: GroupMembership[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const t = useTranslations("onboarding.groupMemberMapping");
  const tCommon = useTranslations("common");
  const tUi = useTranslations("ui");
  const tReport = useTranslations("reportUi");
  const [keyword, setKeyword] = useState("");
  const debouncedKeyword = useDebouncedValue(keyword.trim(), DEFAULT_SEARCH_DEBOUNCE_MS);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const searchKey = useRef("");
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const [joinDate, setJoinDate] = useState(todayYmd());
  const [candidates, setCandidates] = useState<Member[]>([]);
  const [selected, setSelected] = useState<Record<number, MemberRole>>({});
  const [loading, setLoading] = useState(false);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [retryCount, setRetryCount] = useState(0);
  const [rowErrorId, setRowErrorId] = useState<number | null>(null);
  const { abort, run } = useAbortableRequest();

  const capacity = groupCapacity(group?.memberNo);
  const remaining = Math.max(0, capacity - (group?.activeMembers ?? roster.filter((row) => row.isActive).length));
  const taken = heldRoles(roster);

  useEffect(() => {
    if (!open || !group) {
      abort();
      return;
    }
    setJoinDate(todayYmd());
    setSelected({});
    setError("");
    setLoadError("");
    setRowErrorId(null);
    setKeyword("");
    setPage(1);
    setTotal(0);
    setHasMore(false);
    searchKey.current = "";
    setCandidates([]);
    setReady(false);
  }, [abort, open, group]);

  useEffect(() => {
    if (!open || !group) return;
    if (debouncedKeyword !== keyword.trim()) return;
    const nextKey = `${group.groupId}:${group.branchId}:${debouncedKeyword}`;
    if (searchKey.current !== nextKey) {
      searchKey.current = nextKey;
      setCandidates([]);
      setTotal(0);
      setHasMore(false);
      setReady(false);
      if (page !== 1) { setPage(1); return; }
    }

    let active = true;
    setLoading(true);
    setLoadError("");

    void run((signal) =>
      fetchMembers(
        {
          branchId: group.branchId,
          statusCd: 1,
          unassigned: true,
          keyword: debouncedKeyword || undefined,
          perPage: 50,
          page,
        },
        { signal },
      ),
    )
      .then((outcome) => {
        if (!active || outcome.status === "aborted") return;
        if (outcome.data.meta.page !== page) throw new Error(t("requestFailed"));
        setCandidates((current) => {
          const unique = new Map<number, Member>((page === 1 ? [] : current).map((member) => [member.memberId, member]));
          for (const member of outcome.data.items) unique.set(member.memberId, member);
          return Array.from(unique.values());
        });
        setTotal(outcome.data.meta.total);
        setHasMore(outcome.data.meta.hasMore);
        setReady(true);
      })
      .catch((caught: unknown) => {
        if (!active || isAbortError(caught)) return;
        if (page === 1) setCandidates([]);
        setLoadError(
          isMemberClientError(caught) || caught instanceof Error ? caught.message : t("requestFailed"),
        );
        setReady(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      abort();
    };
  }, [abort, debouncedKeyword, group, keyword, open, page, retryCount, run, t]);

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || !hasMore || loading || loadError || debouncedKeyword !== keyword.trim()) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) { observer.disconnect(); setPage((current) => current + 1); }
    });
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasMore, loading, loadError, debouncedKeyword, keyword, candidates]);

  const pickedRoles = new Set(Object.values(selected).filter((role) => role !== "Member"));

  function toggle(member: Member, blocked: boolean) {
    if (blocked) return;
    setSelected((current) => {
      const next = { ...current };
      if (next[member.memberId] != null) {
        delete next[member.memberId];
        return next;
      }
      if (Object.keys(next).length >= remaining) return current;
      next[member.memberId] = "Member";
      return next;
    });
  }

  async function submit() {
    if (!group) return;
    const members = Object.entries(selected).map(([memberId, memberRole]) => ({
      memberId: Number(memberId),
      memberRole,
    }));
    if (members.length === 0) return;
    setSaving(true);
    setError("");
    setRowErrorId(null);
    try {
      const saved = await assignMembers({ groupId: group.groupId, joinDate, members });
      onSaved(saved.message);
      onClose();
    } catch (caught) {
      const message = isMemberGroupClientError(caught) ? caught.message : t("requestFailed");
      const match = /member\s+(\d+)/i.exec(message);
      setRowErrorId(match ? Number(match[1]) : null);
      setError(message);
    } finally {
      setSaving(false);
    }
  }

  const count = Object.keys(selected).length;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={t("addTitle", { group: group?.groupName ?? "" })}
      subtitle={t("remaining", { count: remaining })}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button type="button" icon={UserPlus} loading={saving} disabled={count === 0} onClick={() => void submit()}>
            {t("addSelected", { count })}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <DateField
          label={t("joinDate")}
          value={joinDate}
          onChange={setJoinDate}
          max={todayYmd()}
        />
        <TextField
          label={t("searchMembers")}
          value={keyword}
          onChange={(value) => { setKeyword(value); setPage(1); searchKey.current = ""; setCandidates([]); setHasMore(false); setReady(false); }}
          placeholder={t("searchMembersPlaceholder")}
          trailing={
            keyword ? (
              <button
                type="button"
                aria-label={tUi("selectClear")}
                onClick={() => { setKeyword(""); setPage(1); searchKey.current = ""; setCandidates([]); setHasMore(false); setReady(false); }}
                className="rounded-md p-1 text-muted hover:bg-surface-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : undefined
          }
        />
        {loadError ? (
          <Alert tone="error">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{loadError}</span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => setRetryCount((c) => c + 1)}
              >
                {tCommon("retry")}
              </Button>
            </div>
          </Alert>
        ) : null}
        {error ? <p className="text-sm text-danger">{error}</p> : null}
        <ul className="space-y-2" aria-busy={loading}>
          {loading && !ready
            ? Array.from({ length: 3 }).map((_, index) => (
                <li key={index} className="rounded-xl border border-border bg-surface p-3">
                  <Skeleton className="h-14 w-full" />
                </li>
              ))
            : null}
          {ready && !loadError && candidates.length === 0 ? (
            <li className="rounded-xl border border-dashed border-border bg-surface-muted px-4 py-8 text-center text-sm text-muted">
              {t("noCandidates")}
            </li>
          ) : null}
          {candidates.map((member) => {
            const gender = genderBlock(member.genderCd, group?.groupGenderDesc);
            const inGroup = member.groupId != null;
            const picked = selected[member.memberId] != null;
            const blocked = inGroup || gender != null || (!picked && count >= remaining);
            const reason = inGroup
              ? t("inGroupUseMove", { group: member.groupName ?? "" })
              : gender === "women"
                ? t("womenOnly")
                : gender === "men"
                  ? t("menOnly")
                  : null;
            const initial = member.memberName.trim().charAt(0).toUpperCase();
            return (
              <li
                key={member.memberId}
                className={`rounded-xl border bg-surface p-3 shadow-[var(--shadow-card)] ${
                  rowErrorId === member.memberId
                    ? "border-danger"
                    : picked
                      ? "border-brand/40 bg-brand-soft"
                      : "border-border"
                } ${loading ? "opacity-70" : ""}`}
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-start gap-3 text-sm">
                    <div className="pt-2.5">
                      <Checkbox
                        label=""
                        aria-label={member.memberName}
                        checked={picked}
                        disabled={blocked && !picked}
                        onChange={() => toggle(member, Boolean(blocked && !picked))}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={blocked && !picked}
                      onClick={() => toggle(member, Boolean(blocked && !picked))}
                      className="flex min-w-0 flex-1 items-start gap-3 text-start disabled:cursor-not-allowed"
                    >
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-semibold text-brand-ink">
                        {initial}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-slate-900">{member.memberName}</span>
                        <span className="mt-0.5 block truncate text-muted">
                          {[member.refCode, member.mobileNo].filter(Boolean).join(" · ")}
                        </span>
                        <span className="mt-0.5 block text-muted">
                          {[member.genderDesc, member.age].filter((part) => part != null && part !== "").join(" · ")}
                        </span>
                        {reason ? <span className="mt-1 block text-amber-700">{reason}</span> : null}
                      </span>
                    </button>
                  </div>
                  <Select
                    aria-label={t("role")}
                    size="sm"
                    searchable={false}
                    clearable={false}
                    className="w-full sm:w-44"
                    disabled={!picked}
                    value={selected[member.memberId] ?? "Member"}
                    onChange={(value) =>
                      setSelected((current) => ({ ...current, [member.memberId]: value as MemberRole }))
                    }
                    options={MEMBER_ROLES.filter((role) => {
                      if (role === "Member") return true;
                      if (selected[member.memberId] === role) return true;
                      return !taken.has(role) && !pickedRoles.has(role);
                    }).map((role) => ({ value: role, label: t(`roles.${role}`) }))}
                  />
                </div>
              </li>
            );
          })}
        </ul>
        {candidates.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <span>{tReport("loaded", { count: candidates.length, total })}</span>
            {hasMore ? <div ref={loadMoreRef}><Button type="button" size="sm" variant="secondary" disabled={loading || Boolean(loadError)} onClick={() => setPage((p) => p + 1)}>{tReport("loadMore")}</Button></div> : null}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

export function MoveMemberModal({
  open,
  group,
  row,
  minMembers = MIN_GROUP_MEMBERS,
  onClose,
  onSaved,
  onWarning,
}: {
  open: boolean;
  group: Group | null;
  row: GroupMembership | null;
  minMembers?: number;
  onClose: () => void;
  onSaved: (message: string) => void;
  onWarning: (message: string) => void;
}) {
  const t = useTranslations("onboarding.groupMemberMapping");
  const [groups, setGroups] = useState<Group[]>([]);
  const [targetRoster, setTargetRoster] = useState<GroupMembership[]>([]);
  const [groupId, setGroupId] = useState("");
  const [role, setRole] = useState<MemberRole>("Member");
  const [transferDate, setTransferDate] = useState(todayYmd());
  const [reason, setReason] = useState("");
  const [fieldError, setFieldError] = useState<{ field: string; message: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !group || !row) return;
    const controller = new AbortController();
    setGroupId("");
    setTargetRoster([]);
    setRole("Member");
    setTransferDate(todayYmd());
    setReason("");
    setFieldError(null);
    fetchGroups(
      {
        branchId: group.branchId,
        centerId: group.centerId ?? undefined,
        statusCd: 1,
        perPage: 200,
        page: 1,
      },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) {
          setGroups(result.items.filter((item) => item.groupId !== group.groupId));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setGroups([]);
      });
    return () => controller.abort();
  }, [open, group, row]);

  useEffect(() => {
    if (!groupId) {
      setTargetRoster([]);
      return;
    }
    fetchMemberships({ groupId: Number(groupId), isActive: true, perPage: 50, page: 1 })
      .then((result) => setTargetRoster(result.items))
      .catch(() => setTargetRoster([]));
  }, [groupId]);

  useEffect(() => {
    if (role !== "Member" && heldRoles(targetRoster).has(role)) setRole("Member");
  }, [targetRoster, role]);

  const active = group?.activeMembers ?? 0;
  const roleName = row ? normalizeRole(row.memberRole) : "Member";

  const options: SelectOption[] = groups.map((item) => {
    const capacity = groupCapacity(item.memberNo);
    const full = item.activeMembers >= capacity;
    const gender = genderBlock(row?.genderCd, item.groupGenderDesc);
    const reasonText = full ? t("groupFull") : gender === "women" ? t("womenOnly") : gender === "men" ? t("menOnly") : "";
    return {
      value: String(item.groupId),
      label: reasonText
        ? `${item.groupName} · ${item.activeMembers}/${capacity} · ${reasonText}`
        : `${item.groupName} · ${item.activeMembers}/${capacity}`,
      disabled: full || gender != null,
    };
  });

  async function submit() {
    if (!row || !groupId) return;
    setSaving(true);
    setFieldError(null);
    try {
      const saved = await reassignMember({
        memberId: row.memberId,
        groupId: Number(groupId),
        memberRole: role,
        transferDate,
        reason: reason.trim() || undefined,
      });
      onSaved(saved.message);
      onClose();
    } catch (caught) {
      if (isMemberGroupClientError(caught) && caught.warning) {
        onWarning(caught.message);
        onClose();
        return;
      }
      const message = isMemberGroupClientError(caught) ? caught.message : t("requestFailed");
      setFieldError({ field: messageField(message), message });
      if (messageField(message) === "general") showToast(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("moveTitle", { name: row?.memberName ?? "" })}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button type="button" icon={ArrowRightLeft} loading={saving} disabled={!groupId} onClick={() => void submit()}>
            {t("move")}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <div className="rounded-lg border border-border bg-slate-50 p-3">
          <p className="font-medium text-slate-900">{group?.groupName}</p>
          <p className="text-muted">
            {t(`roles.${roleName}`)} · {row?.joinDate}
          </p>
        </div>
        <SelectField
          label={t("newGroup")}
          placeholder={t("selectGroup")}
          value={groupId}
          onChange={setGroupId}
          options={options}
          error={fieldError?.field === "group" ? fieldError.message : undefined}
        />
        <SelectField
          label={t("roleInGroup")}
          value={role}
          onChange={(value) => setRole(value as MemberRole)}
          options={MEMBER_ROLES.filter((item) => item === "Member" || !heldRoles(targetRoster).has(item)).map((item) => ({
            value: item,
            label: t(`roles.${item}`),
          }))}
          error={fieldError?.field === "role" ? fieldError.message : undefined}
        />
        <DateField
          label={t("transferDate")}
          value={transferDate}
          onChange={setTransferDate}
          min={row?.joinDate ?? undefined}
          max={todayYmd()}
          error={fieldError?.field === "date" ? fieldError.message : undefined}
        />
        <TextAreaField
          label={t("reason")}
          value={reason}
          maxLength={200}
          onChange={setReason}
          placeholder={t("reasonPlaceholder")}
          rows={3}
        />
        {roleName !== "Member" ? (
          <p className="text-amber-800">{t("willLoseRole", { group: group?.groupName ?? "", role: t(`roles.${roleName}`) })}</p>
        ) : null}
        {active - 1 < minMembers ? (
          <p className="text-amber-800">
            {t("willDropBelow", { group: group?.groupName ?? "", count: Math.max(0, active - 1), minimum: minMembers })}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

export function EditMembershipModal({
  open,
  group,
  row,
  roster,
  onClose,
  onSaved,
}: {
  open: boolean;
  group: Group | null;
  row: GroupMembership | null;
  roster: GroupMembership[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const t = useTranslations("onboarding.groupMemberMapping");
  const [role, setRole] = useState<MemberRole>("Member");
  const [joinDate, setJoinDate] = useState("");
  const [swap, setSwap] = useState<GroupMembership | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !row || !group) return;
    setRole(normalizeRole(row.memberRole));
    setJoinDate(row.joinDate ?? todayYmd());
    setError("");
    setSwap(null);
  }, [open, row, group]);

  const taken = row ? heldRoles(roster, row.memberId) : new Set<MemberRole>();

  async function save(nextRole: MemberRole, holder: GroupMembership | null) {
    if (!row) return;
    setSaving(true);
    setError("");
    try {
      if (holder) {
        await editMembership({ memGroupId: holder.memGroupId, memberRole: "Member" });
      }
      const input: Parameters<typeof editMembership>[0] = { memGroupId: row.memGroupId };
      if (nextRole !== normalizeRole(row.memberRole) || holder) input.memberRole = nextRole;
      if (joinDate && joinDate !== row.joinDate) input.joinDate = joinDate;
      const saved = await editMembership(input);
      onSaved(saved.message);
      onClose();
    } catch (caught) {
      setError(isMemberGroupClientError(caught) ? caught.message : t("requestFailed"));
    } finally {
      setSaving(false);
    }
  }

  function submit() {
    if (!row) return;
    const holder = roster.find(
      (item) => item.isActive && item.memberId !== row.memberId && normalizeRole(item.memberRole) === role && role !== "Member",
    );
    if (holder) {
      setSwap(holder);
      return;
    }
    void save(role, null);
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={t("editTitle", { name: row?.memberName ?? "" })}
        footer={
          <>
            <Button type="button" variant="secondary" onClick={onClose}>
              {t("cancel")}
            </Button>
            <Button type="button" icon={Save} loading={saving} onClick={submit}>
              {t("save")}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <SelectField
            label={t("role")}
            searchable={false}
            clearable={false}
            value={role}
            onChange={(value) => setRole(value as MemberRole)}
            options={MEMBER_ROLES.filter((item) => item === "Member" || item === role || !taken.has(item)).map(
              (item) => ({ value: item, label: t(`roles.${item}`) }),
            )}
          />
          <DateField
            label={t("joinDate")}
            value={joinDate}
            onChange={setJoinDate}
            max={todayYmd()}
          />
          {error ? <p className="text-sm text-danger">{error}</p> : null}
        </div>
      </Modal>
      <ConfirmDialog
        open={swap != null}
        onClose={() => setSwap(null)}
        title={t("swapTitle")}
        description={t("swapBody", {
          holder: swap?.memberName ?? "",
          role: t(`roles.${role}`),
          name: row?.memberName ?? "",
        })}
        confirmLabel={t("save")}
        variant="warning"
        onConfirm={() => save(role, swap)}
      />
    </>
  );
}

export function ExitMemberModal({
  open,
  group,
  row,
  minMembers = MIN_GROUP_MEMBERS,
  onClose,
  onSaved,
  onWarning,
}: {
  open: boolean;
  group: Group | null;
  row: GroupMembership | null;
  minMembers?: number;
  onClose: () => void;
  onSaved: (message: string) => void;
  onWarning: (message: string) => void;
}) {
  const t = useTranslations("onboarding.groupMemberMapping");
  const [reason, setReason] = useState("");
  const [exitDate, setExitDate] = useState(todayYmd());
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const roleName = row ? normalizeRole(row.memberRole) : "Member";
  const active = group?.activeMembers ?? 0;

  useEffect(() => {
    if (!open) return;
    setReason("");
    setExitDate(todayYmd());
    setError("");
  }, [open]);

  async function submit() {
    if (!row) return;
    if (!reason.trim()) {
      setError(t("reasonRequired"));
      return;
    }
    setSaving(true);
    setError("");
    try {
      const saved = await exitMember({ memberId: row.memberId, reason: reason.trim(), exitDate });
      onSaved(saved.message);
      onClose();
    } catch (caught) {
      if (isMemberGroupClientError(caught) && caught.warning) {
        onWarning(caught.message);
        onClose();
        return;
      }
      setError(isMemberGroupClientError(caught) ? caught.message : t("requestFailed"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("removeTitle", { name: row?.memberName ?? "", group: group?.groupName ?? "" })}
      footer={
        <>
          <Button type="button" variant="secondary" onClick={onClose}>
            {t("cancel")}
          </Button>
          <Button type="button" variant="danger" icon={UserMinus} loading={saving} onClick={() => void submit()}>
            {t("remove")}
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <TextAreaField
          label={t("reason")}
          required
          rows={3}
          maxLength={200}
          value={reason}
          onChange={(value) => {
            setReason(value);
            if (error) setError("");
          }}
          placeholder={t("reasonPlaceholder")}
          hint={`${reason.length}/200`}
          error={error || undefined}
        />
        <DateField
          label={t("exitDate")}
          value={exitDate}
          onChange={setExitDate}
          min={row?.joinDate ?? undefined}
          max={todayYmd()}
        />
        {roleName !== "Member" ? (
          <p className="text-amber-800">{t("willLoseRole", { group: group?.groupName ?? "", role: t(`roles.${roleName}`) })}</p>
        ) : null}
        {active - 1 < minMembers ? (
          <p className="text-amber-800">
            {t("willDropBelow", { group: group?.groupName ?? "", count: Math.max(0, active - 1), minimum: minMembers })}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
