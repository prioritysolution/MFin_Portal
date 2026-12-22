"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";
import { UsersRound } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  AsyncSearchField,
  SearchPickerModal,
  type SearchFilterDef,
} from "@/components/shared/search";
import {
  exactLookupGroup,
  groupToSearchItem,
  searchGroupsPage,
} from "../adapters/group-lookup.adapter";
import { useBranchOptions, useCenterOptions } from "../hooks/useLookupOptions";
import type { Group, GroupSearchFilters, GroupStatus } from "../types/lookup.types";

export type GroupPickerModalProps = {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  selectedId?: number | null;
  excludeIds?: number[];
  branchId?: number;
  centerId?: number;
  groupTypeCd?: number;
  statusCd?: GroupStatus;
  includeInactiveGroups?: boolean;
  showBranchFilter?: boolean;
  showCenterFilter?: boolean;
  autoLoadOnOpen?: boolean;
  onSelect: (group: Group) => void;
};

export function GroupPickerModal({
  open,
  onClose,
  title,
  subtitle,
  selectedId = null,
  excludeIds,
  branchId: lockedBranchId,
  centerId: lockedCenterId,
  groupTypeCd,
  statusCd,
  includeInactiveGroups = false,
  showBranchFilter = false,
  showCenterFilter = false,
  autoLoadOnOpen = true,
  onSelect,
}: GroupPickerModalProps) {
  const t = useTranslations("onboarding.groupMemberMapping");
  const tGrp = useTranslations("onboarding.groupManagement");
  const tPicker = useTranslations("onboarding.shareSubscription");

  const [branchFilter, setBranchFilter] = useState(
    lockedBranchId != null ? String(lockedBranchId) : "",
  );
  const [centerFilter, setCenterFilter] = useState(
    lockedCenterId != null ? String(lockedCenterId) : "",
  );
  const [seenOpen, setSeenOpen] = useState(open);

  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) {
      setBranchFilter(lockedBranchId != null ? String(lockedBranchId) : "");
      setCenterFilter(lockedCenterId != null ? String(lockedCenterId) : "");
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
        label: tGrp("branch"),
        value: branchFilter,
        placeholder: t("allBranches"),
        options: [
          { value: "", label: t("allBranches") },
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
        label: tGrp("center"),
        value: centerFilter,
        placeholder: t("allCenters"),
        disabled: !branchFilter && lockedBranchId == null,
        options: [
          { value: "", label: t("allCenters") },
          ...centers.map((c) => ({
            value: String(c.centerId),
            label: c.centerName,
          })),
        ],
        onChange: setCenterFilter,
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
    showBranchFilter,
    showCenterFilter,
    t,
    tGrp,
  ]);

  const effectiveFilters = useMemo<GroupSearchFilters>(
    () => ({
      branchId: lockedBranchId ?? (branchFilter ? Number(branchFilter) : undefined),
      centerId: lockedCenterId ?? (centerFilter ? Number(centerFilter) : undefined),
      groupTypeCd,
      statusCd: statusCd ?? (includeInactiveGroups ? undefined : 1),
    }),
    [branchFilter, centerFilter, groupTypeCd, lockedBranchId, lockedCenterId, statusCd, includeInactiveGroups],
  );

  const filterKey = `${effectiveFilters.branchId ?? ""}:${effectiveFilters.centerId ?? ""}:${effectiveFilters.groupTypeCd ?? ""}:${effectiveFilters.statusCd ?? ""}`;

  const fetchPage = useCallback(
    (params: { keyword: string; page: number; perPage: number }, signal: AbortSignal) =>
      searchGroupsPage(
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
    <SearchPickerModal<Group>
      open={open}
      onClose={onClose}
      title={title ?? tPicker("picker.titleGroup")}
      subtitle={subtitle}
      selectedIds={selectedId != null ? [selectedId] : undefined}
      excludeIds={excludeIds}
      fetchPage={fetchPage}
      filterKey={filterKey}
      filters={filters}
      searchLabel={t("searchGroups")}
      searchPlaceholder={t("searchGroups")}
      emptyIcon={<UsersRound className="h-5 w-5" aria-hidden="true" />}
      emptyTitle={tPicker("picker.empty")}
      emptyMessage={tPicker("picker.emptyHint")}
      loadErrorMessage={tPicker("picker.loadError")}
      autoLoadOnOpen={autoLoadOnOpen}
      perPage={50}
      onSelectSingle={(item) => onSelect(item.raw)}
    />
  );
}

