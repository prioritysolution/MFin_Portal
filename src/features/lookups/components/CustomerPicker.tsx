"use client";

import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";
import { Users } from "lucide-react";
import { useTranslations } from "next-intl";
import {
  AsyncSearchField,
  SearchPickerModal,
  type SearchFilterDef,
} from "@/components/shared/search";
import type { DepositCustomer } from "@/features/deposits/savings/types/deposit-account.types";
import type { OpeningCustomer } from "@/features/legacy-opening/services/opening-deposit.schemas";
import { CUST_TYPE_GROUP } from "@/features/onboarding/share-subscription/share-subscription.constants";
import {
  depositCustomerToSearchItem,
  openingCustomerToSearchItem,
  resolveDepositCustomerExact,
  resolveOpeningCustomerExact,
  searchDepositCustomersPage,
  searchOpeningCustomersPage,
  searchSubscribersPage,
} from "../adapters/customer-lookup.adapter";
import { useBranchOptions } from "../hooks/useLookupOptions";
import type { CustomerKind, SubscriberItem } from "../types/lookup.types";

export type { SubscriberItem };

export type SubscriberPickerModalProps = {
  open: boolean;
  custTypeCd: number;
  selectedId: number | null;
  onClose: () => void;
  onSelect: (subscriber: SubscriberItem) => void;
  includeInactiveMembers?: boolean;
  subtitle?: string;
  branchId?: number;
  showBranchFilter?: boolean;
};

export function SubscriberPickerModal({
  open,
  custTypeCd,
  selectedId,
  onClose,
  onSelect,
  includeInactiveMembers = false,
  subtitle,
  branchId: lockedBranchId,
  showBranchFilter = false,
}: SubscriberPickerModalProps) {
  const t = useTranslations("onboarding.shareSubscription");
  const tReg = useTranslations("onboarding.memberRegistration");
  const isGroup = custTypeCd === CUST_TYPE_GROUP;

  const [branchFilter, setBranchFilter] = useState(
    lockedBranchId != null ? String(lockedBranchId) : "",
  );
  const [seenOpen, setSeenOpen] = useState(open);

  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) {
      setBranchFilter(lockedBranchId != null ? String(lockedBranchId) : "");
    }
  }

  const { branches } = useBranchOptions(open && showBranchFilter && lockedBranchId == null);

  const filters = useMemo<SearchFilterDef[]>(() => {
    if (!showBranchFilter || lockedBranchId != null) return [];
    return [
      {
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
        onChange: setBranchFilter,
      },
    ];
  }, [branchFilter, branches, lockedBranchId, showBranchFilter, tReg]);

  const activeBranchId =
    lockedBranchId ?? (branchFilter ? Number(branchFilter) : undefined);

  const fetchPage = useCallback(
    (params: { keyword: string; page: number; perPage: number }, signal: AbortSignal) =>
      searchSubscribersPage(
        {
          isGroup,
          keyword: params.keyword,
          branchId: activeBranchId,
          includeInactiveMembers,
          page: params.page,
          perPage: params.perPage,
        },
        signal,
      ),
    [activeBranchId, includeInactiveMembers, isGroup],
  );

  return (
    <SearchPickerModal<SubscriberItem>
      open={open}
      onClose={onClose}
      title={isGroup ? t("picker.titleGroup") : t("picker.titleMember")}
      subtitle={subtitle ?? t("picker.subtitle")}
      selectedIds={selectedId != null ? [selectedId] : undefined}
      fetchPage={fetchPage}
      filterKey={`${custTypeCd}:${activeBranchId ?? ""}:${includeInactiveMembers ? "1" : "0"}`}
      filters={filters}
      searchLabel={t("picker.filter")}
      searchPlaceholder={
        isGroup ? t("form.searchPlaceholderGroup") : t("form.searchPlaceholderMember")
      }
      emptyIcon={<Users className="h-5 w-5" aria-hidden="true" />}
      emptyTitle={t("picker.empty")}
      emptyMessage={t("picker.emptyHint")}
      loadErrorMessage={t("picker.loadError")}
      autoLoadOnOpen
      perPage={50}
      closeLabel={t("picker.close")}
      onSelectSingle={(item) => onSelect(item.raw)}
    />
  );
}

type DepositCustomerPickerModalProps = {
  open: boolean;
  kind: CustomerKind;
  branchId?: number | null;
  selectedId?: number | null;
  excludeIds?: number[];
  title: string;
  onClose: () => void;
  onSelect: (customer: DepositCustomer) => void;
};

