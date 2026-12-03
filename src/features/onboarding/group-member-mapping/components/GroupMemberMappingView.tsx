"use client";

import dynamic from "next/dynamic";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  ArrowRightLeft,
  History,
  Pencil,
  Plus,
  Search,
  UserMinus,
  UsersRound,
} from "lucide-react";
import { ModulePageShell } from "@/components/shared/ModulePageShell";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { EmptyState } from "@/components/shared/EmptyState";
import { DataTable } from "@/components/shared/DataTable/DataTable";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Skeleton } from "@/components/ui/Skeleton";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { showToast } from "@/components/ui/toast";
import { onboardingModulePages } from "@/lib/modules/module.types";
import { getStoredAuthUser } from "@/features/auth/utils/auth-user-storage";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import { fetchCenterList } from "@/features/master/center/services/center-client";
import { fetchGlobalSettings } from "@/features/master/global-settings/services/global-settings-client";
import { fetchGroups } from "@/features/onboarding/group-management/services/group-client";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import {
  fetchMemberGroupCheck,
  fetchMemberships,
  isMemberGroupClientError,
} from "@/features/onboarding/group-member-mapping/services/member-group-client";
import {
  MIN_GROUP_MEMBERS,
  type GroupMembership,
  type MemberRole,
} from "@/features/onboarding/group-member-mapping/types/member-group.types";
import {
  groupCapacity,
  normalizeRole,
} from "@/features/onboarding/group-member-mapping/lib/group-rules";

const AssignMembersModal = dynamic(() =>
  import("@/features/onboarding/group-member-mapping/components/GroupMemberDialogs").then(
    (mod) => mod.AssignMembersModal,
  ),
);
const EditMembershipModal = dynamic(() =>
  import("@/features/onboarding/group-member-mapping/components/GroupMemberDialogs").then(
    (mod) => mod.EditMembershipModal,
  ),
);
const ExitMemberModal = dynamic(() =>
  import("@/features/onboarding/group-member-mapping/components/GroupMemberDialogs").then(
    (mod) => mod.ExitMemberModal,
  ),
);
const MoveMemberModal = dynamic(() =>
  import("@/features/onboarding/group-member-mapping/components/GroupMemberDialogs").then(
    (mod) => mod.MoveMemberModal,
  ),
);

type DialogKind = "assign" | "move" | "edit" | "exit" | null;

function roleBadgeTone(role: MemberRole): BadgeTone {
  if (role === "President") return "violet";
  if (role === "Secretary") return "info";
  if (role === "Treasurer") return "amber";
  return "neutral";
}