const LazyGroupPickerModal = dynamic(
  () => Promise.resolve(GroupPickerModal),
  { ssr: false },
);

export type GroupSearchProps = {
  label: string;
  hideLabel?: boolean;
  placeholder?: string;
  value?: Group | null;
  onSelect: (group: Group) => void;
  onClear?: () => void;
  clearOnSelect?: boolean;
  filters?: GroupSearchFilters;
  excludeIds?: number[];
  disabled?: boolean;
  required?: boolean;
  error?: string;
  hint?: string;
  enableModalPicker?: boolean;
  includeInactiveGroups?: boolean;
};

export function GroupSearch({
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
  enableModalPicker = true,
  includeInactiveGroups = false,
}: GroupSearchProps) {
  const [keyword, setKeyword] = useState(() =>
    value && !clearOnSelect ? `${value.groupName} (${value.refCode || value.groupCode})` : "",
  );
  const [prevValue, setPrevValue] = useState(value);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerOpened, setPickerOpened] = useState(false);

  if (value !== prevValue) {
    setPrevValue(value);
    if (!clearOnSelect && value) {
      setKeyword(`${value.groupName} (${value.refCode || value.groupCode})`);
    }
  }

  const searchItems = useCallback(
    async (term: string, page: number, signal: AbortSignal) => {
      return searchGroupsPage(
        {
          keyword: term,
          page,
          perPage: 50,
          filters: { statusCd: includeInactiveGroups ? undefined : 1, ...filters },
        },
        signal,
      );
    },
    [filters, includeInactiveGroups],
  );

  const exactLookup = useCallback(
    (term: string, signal: AbortSignal) =>
      exactLookupGroup(term, { statusCd: includeInactiveGroups ? undefined : 1, ...filters }, signal),
    [filters, includeInactiveGroups],
  );

  const selectedItem = useMemo(
    () => (value ? groupToSearchItem(value) : null),
    [value],
  );

  return (
    <>
      <AsyncSearchField<Group>
        label={label}
        hideLabel={hideLabel}
        placeholder={placeholder}
        required={required}
        disabled={disabled}
        error={error}
        hint={hint}
        keyword={clearOnSelect ? undefined : keyword}
        onKeywordChange={
          clearOnSelect
            ? undefined
            : (next) => {
                setKeyword(next);
                if (value) onClear?.();
              }
        }
        selectedItem={selectedItem}
        clearOnSelect={clearOnSelect}
        excludeIds={excludeIds}
        searchPage={searchItems}
        searchScopeKey={JSON.stringify([filters?.branchId, filters?.centerId, filters?.groupTypeCd, filters?.statusCd, includeInactiveGroups])}
        allowEmptySearch
        replacePageResults
        exactLookup={exactLookup}
        onSelect={(item) => {
          onSelect(item.raw);
          if (!clearOnSelect) {
            setKeyword(`${item.raw.groupName} (${item.raw.refCode || item.raw.groupCode})`);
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
      />
      {enableModalPicker && (pickerOpen || pickerOpened) ? (
        <LazyGroupPickerModal
          open={pickerOpen}
          onClose={() => setPickerOpen(false)}
          selectedId={value?.groupId ?? null}
          excludeIds={excludeIds}
          branchId={filters?.branchId}
          centerId={filters?.centerId}
          groupTypeCd={filters?.groupTypeCd}
          statusCd={filters?.statusCd}
          includeInactiveGroups={includeInactiveGroups}
          showBranchFilter
          autoLoadOnOpen
          onSelect={(group) => {
            onSelect(group);
            if (!clearOnSelect) {
              setKeyword(`${group.groupName} (${group.refCode || group.groupCode})`);
            }
            setPickerOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
