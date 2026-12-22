"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Users } from "lucide-react";
import {
  AsyncSearchField,
  SearchPickerModal,
  type SearchFilterDef,
} from "@/components/shared/search";
import {
  exactLookupMember,
  memberCodeLabel,
  memberToSearchItem,
  searchMembersPage,
} from "../adapters/member-lookup.adapter";
import { useBranchOptions, useCenterOptions } from "../hooks/useLookupOptions";
import type { Member, MemberSearchFilters, MemberStatus } from "../types/lookup.types";

export type MemberPickerModalProps = {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  selectionMode?: "single" | "multiple";
  selectedId?: number | null;
  selectedIds?: number[];
  excludeIds?: number[];
  maxSelect?: number;
  branchId?: number;
  centerId?: number;
  groupId?: number;
  statusCd?: MemberStatus;
  includeInactiveMembers?: boolean;
  showBranchFilter?: boolean;
  showCenterFilter?: boolean;
  showStatusFilter?: boolean;
  autoLoadOnOpen?: boolean;
  onSelect?: (member: Member) => void;
  onSelectMultiple?: (members: Member[]) => void;
};

export function MemberPickerModal({
  open,
  onClose,
  title,
  subtitle,
  selectionMode = "single",
  selectedId = null,
  selectedIds,
  excludeIds,
  maxSelect,
  branchId: lockedBranchId,
  centerId: lockedCenterId,
  groupId,
  statusCd: lockedStatusCd,
  includeInactiveMembers = false,
  showBranchFilter = false,
  showCenterFilter = false,
  showStatusFilter = false,
  autoLoadOnOpen = true,
  onSelect,
  onSelectMultiple,
}: MemberPickerModalProps) {
  const t = useTranslations("onboarding.customerKyc");
  const tReg = useTranslations("onboarding.memberRegistration");
  const tPicker = useTranslations("onboarding.shareSubscription");

  const [branchFilter, setBranchFilter] = useState(
    lockedBranchId != null ? String(lockedBranchId) : "",
  );
  const [centerFilter, setCenterFilter] = useState(
    lockedCenterId != null ? String(lockedCenterId) : "",
  );
  const [statusFilter, setStatusFilter] = useState(
    lockedStatusCd != null
      ? String(lockedStatusCd)
      : includeInactiveMembers
        ? ""
        : "1",
  );
  const [seenOpen, setSeenOpen] = useState(open);

  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) {
      setBranchFilter(lockedBranchId != null ? String(lockedBranchId) : "");
      setCenterFilter(lockedCenterId != null ? String(lockedCenterId) : "");
      setStatusFilter(
        lockedStatusCd != null
          ? String(lockedStatusCd)
          : includeInactiveMembers
            ? ""
            : "1",
      );
    }
  }

  const { branches } = useBranchOptions(open && showBranchFilter && lockedBranchId == null);
  const { centers } = useCenterOptions(
    branchFilter || lockedBranchId,
    open && showCenterFilter && lockedCenterId == null,
  );

  const filters = useMemo<SearchFilterDef[]>(() => {
    const defs: SearchFilterDef[] = [];
    if (showBranchFilter && lockedBranchId == null) {
      defs.push({
        key: "branchId",
        label: tReg("branch"),
        value: branchFilter,
        placeholder: tReg("allBranches"),
        options: [
          { value: "", label: tReg("allBranches") },
          ...branches.map((b) => ({
            value: String(b.branchId),
            label: b.branchCode ? `${b.branchCode} · ${b.branchName}` : b.branchName,
          })),
        ],
        onChange: (value) => {
          setBranchFilter(value);
          setCenterFilter("");
        },
      });
    }
    if (showCenterFilter && lockedCenterId == null) {
      defs.push({
        key: "centerId",
        label: tReg("center"),
        value: centerFilter,
        placeholder: tReg("allCenters"),
        disabled: !branchFilter && lockedBranchId == null,
        options: [
          { value: "", label: tReg("allCenters") },
          ...centers.map((c) => ({
            value: String(c.centerId),
            label: c.centerName,
          })),
        ],
        onChange: setCenterFilter,
      });
    }
    if (showStatusFilter && lockedStatusCd == null) {
      defs.push({
        key: "statusCd",
        label: tReg("status"),
        value: statusFilter,
        searchable: false,
        placeholder: tReg("allStatuses"),
        options: [
          { value: "", label: tReg("allStatuses") },
          { value: "1", label: tReg("active") },
          { value: "2", label: tReg("inactive") },
          { value: "3", label: tReg("suspended") },
          { value: "4", label: tReg("closed") },
          { value: "5", label: tReg("deceased") },
        ],
        onChange: setStatusFilter,
      });
    }
    return defs;
  }, [
    branchFilter,
    branches,
    centerFilter,
    centers,
    lockedBranchId,
    lockedCenterId,
    lockedStatusCd,
    showBranchFilter,
    showCenterFilter,
    showStatusFilter,
    statusFilter,
    tReg,
  ]);

  const effectiveFilters = useMemo<MemberSearchFilters>(
    () => ({
      branchId: lockedBranchId ?? (branchFilter ? Number(branchFilter) : undefined),
      centerId: lockedCenterId ?? (centerFilter ? Number(centerFilter) : undefined),
      groupId,
      statusCd:
        lockedStatusCd ??
        (statusFilter ? (Number(statusFilter) as MemberStatus) : undefined),
    }),
    [branchFilter, centerFilter, groupId, lockedBranchId, lockedCenterId, lockedStatusCd, statusFilter],
  );

  const filterKey = useMemo(
    () =>
      `${effectiveFilters.branchId ?? ""}:${effectiveFilters.centerId ?? ""}:${effectiveFilters.groupId ?? ""}:${effectiveFilters.statusCd ?? ""}`,
    [effectiveFilters],
  );

  const fetchPage = useCallback(
    (params: { keyword: string; page: number; perPage: number }, signal: AbortSignal) =>
      searchMembersPage(
        {
          keyword: params.keyword,
          page: params.page,
          perPage: params.perPage,
          filters: effectiveFilters,
        },
        signal,
      ),
    [effectiveFilters],
  );

  return (
    <SearchPickerModal<Member>
      open={open}
      onClose={onClose}
      title={title ?? t("pickMember")}
      subtitle={subtitle ?? t("pickMemberHint")}
      selectionMode={selectionMode}
      selectedIds={
        selectedIds ?? (selectedId != null ? [selectedId] : undefined)
      }
      excludeIds={excludeIds}
      maxSelect={maxSelect}
      fetchPage={fetchPage}
      filterKey={filterKey}
      filters={filters}
      searchLabel={t("search")}
      searchPlaceholder={t("searchPlaceholder")}
      emptyIcon={<Users className="h-5 w-5" aria-hidden="true" />}
      emptyTitle={t("noMembers")}
      emptyMessage={tPicker("picker.emptyHint")}
      loadErrorMessage={tPicker("picker.loadError")}
      autoLoadOnOpen={autoLoadOnOpen}
      perPage={50}
      onSelectSingle={(item) => {
        onSelect?.(item.raw);
      }}
      onSelectMultiple={(items) => {
        onSelectMultiple?.(items.map((item) => item.raw));
      }}
    />
  );
}