export function GroupMemberMappingView() {
  const t = useTranslations("onboarding.groupMemberMapping");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [toast, setToast] = useToastText();
  const [user] = useState(() => getStoredAuthUser());
  const branchBound = Boolean(user && !user.isHead && !user.isAdmin && user.branchId);

  const [branchId, setBranchId] = useState(branchBound ? String(user?.branchId ?? "") : "");
  const [centerId, setCenterId] = useState("");
  const [keyword, setKeyword] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [branches, setBranches] = useState<{ value: string; label: string }[]>([]);
  const [centers, setCenters] = useState<{ value: string; label: string }[]>([]);
  const [minMembers, setMinMembers] = useState(MIN_GROUP_MEMBERS);
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [history, setHistory] = useState(false);
  const [roster, setRoster] = useState<GroupMembership[]>([]);
  const [rosterLoading, setRosterLoading] = useState(false);
  const [rosterError, setRosterError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [dialogsOpened, setDialogsOpened] = useState(false);
  useEffect(() => {
    if (dialog != null) setDialogsOpened(true);
  }, [dialog]);
  const [activeRow, setActiveRow] = useState<GroupMembership | null>(null);
  const [loanMessage, setLoanMessage] = useState("");

  const queryGroupId = Number(searchParams.get("group_id") ?? searchParams.get("groupId") ?? "");
  const queryMemberId = Number(searchParams.get("member_id") ?? searchParams.get("memberId") ?? "");
  const hasExplicitGroupParam = Number.isFinite(queryGroupId) && queryGroupId > 0;
  const hasExplicitMemberParam = Number.isFinite(queryMemberId) && queryMemberId > 0;

  const selected = groups.find((group) => group.groupId === selectedId) ?? null;

  useEffect(() => {
    const handle = window.setTimeout(() => setDebouncedKeyword(keyword.trim()), 300);
    return () => window.clearTimeout(handle);
  }, [keyword]);

  useEffect(() => {
    let active = true;
    fetchGlobalSettings()
      .then((rows) => {
        if (!active) return;
        const minSetting = rows.find((item) => item.id === 3);
        if (minSetting && minSetting.value >= 0) {
          setMinMembers(minSetting.value);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (branchBound) return;
    fetchBranchList({ isActive: 1, perPage: 200 })
      .then((result) =>
        setBranches(
          result.items.map((branch) => ({
            value: String(branch.branchId),
            label: `${branch.branchName} (${branch.branchCode})`,
          })),
        ),
      )
      .catch(() => setBranches([]));
  }, [branchBound]);

  useEffect(() => {
    if (!branchId) {
      setCenters([]);
      return;
    }
    fetchCenterList({ branchId: Number(branchId), isActive: 1, perPage: 200 })
      .then((result) =>
        setCenters(
          result.items.map((center) => ({
            value: String(center.centerId),
            label: center.centerName,
          })),
        ),
      )
      .catch(() => setCenters([]));
  }, [branchId]);

  useEffect(() => {
    const controller = new AbortController();
    setGroupsLoading(true);
    fetchGroups({
      branchId: branchId ? Number(branchId) : undefined,
      centerId: centerId ? Number(centerId) : undefined,
      statusCd: 1,
      keyword: debouncedKeyword || undefined,
      page: 1,
      perPage: 200,
    })
      .then((result) => {
        if (controller.signal.aborted) return;
        setGroups(result.items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setGroups([]);
      })
      .finally(() => {
        if (!controller.signal.aborted) setGroupsLoading(false);
      });
    return () => controller.abort();
  }, [branchId, centerId, debouncedKeyword, reloadKey]);

  useEffect(() => {
    if (hasExplicitGroupParam) setSelectedId(queryGroupId);
  }, [hasExplicitGroupParam, queryGroupId]);

  useEffect(() => {
    if (!hasExplicitMemberParam) return;
    fetchMemberGroupCheck(queryMemberId)
      .then((check) => {
        if (check.groupId) setSelectedId(check.groupId);
      })
      .catch(() => undefined);
  }, [hasExplicitMemberParam, queryMemberId]);

  // Auto-select the first available group when none is selected so the workspace is immediately populated.
  useEffect(() => {
    if (groupsLoading || groups.length === 0) return;
    if (selectedId != null && groups.some((group) => group.groupId === selectedId)) return;
    if (hasExplicitGroupParam && selectedId === queryGroupId) return;
    if (hasExplicitMemberParam && selectedId == null) return;
    setSelectedId(groups[0].groupId);
  }, [groups, groupsLoading, hasExplicitGroupParam, hasExplicitMemberParam, queryGroupId, selectedId]);

  useEffect(() => {
    if (!selectedId) {
      setRoster([]);
      return;
    }
    const controller = new AbortController();
    setRosterLoading(true);
    setRosterError(false);
    fetchMemberships(
      {
        groupId: selectedId,
        isActive: !history,
        page: 1,
        perPage: 50,
        branchId: branchId ? Number(branchId) : undefined,
      },
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted) setRoster(result.items);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setRoster([]);
          setRosterError(true);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setRosterLoading(false);
      });
    return () => controller.abort();
  }, [selectedId, history, branchId, reloadKey]);

  function selectGroup(groupId: number) {
    setSelectedId(groupId);
    setHistory(false);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("groupId");
    params.delete("memberId");
    params.set("group_id", String(groupId));
    router.replace(`/onboarding/group-member-mapping?${params.toString()}`);
  }

  function resetFilters() {
    if (!branchBound) setBranchId("");
    setCenterId("");
    setKeyword("");
    setDebouncedKeyword("");
  }

  async function openChange(kind: "move" | "exit", row: GroupMembership) {
    try {
      const check = await fetchMemberGroupCheck(row.memberId);
      if (!check.canChange) {
        setLoanMessage(check.message);
        return;
      }
      setActiveRow(row);
      setDialog(kind);
    } catch (caught) {
      showToast(isMemberGroupClientError(caught) ? caught.message : t("requestFailed"), "error");
    }
  }

  function saved(message: string) {
    if (message) showToast(message, "success");
    setReloadKey((value) => value + 1);
  }

  const capacity = groupCapacity(selected?.memberNo);
  const activeCount = selected?.activeMembers ?? roster.filter((row) => row.isActive).length;
  const belowMin = selected != null && minMembers > 0 && activeCount < minMembers;
  const fullGroup = selected != null && activeCount >= capacity;
  const hasFiltersApplied = Boolean(keyword || centerId || (!branchBound && branchId));

  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { day: "2-digit", month: "short", year: "numeric" }),
    [locale],
  );

  function formatDate(value: string | null) {
    if (!value) return "—";
    const parsed = new Date(`${value.slice(0, 10)}T00:00:00`);
    return Number.isNaN(parsed.getTime()) ? value : dateFormat.format(parsed);
  }

  const branchOptions = useMemo(
    () => [{ value: "", label: t("allBranches") }, ...branches],
    [branches, t],
  );
  const centerOptions = useMemo(
    () => [{ value: "", label: t("allCenters") }, ...centers],
    [centers, t],
  );

  return (
    <ModulePageShell page={onboardingModulePages.groupMemberMapping}>
      <PageToast message={toast} />

      <FilterPanel onReset={resetFilters}>
        <label className="relative block min-w-[14rem] flex-1 sm:max-w-md">
          <span className="mb-1.5 block text-xs font-semibold text-slate-600">
            {t("searchGroups")}
          </span>
          <span className="relative block">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-soft" />
            <Input
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder={t("searchGroups")}
              className="pl-9"
            />
          </span>
        </label>

        {branchBound ? null : (
          <div className="min-w-[11rem] sm:max-w-[14rem]">
            <SelectField
              label={t("branch")}
              value={branchId}
              placeholder={t("allBranches")}
              onChange={(value) => {
                setBranchId(value);
                setCenterId("");
              }}
              options={branchOptions}
            />
          </div>
        )}

        <div className="min-w-[11rem] sm:max-w-[14rem]">
          <SelectField
            label={t("center")}
            value={centerId}
            placeholder={t("allCenters")}
            disabled={!branchId}
            onChange={setCenterId}
            options={centerOptions}
          />
        </div>
      </FilterPanel>

      <div className="grid items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]">
        <section className="rounded-[var(--radius-card)] border border-border bg-surface p-3.5 shadow-[var(--shadow-card)] sm:p-4">
          <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
            <div className="flex items-center gap-2">
              <UsersRound className="h-4 w-4 text-brand" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-slate-900">{t("selectGroup")}</h2>
            </div>
            <Badge tone="neutral" caps={false}>
              {groupsLoading ? "…" : String(groups.length)}
            </Badge>
          </div>

          <div className="mt-3 lg:hidden">
            <SelectField
              label={t("selectGroup")}
              hideLabel
              placeholder={t("selectGroup")}
              value={selectedId ? String(selectedId) : ""}
              onChange={(value) => {
                if (value) selectGroup(Number(value));
              }}
              options={groups.map((group) => ({
                value: String(group.groupId),
                label: t("groupOption", { name: group.groupName, code: String(group.groupCode) }),
              }))}
            />
          </div>

          <ul className="mt-3 hidden max-h-[38rem] space-y-2 overflow-y-auto pr-0.5 lg:block scrollbar-thin">
            {groupsLoading && groups.length === 0
              ? Array.from({ length: 5 }).map((_, index) => (
                  <li key={index}>
                    <Skeleton className="h-16 w-full" rounded="xl" />
                  </li>
                ))
              : null}
            {!groupsLoading && groups.length === 0 ? (
              <li className="flex flex-col items-center gap-2 px-3 py-10 text-center" role="status">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-surface-muted text-muted">
                  <UsersRound className="h-5 w-5" aria-hidden="true" />
                </span>
                <span className="text-sm font-semibold text-slate-800">{t("noGroups")}</span>
                <span className="max-w-[15rem] text-xs text-muted">{t("noGroupsHint")}</span>
              </li>
            ) : null}
            {groups.map((group) => {
              const cap = groupCapacity(group.memberNo);
              const low = minMembers > 0 && group.activeMembers < minMembers;
              const current = group.groupId === selectedId;
              return (
                <li key={group.groupId}>
                  <button
                    type="button"
                    onClick={() => selectGroup(group.groupId)}
                    aria-current={current ? "true" : undefined}
                    className={`flex w-full cursor-pointer items-start justify-between gap-2 rounded-xl border px-3 py-2.5 text-start text-sm transition ${
                      current
                        ? "border-brand bg-brand-soft/60 text-brand-ink shadow-xs"
                        : "border-border/70 bg-surface hover:border-border-strong hover:bg-surface-muted/60"
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-slate-900">
                        {group.groupName}
                      </span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[11px] font-semibold text-blue-700">
                          {group.groupCode}
                        </span>
                        {group.groupTypeDesc ? (
                          <span className="text-muted">{group.groupTypeDesc}</span>
                        ) : null}
                        {group.centerName ? (
                          <span className="truncate text-muted">· {group.centerName}</span>
                        ) : null}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                          low
                            ? "bg-amber-50 text-amber-800"
                            : "bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        {group.activeMembers}/{cap}
                      </span>
                      {low ? (
                        <span className="text-[10px] font-medium text-amber-700">
                          {t("belowMinimum")}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="flex min-w-0 flex-col gap-4">
          {selected ? (
            <>
              <section className="rounded-[var(--radius-card)] border border-border bg-surface p-4 shadow-[var(--shadow-card)] sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-slate-900">
                        {selected.groupName}
                      </h2>
                      <span className="rounded-full bg-blue-50 px-2.5 py-0.5 font-mono text-xs font-semibold text-blue-700">
                        {selected.groupCode}
                      </span>
                      {selected.groupTypeDesc ? (
                        <Badge tone={selected.groupTypeCd === 1 ? "violet" : "info"} caps={false}>
                          {selected.groupTypeDesc}
                        </Badge>
                      ) : null}
                      {belowMin ? (
                        <Badge tone="amber" caps={false}>
                          {t("belowMinimum")}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-1 text-sm text-muted">
                      {[selected.branchName, selected.centerName, selected.groupGenderDesc, selected.foName]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      icon={Plus}
                      disabled={fullGroup}
                      tooltip={fullGroup ? t("groupFull") : undefined}
                      onClick={() => setDialog("assign")}
                    >
                      {t("addMembers")}
                    </Button>
                    <Button
                      type="button"
                      variant={history ? "primary" : "secondary"}
                      icon={History}
                      onClick={() => setHistory((value) => !value)}
                    >
                      {history ? t("currentRoster") : t("history")}
                    </Button>
                  </div>
                </div>

                <div className="mt-4">
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs font-medium">
                    <span className="text-slate-700">
                      {t("capacityLabel", { active: activeCount, capacity })}
                    </span>
                    <span className="text-muted">
                      {t("minimumLabel", { count: minMembers })}
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
                    <div
                      className={`h-2 rounded-full transition-all duration-300 ${
                        belowMin ? "bg-amber-500" : "bg-brand"
                      }`}
                      style={{
                        width: `${Math.min(100, capacity > 0 ? (activeCount / capacity) * 100 : 0)}%`,
                      }}
                    />
                  </div>
                </div>

                <dl className="mt-4 grid gap-2.5 border-t border-border pt-4 sm:grid-cols-3">
                  {(
                    [
                      ["president", selected.presidentName],
                      ["secretary", selected.secretaryName],
                      ["treasurer", selected.treasurerName],
                    ] as const
                  ).map(([key, holderName]) => (
                    <div
                      key={key}
                      className="rounded-xl border border-border/70 bg-surface-muted/50 px-3 py-2"
                    >
                      <dt className="text-[11px] font-semibold uppercase tracking-wide text-muted">
                        {t(key)}
                      </dt>
                      <dd className="mt-0.5 truncate text-sm font-medium text-slate-900">
                        {holderName || t("vacant")}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>

              <DataTable
                title={history ? t("history") : t("currentRoster")}
                data={roster}
                loading={rosterLoading}
                error={rosterError}
                onRetry={() => setReloadKey((value) => value + 1)}
                minWidth="700px"
                minHeight="360px"
                emptyTitle={history ? t("noHistory") : t("noMembers")}
                emptyMessage={history ? t("noHistoryHint") : t("noMembersHint")}
                emptyAction={
                  history || fullGroup ? undefined : (
                    <Button type="button" size="sm" icon={Plus} onClick={() => setDialog("assign")}>
                      {t("addMembers")}
                    </Button>
                  )
                }
                getRowKey={(row) => String(row.memGroupId)}
                columns={[
                  {
                    id: "member",
                    header: t("member"),
                    cell: (row) => (
                      <div>
                        <div className="font-medium text-slate-900">{row.memberName}</div>
                        <div className="font-mono text-xs text-muted">
                          {[row.memberRefCode, row.mobileNo].filter(Boolean).join(" · ") || "—"}
                        </div>
                      </div>
                    ),
                  },
                  {
                    id: "role",
                    header: t("role"),
                    cell: (row) => {
                      const role = normalizeRole(row.memberRole);
                      return (
                        <Badge tone={roleBadgeTone(role)} caps={false}>
                          {role === "Member" ? t("roles.Member") : `★ ${t(`roles.${role}`)}`}
                        </Badge>
                      );
                    },
                  },
                  {
                    id: "joined",
                    header: t("joined"),
                    cell: (row) => (
                      <span className="whitespace-nowrap text-xs text-slate-700">
                        {formatDate(row.joinDate)}
                      </span>
                    ),
                  },
                  {
                    id: "officer",
                    header: t("fieldOfficer"),
                    cell: (row) => (
                      <span className="text-xs text-slate-700">{row.foName ?? "—"}</span>
                    ),
                  },
                  ...(history
                    ? [
                        {
                          id: "exit",
                          header: t("exitDate"),
                          cell: (row: GroupMembership) => (
                            <span className="whitespace-nowrap text-xs text-slate-700">
                              {formatDate(row.exitDate)}
                            </span>
                          ),
                        },
                        {
                          id: "reason",
                          header: t("reason"),
                          cell: (row: GroupMembership) => row.exitReason ?? "—",
                        },
                      ]
                    : []),
                ]}
                rowActions={
                  history
                    ? undefined
                    : {
                        header: t("actions"),
                        render: (row) => (
                          <div className="flex justify-end gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              icon={Pencil}
                              tooltip={t("edit")}
                              aria-label={t("edit")}
                              onClick={() => {
                                setActiveRow(row);
                                setDialog("edit");
                              }}
                            />
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              icon={ArrowRightLeft}
                              tooltip={t("move")}
                              aria-label={t("move")}
                              onClick={() => void openChange("move", row)}
                            />
                            <Button
                              type="button"
                              size="sm"
                              variant="danger"
                              icon={UserMinus}
                              tooltip={t("remove")}
                              aria-label={t("remove")}
                              onClick={() => void openChange("exit", row)}
                            />
                          </div>
                        ),
                      }
                }
              />
            </>
          ) : (
            <section className="rounded-[var(--radius-card)] border border-border bg-surface p-6 shadow-[var(--shadow-card)]">
              <EmptyState
                title={groupsLoading ? t("loading") : groups.length === 0 ? t("noGroups") : t("noGroupSelected")}
                message={
                  groupsLoading
                    ? undefined
                    : groups.length === 0
                      ? t("noGroupsHint")
                      : t("noGroupSelectedHint")
                }
                icon={<UsersRound className="h-5 w-5" aria-hidden="true" />}
                action={
                  !groupsLoading && groups.length === 0 && hasFiltersApplied ? (
                    <Button type="button" size="sm" variant="secondary" onClick={resetFilters}>
                      {tCommon("reset")}
                    </Button>
                  ) : undefined
                }
                className="min-h-[22rem]"
              />
            </section>
          )}
        </div>
      </div>

      {dialog != null || dialogsOpened ? (
        <>
          <AssignMembersModal
            open={dialog === "assign"}
            group={selected}
            roster={roster}
            onClose={() => setDialog(null)}
            onSaved={saved}
          />
          <MoveMemberModal
            open={dialog === "move"}
            group={selected}
            row={activeRow}
            minMembers={minMembers}
            onClose={() => setDialog(null)}
            onSaved={saved}
            onWarning={setLoanMessage}
          />
          <EditMembershipModal
            open={dialog === "edit"}
            group={selected}
            row={activeRow}
            roster={roster}
            onClose={() => setDialog(null)}
            onSaved={saved}
          />
          <ExitMemberModal
            open={dialog === "exit"}
            group={selected}
            row={activeRow}
            minMembers={minMembers}
            onClose={() => setDialog(null)}
            onSaved={saved}
            onWarning={setLoanMessage}
          />
        </>
      ) : null}

      <ConfirmDialog
        open={loanMessage !== ""}
        onClose={() => setLoanMessage("")}
        variant="warning"
        title={t("loanTitle")}
        description={loanMessage}
        confirmLabel={t("ok")}
        onConfirm={() => setLoanMessage("")}
      />
    </ModulePageShell>
  );
}