function DepositCustomerPickerModal({
  open,
  kind,
  branchId,
  selectedId,
  excludeIds,
  title,
  onClose,
  onSelect,
}: DepositCustomerPickerModalProps) {
  const t = useTranslations("deposits.savings");
  const tUi = useTranslations("ui");

  const fetchPage = useCallback(
    (params: { keyword: string; page: number; perPage: number }, signal: AbortSignal) =>
      searchDepositCustomersPage(
        {
          kind,
          keyword: params.keyword,
          branchId,
          page: params.page,
          perPage: params.perPage,
        },
        signal,
      ),
    [branchId, kind],
  );

  return (
    <SearchPickerModal<DepositCustomer>
      open={open}
      onClose={onClose}
      title={title}
      subtitle={t("form.customerPlaceholder")}
      selectedIds={selectedId != null ? [selectedId] : undefined}
      excludeIds={excludeIds}
      fetchPage={fetchPage}
      filterKey={`${kind}:${branchId ?? ""}`}
      searchLabel={title}
      searchPlaceholder={t("form.customerSearchPlaceholder")}
      emptyMessage={tUi("selectEmpty")}
      loadErrorMessage={t("form.customerSearchError")}
      autoLoadOnOpen
      perPage={50}
      onSelectSingle={(item) => {
        onSelect(item.raw);
        onClose();
      }}
    />
  );
}

const LazyDepositCustomerPickerModal = dynamic(
  () => Promise.resolve(DepositCustomerPickerModal),
  { ssr: false },
);

function depositCustomerLabel(customer: DepositCustomer): string {
  return [customer.name, customer.refCode || String(customer.id)]
    .filter(Boolean)
    .join(" · ");
}

export type DepositCustomerFieldProps = {
  kind: CustomerKind;
  label: string;
  customer: DepositCustomer | null;
  onChange: (customer: DepositCustomer | null) => void;
  excludeIds?: number[];
  branchId?: number | null;
  savingsSchemeId?: number;
  termSchemeId?: number;
  error?: string;
  disabled?: boolean;
  required?: boolean;
};

export function DepositCustomerField({
  kind,
  label,
  customer,
  onChange,
  excludeIds = [],
  branchId,
  savingsSchemeId,
  termSchemeId,
  error,
  disabled = false,
  required = false,
}: DepositCustomerFieldProps) {
  const t = useTranslations("deposits.savings");
  const [keyword, setKeyword] = useState(() =>
    customer ? depositCustomerLabel(customer) : "",
  );
  const [prevCustomer, setPrevCustomer] = useState(customer);
  const [clearedByTyping, setClearedByTyping] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerOpened, setPickerOpened] = useState(false);

  const excludeKey = excludeIds.join(",");
  const excludedSet = useMemo(
    () => new Set(excludeKey.split(",").filter(Boolean).map(Number)),
    [excludeKey],
  );

  if (customer !== prevCustomer) {
    setPrevCustomer(customer);
    if (customer) {
      setClearedByTyping(false);
      setKeyword(depositCustomerLabel(customer));
    } else if (clearedByTyping) {
      setClearedByTyping(false);
    } else {
      setKeyword("");
    }
  }

  const searchItems = useCallback(
    async (term: string, page: number, signal: AbortSignal) => {
      return searchDepositCustomersPage(
        {
          kind,
          keyword: term,
          branchId,
          savingsSchemeId,
          termSchemeId,
          page,
          perPage: 50,
        },
        signal,
      );
    },
    [branchId, kind, savingsSchemeId, termSchemeId],
  );

  const exactLookup = useCallback(
    (term: string, signal: AbortSignal) =>
      resolveDepositCustomerExact(
        term,
        kind,
        branchId,
        excludedSet,
        customer?.id,
        signal,
        savingsSchemeId || termSchemeId ? { savingsSchemeId, termSchemeId } : undefined,
      ),
    [branchId, customer?.id, excludedSet, kind, savingsSchemeId, termSchemeId],
  );

  const selectedSearchItem = useMemo(
    () => (customer ? depositCustomerToSearchItem(customer) : null),
    [customer],
  );

  return (
    <>
      <AsyncSearchField<DepositCustomer>
        key={`${kind}:${branchId ?? ""}:${savingsSchemeId ?? ""}:${termSchemeId ?? ""}`}
        label={label}
        required={required}
        disabled={disabled}
        error={error}
        placeholder={t("form.customerIdPlaceholder")}
        keyword={keyword}
        onKeywordChange={(next) => {
          setKeyword(next);
          if (customer) {
            setClearedByTyping(true);
            onChange(null);
          }
        }}
        selectedItem={selectedSearchItem}
        excludeIds={excludeIds}
        searchPage={searchItems}
        searchScopeKey={`${kind}:${branchId ?? ""}:${savingsSchemeId ?? ""}:${termSchemeId ?? ""}`}
        allowEmptySearch
        replacePageResults={!savingsSchemeId && !termSchemeId}
        exactLookup={exactLookup}
        autoExactLookup
        onSelect={(item) => {
          setClearedByTyping(false);
          setKeyword(depositCustomerLabel(item.raw));
          onChange(item.raw);
        }}
        onClear={() => {
          setClearedByTyping(false);
          setKeyword("");
          if (customer) onChange(null);
        }}
        onOpenPicker={() => {
          setPickerOpened(true);
          setPickerOpen(true);
        }}
        pickerButtonLabel={t("form.customerPlaceholder")}
        errorMessage={t("form.customerSearchError")}
        exactStatusMessages={{
          loading: t("form.customerIdLoading"),
          notFound: t("form.customerIdNotFound"),
          ambiguous: t("form.customerIdAmbiguous"),
          excluded: t("form.customerIdExcluded"),
          error: t("form.customerIdError"),
        }}
      />
      {pickerOpen || pickerOpened ? (
        <LazyDepositCustomerPickerModal
          open={pickerOpen}
          kind={kind}
          branchId={branchId}
          selectedId={customer?.id ?? null}
          excludeIds={excludeIds}
          title={label}
          onClose={() => setPickerOpen(false)}
          onSelect={(picked) => {
            setClearedByTyping(false);
            setKeyword(depositCustomerLabel(picked));
            onChange(picked);
            setPickerOpen(false);
          }}
        />
      ) : null}
    </>
  );
}

