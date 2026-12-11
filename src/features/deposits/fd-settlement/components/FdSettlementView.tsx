"use client";

import dynamic from "next/dynamic";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { BadgeCheck, Eye, History, MousePointerClick, RefreshCw, Search } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionTabs } from "@/components/shared/SectionTabs";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { CheckboxField, SelectField, TextField } from "@/components/ui/Form";
import { parseYmd } from "@/features/deposits/savings/deposit-account.rules";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import { fetchDepositProductSchemes } from "@/features/deposits/savings/services/deposit-account-client";
import type { DepositProductSchemeGroup } from "@/features/deposits/savings/types/deposit-account.types";
import {
  fetchSettlementAccounts,
  isFdSettlementClientError,
} from "../services/fd-settlement-client";
import type {
  AccountStatus,
  AccountStatusFilter,
  ListResult,
  SettlementAccount,
} from "../types/fd-settlement.types";

const InlineAccountView = dynamic(() => import("./FdSettlementAccountView").then((mod) => mod.FdSettlementAccountView));

type TabId = "search" | "renewal" | "settled";

type Filters = {
  productType: string;
  customerType: string;
  schemeId: string;
  query: string;
  branchId: string;
  status: AccountStatusFilter;
};

type FdSettlementViewProps = {
  canPickBranch: boolean;
  writesEnabled: boolean;
};

const defaultFilters: Filters = {
  productType: "",
  customerType: "",
  schemeId: "",
  query: "",
  branchId: "all",
  status: "activeMatured",
};

function accountTone(status: AccountStatus): BadgeTone {
  if (status === "active" || status === "settled") return "success";
  if (status === "matured") return "info";
  return "neutral";
}