const LazyMemberPickerModal = dynamic(
  () => Promise.resolve(MemberPickerModal),
  { ssr: false },
);

export type MemberSearchProps = {
  label: string;
  hideLabel?: boolean;
  placeholder?: string;
  value?: Member | null;
  onSelect: (member: Member) => void;
  onClear?: () => void;
  clearOnSelect?: boolean;
  filters?: MemberSearchFilters;
  excludeIds?: number[];
  disabled?: boolean;
  required?: boolean;
  error?: string;
  hint?: string;
  size?: "md" | "lg";
  minChars?: number;
  showMinCharsHint?: boolean;
  enableModalPicker?: boolean;
  includeInactiveMembers?: boolean;
  showBranchFilterInModal?: boolean;
  showStatusFilterInModal?: boolean;
  modalTitle?: string;
  modalSubtitle?: string;
  pickerButtonLabel?: string;
  emptyMessage?: string;
  minCharsMessage?: string;
  errorMessage?: string;
  resultLimit?: number;
};

export function MemberSearch({
  label,
  hideLabel = false,
  placeholder,
  value = null,
  onSelect,
  onClear,
  clearOnSelect = false,
  filters,
  excludeIds,
  disabled = false,
  required = false,
  error,
  hint,
  size = "md",
  minChars = 2,
  showMinCharsHint = false,
  enableModalPicker = true,
  includeInactiveMembers = false,
  showBranchFilterInModal = true,
  showStatusFilterInModal = false,
  modalTitle,
  modalSubtitle,
  pickerButtonLabel,
  emptyMessage,
  minCharsMessage,
  errorMessage,
  resultLimit = 50,
}: MemberSearchProps) {
  const [keyword, setKeyword] = useState(() =>
    value && !clearOnSelect ? `${value.memberName} (${memberCodeLabel(value)})` : "",
  );
  const [prevValue, setPrevValue] = useState(value);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerOpened, setPickerOpened] = useState(false);

  if (value !== prevValue) {
    setPrevValue(value);
    if (!clearOnSelect && value) {
      setKeyword(`${value.memberName} (${memberCodeLabel(value)})`);
    }
  }

  const excludedSet = useMemo(() => new Set(excludeIds ?? []), [excludeIds]);

  const searchItems = useCallback(
    async (term: string, page: number, signal: AbortSignal) => {
      return searchMembersPage(
        {
          keyword: term,
          page,
          perPage: resultLimit,
          filters: {
            ...filters,
            statusCd:
              filters?.statusCd ?? (includeInactiveMembers ? undefined : 1),
          },
        },
        signal,
      );
    },
    [filters, includeInactiveMembers, resultLimit],
  );

  const exactLookup = useCallback(
    (term: string, signal: AbortSignal) =>
      exactLookupMember(
        term,
        {
          ...filters,
          statusCd:
            filters?.statusCd ?? (includeInactiveMembers ? undefined : 1),
        },
        signal,
        excludedSet,
      ),
    [excludedSet, filters, includeInactiveMembers],
  );

  const selectedSearchItem = useMemo(
    () => (value ? memberToSearchItem(value) : null),
    [value],
  );

  return (
    <>
      <AsyncSearchField<Member>
        label={label}
        hideLabel={hideLabel}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        error={error}
        hint={hint}
        size={size}
        minChars={minChars}
        showMinCharsHint={showMinCharsHint}
        keyword={clearOnSelect ? undefined : keyword}
        onKeywordChange={
          clearOnSelect
            ? undefined
            : (next) => {
                setKeyword(next);
                if (value) onClear?.();
              }
        }
        selectedItem={selectedSearchItem}
        clearOnSelect={clearOnSelect}
        excludeIds={excludeIds}
        searchPage={searchItems}
        searchScopeKey={JSON.stringify([filters?.branchId, filters?.centerId, filters?.groupId, filters?.statusCd, includeInactiveMembers])}
        allowEmptySearch
        replacePageResults
        exactLookup={exactLookup}
        onSelect={(item) => {
          onSelect(item.raw);
          if (!clearOnSelect) {
            setKeyword(`${item.raw.memberName} (${memberCodeLabel(item.raw)})`);
          }
        }}
        onClear={() => {
          if (!clearOnSelect) setKeyword("");
          onClear?.();
        }}
        onOpenPicker={
          enableModalPicker
            ? () => {
                setPickerOpened(true);
                setPickerOpen(true);
              }
            : undefined
        }
        pickerButtonLabel={pickerButtonLabel}
        emptyMessage={emptyMessage}
        minCharsMessage={minCharsMessage}
        errorMessage={errorMessage}
      />
      {enableModalPicker && (pickerOpen || pickerOpened) ? (
        <LazyMemberPickerModal
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          title={modalTitle}
          subtitle={modalSubtitle}
          selectedId={value?.memberId ?? null}
          excludeIds={excludeIds}
          branchId={filters?.branchId}
          centerId={filters?.centerId}
          groupId={filters?.groupId}
          statusCd={filters?.statusCd}
          includeInactiveMembers={includeInactiveMembers}
          showBranchFilter={showBranchFilterInModal}
          showStatusFilter={showStatusFilterInModal}
          autoLoadOnOpen
          onSelect={(member) => {
            onSelect(member);
            if (!clearOnSelect) {
              setKeyword(`${member.memberName} (${memberCodeLabel(member)})`);
            }
            setPickerOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