type OpeningCustomerPickerModalProps = {
  open: boolean;
  type: 1 | 2;
  branchId?: number;
  onClose: () => void;
  onSelect: (customer: OpeningCustomer) => void;
};

function OpeningCustomerPickerModal({
  open,
  type,
  branchId,
  onClose,
  onSelect,
}: OpeningCustomerPickerModalProps) {
  const t = useTranslations("legacyOpening.customerPicker");
  const tAct = useTranslations("legacyOpening.actions");

  const fetchPage = useCallback(
    (params: { keyword: string; page: number; perPage: number }, signal: AbortSignal) =>
      searchOpeningCustomersPage(
        {
          type,
          keyword: params.keyword,
          page: params.page,
          branchId,
        },
        signal,
      ),
    [branchId, type],
  );

  return (
    <SearchPickerModal<OpeningCustomer>
      open={open}
      onClose={onClose}
      title={type === 1 ? t("selectGroupTitle") : t("selectCustomerTitle")}
      fetchPage={fetchPage}
      filterKey={`${type}:${branchId ?? ""}`}
      searchLabel={t("searchByNameOrCode")}
      searchPlaceholder={t("searchByNameOrCode")}
      emptyMessage={t("noMatch")}
      loadErrorMessage={t("loadError")}
      autoLoadOnOpen
      closeLabel={tAct("close")}
      onSelectSingle={(item) => {
        onSelect(item.raw);
        onClose();
      }}
    />
  );
}

const LazyOpeningCustomerPickerModal = dynamic(
  () => Promise.resolve(OpeningCustomerPickerModal),
  { ssr: false },
);

export type OpeningCustomerSearchFieldProps = {
  label: string;
  type: 1 | 2;
  value: string;
  onSelect: (customer: OpeningCustomer) => void;
  onInputChange: (value: string) => void;
  required?: boolean;
  branchId?: number;
  disabled?: boolean;
};

export function OpeningCustomerSearchField({
  label,
  type,
  value,
  onSelect,
  onInputChange,
  required = true,
  branchId,
  disabled = false,
}: OpeningCustomerSearchFieldProps) {
  const t = useTranslations("legacyOpening.customerPicker");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerOpened, setPickerOpened] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const [prevValue, setPrevValue] = useState(value);

  if (value !== prevValue) {
    setPrevValue(value);
    if (typed !== null && value !== typed) {
      setTyped(null);
    }
  }

  const searchItems = useCallback(
    async (term: string, page: number, signal: AbortSignal) => {
      return searchOpeningCustomersPage(
        {
          type,
          keyword: term,
          page,
          branchId,
        },
        signal,
      );
    },
    [branchId, type],
  );

  const exactLookup = useCallback(
    (term: string, signal: AbortSignal) =>
      resolveOpeningCustomerExact(term, type, branchId, signal),
    [branchId, type],
  );

  return (
    <>
      <AsyncSearchField<OpeningCustomer>
        label={label}
        required={required}
        disabled={disabled}
        keyword={value}
        onKeywordChange={(next) => {
          setTyped(next);
          onInputChange(next);
        }}
        selectedItem={
          typed === null && value
            ? openingCustomerToSearchItem({
                cust_type_cd: type,
                customer_id: 0,
                customer_name: value,
              })
            : null
        }
        searchPage={searchItems}
        searchScopeKey={`${type}:${branchId ?? ""}`}
        allowEmptySearch
        replacePageResults
        exactLookup={exactLookup}
        autoExactLookup={typed !== null}
        onSelect={(item) => {
          setTyped(null);
          onSelect(item.raw);
        }}
        onClear={() => {
          setTyped(null);
          onInputChange("");
        }}
        onOpenPicker={() => {
          setTyped(null);
          setPickerOpened(true);
          setPickerOpen(true);
        }}
        pickerButtonLabel={t("searchAria", { label })}
        emptyMessage={t("noMatch")}
        errorMessage={t("loadError")}
        exactStatusMessages={{
          loading: t("lookingUp"),
          notFound: t("notFound"),
          ambiguous: t("ambiguous"),
          incomplete: t("ambiguous"),
          error: t("lookupError"),
        }}
      />
      {pickerOpen || pickerOpened ? (
        <LazyOpeningCustomerPickerModal
          open={pickerOpen}
          type={type}
          branchId={branchId}
          onClose={() => setPickerOpen(false)}
          onSelect={(customer) => {
            setTyped(null);
            onSelect(customer);
            setPickerOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