export function FdSettlementView({ canPickBranch, writesEnabled }: FdSettlementViewProps) {
  const t = useTranslations("deposits.fdSettlement");
  const format = useFormatter();
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get("tab");
  const [tab, setTab] = useState<TabId>(
    requestedTab === "settled" || requestedTab === "renewal" ? requestedTab : "search",
  );
  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);
  const [filters, setFilters] = useState<Filters>(defaultFilters);
  const [applied, setApplied] = useState<Filters>(defaultFilters);
  const [includeUpcoming, setIncludeUpcoming] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [reloadKey, setReloadKey] = useState(0);
  const [accounts, setAccounts] = useState<ListResult<SettlementAccount>>({ items: [], meta: null });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [branches, setBranches] = useState<{ value: string; label: string }[]>([]);
  const [products, setProducts] = useState<DepositProductSchemeGroup[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetchDepositProductSchemes(2, controller.signal).then(setProducts).catch(() => { if (!controller.signal.aborted) setProducts([]); });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!canPickBranch) return;
    let cancelled = false;
    fetchBranchList({ page: 1, perPage: 200, isActive: 1 })
      .then((result) => {
        if (!cancelled) {
          setBranches(result.items.map((branch) => ({ value: String(branch.branchId), label: branch.branchName })));
        }
      })
      .catch(() => {
        if (!cancelled) setBranches([]);
      });
    return () => {
      cancelled = true;
    };
  }, [canPickBranch]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(null);
    const branchId = applied.branchId === "all" ? undefined : Number(applied.branchId);
    const run = fetchSettlementAccounts({
      section: tab === "search" ? "settlement" : tab === "settled" ? "closed" : "renewal",
      page,
      perPage: pageSize,
      productTypeCd: applied.productType ? Number(applied.productType) : undefined,
      schemeId: applied.schemeId ? Number(applied.schemeId) : undefined,
      customerTypeCd: applied.customerType ? Number(applied.customerType) : undefined,
      keyword: applied.query.trim() || undefined,
      branchId,
      status: tab === "settled" ? undefined : tab === "renewal" ? (includeUpcoming ? "activeMatured" : "matured") : applied.status,
    }, controller.signal).then((result) => {
      if (!controller.signal.aborted) setAccounts(result);
    });
    run
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setAccounts({ items: [], meta: null });
        setLoadError(isFdSettlementClientError(error) ? error.message : t("notices.loadFailed"));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
    };
  }, [tab, applied, page, pageSize, reloadKey, includeUpcoming, t]);

  const dateLabel = (value: string) => {
    const parsed = parseYmd(value);
    return parsed
      ? format.dateTime(parsed, { month: "short", day: "numeric", year: "numeric" })
      : t("dash");
  };

  function openAccount(accountId: number) {
    setSelectedAccountId(accountId);
  }

  const searchColumns: DataTableColumn<SettlementAccount>[] = [
    {
      id: "account",
      header: t("columns.account"),
      cell: (row) => (
        <span className="block min-w-0">
          <span className="block font-medium text-foreground">{row.accountNumber || t("dash")}</span>
          <span className="block text-xs text-muted">{row.customerName}</span>
        </span>
      ),
    },
    {
      id: "scheme",
      header: t("columns.scheme"),
      cell: (row) => (
        <div className="min-w-0">
          <span className="block font-medium text-foreground">{row.schemeName || t(`schemes.${row.scheme}`)}</span>
          {row.productName && <span className="text-xs text-muted">{row.productName}</span>}
        </div>
      ),
    },
    { id: "branch", header: t("columns.branch"), cell: (row) => row.branchName || t("dash") },
    { id: "principal", header: t("workspace.principal"), cell: (row) => <span className="tabular-nums">{format.number(row.principal, { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span> },
    { id: "maturity", header: t("columns.maturity"), cell: (row) => dateLabel(row.maturityDate) },
    {
      id: "status",
      header: t("columns.status"),
      cell: (row) => (
        <Badge tone={accountTone(row.status)} caps={false}>
          {t(`statuses.${row.status}`)}
        </Badge>
      ),
    },
    {
      id: "action",
      header: t("columns.action"),
      cell: (row) => (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          icon={tab === "settled" || row.status === "closed" || row.status === "settled" ? Eye : MousePointerClick}
          onClick={() => openAccount(row.id)}
        >
          {tab === "settled" || row.status === "closed" || row.status === "settled" ? t("actions.view") : t("actions.select")}
        </Button>
      ),
    },
  ];

  const tabs = useMemo(
    () => [
      { id: "search" as const, title: t("settlementTab"), description: t("tabHints.search"), icon: Search },
      { id: "renewal" as const, title: t("renewalTab"), description: t("renewalActionHint"), icon: RefreshCw },
      { id: "settled" as const, title: t("closedTab"), description: t("tabHints.settled"), icon: BadgeCheck },
    ],
    [t],
  );

  const branchOptions = [{ value: "all", label: t("filters.allBranches") }, ...branches];
  const statusOptions = [
    { value: "activeMatured", label: t("filters.activeMatured") },
    { value: "active", label: t("statuses.active") },
    { value: "matured", label: t("statuses.matured") },
  ];

  function changeTab(next: TabId) {
    if (next === tab) return;
    setTab(next);
    setPage(1);
    setAccounts({ items: [], meta: null });
    setLoading(true);
  }

  const pagination = (total: number) => ({
    page,
    pageSize,
    total,
    pageSizeOptions: [20, 50, 100],
    onPageChange: setPage,
    onPageSizeChange: (size: number) => {
      setPageSize(size);
      setPage(1);
    },
  });
  const tableState = {
    loading,
    error: loadError != null,
    errorMessage: loadError ?? undefined,
    onRetry: () => setReloadKey((key) => key + 1),
  };

  if (selectedAccountId != null) return <InlineAccountView accountId={selectedAccountId} renewal={tab === "renewal"} writesEnabled={writesEnabled} onBack={() => { setSelectedAccountId(null); setReloadKey((key) => key + 1); }} />;
  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Button type="button" variant="secondary" icon={History} onClick={() => changeTab("settled")}>
            {t("history")}
          </Button>
        }
      />

      {!writesEnabled && <Alert tone="warning">{t("writesUnavailable")}</Alert>}


      <SectionTabs tabs={tabs} activeId={tab} onChange={changeTab} label={t("tabsLabel")} layout="inline" />

      <FilterPanel
        onReset={() => {
          setIncludeUpcoming(false);
          setFilters(defaultFilters);
          setApplied(defaultFilters);
          setPage(1);
        }}
      >
        <SelectField
          label={t("filters.depositType")}
          value={filters.productType}
          options={[{ value: "", label: t("filters.allTypes") }, ...products.map((product) => ({ value: String(product.prodTypeCd), label: product.prodTypeDesc }))]}
          onChange={(value) => setFilters((current) => ({ ...current, productType: value, schemeId: "" }))}
        />
        <SelectField
          label={t("schemeFilter")}
          value={filters.schemeId}
          options={[{ value: "", label: t("filters.allTypes") }, ...(products.find((product) => String(product.prodTypeCd) === filters.productType)?.schemes ?? []).map((scheme) => ({ value: String(scheme.schemeId), label: scheme.schemeName }))]}
          disabled={!filters.productType}
          onChange={(value) => setFilters((current) => ({ ...current, schemeId: value }))}
        />
        <SelectField label={t("customerType")} value={filters.customerType} options={[{ value: "", label: t("filters.allTypes") }, { value: "1", label: t("customerGroup") }, { value: "2", label: t("customerIndividual") }]} onChange={(value) => setFilters((current) => ({ ...current, customerType: value }))} />
        <TextField
          label={t("filters.account")}
          value={filters.query}
          placeholder={t("filters.accountPlaceholder")}
          maxLength={50}
          onChange={(value) => setFilters((current) => ({ ...current, query: value }))}
        />
        {canPickBranch ? (
          <SelectField
            label={t("filters.branch")}
            value={filters.branchId}
            options={branchOptions}
            onChange={(value) => setFilters((current) => ({ ...current, branchId: value }))}
          />
        ) : null}
        {tab === "renewal" && <CheckboxField label={t("includeUpcoming")} checked={includeUpcoming} onChange={(checked) => { setIncludeUpcoming(checked); setPage(1); }} />}
        {tab === "search" && <SelectField
          label={t("filters.status")}
          value={filters.status}
          options={statusOptions}
          onChange={(value) => setFilters((current) => ({ ...current, status: value as AccountStatusFilter }))}
        />}
        <Button
          type="button"
          icon={Search}
          loading={loading}
          onClick={() => {
            setApplied(filters);
            setPage(1);
          }}
        >
          {t("filters.search")}
        </Button>
      </FilterPanel>
      <DataTable
        data={accounts.items}
        columns={searchColumns}
        getRowKey={(row) => String(row.id)}
        emptyTitle={tab === "settled" ? t("empty.settledTitle") : tab === "renewal" ? t("renewalEmpty") : t("empty.searchTitle")}
        emptyMessage={t("empty.searchMessage")}
        minWidth="880px"
        {...tableState}
        pagination={pagination(accounts.meta?.total ?? accounts.items.length)}
      />
    </div>
  );
}
