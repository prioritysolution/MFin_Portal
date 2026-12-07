"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { ModulePageShell } from "@/components/shared/ModulePageShell";
import { Button } from "@/components/ui/Button";
import { TextAreaField } from "@/components/ui/Form";
import { PageToast, useToastNotice } from "@/components/ui/PageToast";
import type { SelectOption } from "@/components/ui/Select";
import { getStoredAuthUser } from "@/features/auth/utils/auth-user-storage";
import { useBusinessDay } from "@/features/auth/hooks/useBusinessDay";
import { fetchApplOptions, fetchApplOptionsBatch } from "@/features/master/appl-options";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import type { Branch } from "@/features/master/branch/types/branch.types";
import { useRouter } from "@/i18n/navigation";
import { onboardingModulePages } from "@/lib/modules/module.types";
import {
  CUST_TYPE_GROUP,
  CUST_TYPES,
  OPT_CUST_TYPE,
  OPT_PAYMENT_MODE,
  PAYMENT_MODES,
  STATUS_CODES,
} from "../share-subscription.constants";
import {
  approveShareSubscription,
  fetchShareSubscriptions,
  isShareSubscriptionClientError,
} from "../services/share-subscription-client";
import type {
  ShareSubscription,
  ShareSubscriptionListResult,
} from "../types/share-subscription.types";
import { ShareSubscriptionDetailModal } from "./ShareSubscriptionDetailModal";
import { ShareSubscriptionEditModal } from "./ShareSubscriptionEditModal";
import {
  ShareSubscriptionFilters,
  type ShareSubscriptionFilterValues,
} from "./ShareSubscriptionFilters";
import { ShareSubscriptionFormModal } from "./ShareSubscriptionFormModal";
import { ShareSubscriptionTable } from "./ShareSubscriptionTable";

const DEFAULT_FILTERS: ShareSubscriptionFilterValues = {
  keyword: "",
  custTypeCd: "",
  branchId: "",
  statusCd: "",
  fromDate: "",
  toDate: "",
};

function updateUrlQuery(params: Record<string, string | number | undefined | null>) {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  for (const [key, val] of Object.entries(params)) {
    if (val != null && val !== "") {
      url.searchParams.set(key, String(val));
    } else {
      url.searchParams.delete(key);
    }
  }
  window.history.replaceState(null, "", url.toString());
}

export function ShareSubscriptionView() {
  const t = useTranslations("onboarding.shareSubscription");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const router = useRouter();
  const { businessDate: today } = useBusinessDay();
  const pageMeta = useMemo(() => onboardingModulePages.shareSubscription.toJSON(), []);

  const [user, setUser] = useState<ReturnType<typeof getStoredAuthUser>>(null);
  const [initialized, setInitialized] = useState(false);
  const isBranchBound = Boolean(user && !user.isHead && !user.isAdmin && user.branchId);

  const [filters, setFilters] = useState<ShareSubscriptionFilterValues>(DEFAULT_FILTERS);
  const [debouncedKeyword, setDebouncedKeyword] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const [branches, setBranches] = useState<Branch[]>([]);
  const [custTypeOptions, setCustTypeOptions] = useState<SelectOption[]>([]);
  const [paymentModeOptions, setPaymentModeOptions] = useState<SelectOption[]>([]);

  const [items, setItems] = useState<ShareSubscription[]>([]);
  const [meta, setMeta] = useState<ShareSubscriptionListResult["meta"]>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  const [notice, setNotice] = useToastNotice();
  const [formOpen, setFormOpen] = useState(false);
  const [viewing, setViewing] = useState<ShareSubscription | null>(null);
  const [editing, setEditing] = useState<ShareSubscription | null>(null);
  const [decision, setDecision] = useState<{
    row: ShareSubscription;
    approve: boolean;
  } | null>(null);
  const [decisionRemarks, setDecisionRemarks] = useState("");
  const [decisionError, setDecisionError] = useState("");
  const [deciding, setDeciding] = useState(false);

  const money = useCallback(
    (value: number) =>
      format.number(value, {
        style: "currency",
        currency: "INR",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
    [format],
  );

  useEffect(() => {
    const storedUser = getStoredAuthUser();
    const params = new URLSearchParams(window.location.search);
    const branchBound = Boolean(
      storedUser && !storedUser.isHead && !storedUser.isAdmin && storedUser.branchId,
    );
    const keyword = params.get("keyword") || "";
    const initialPage = Number(params.get("page"));
    const initialPageSize = Number(params.get("per_page"));
    setUser(storedUser);
    setFilters({
      keyword,
      custTypeCd: params.get("cust_type_cd") || "",
      branchId:
        branchBound && storedUser?.branchId
          ? String(storedUser.branchId)
          : params.get("branch_id") || "",
      statusCd: params.get("tr_status_cd") || "",
      fromDate: params.get("from_date") || "",
      toDate: params.get("to_date") || "",
    });
    setDebouncedKeyword(keyword);
    setPage(Number.isFinite(initialPage) && initialPage > 0 ? initialPage : 1);
    setPageSize(
      Number.isFinite(initialPageSize) && initialPageSize > 0 ? initialPageSize : 50,
    );
    setInitialized(true);
  }, []);

  useEffect(() => {
    if (!initialized) return;
    const timer = setTimeout(() => {
      setDebouncedKeyword(filters.keyword);
    }, 300);
    return () => clearTimeout(timer);
  }, [filters.keyword, initialized]);

  useEffect(() => {
    let cancelled = false;
    async function loadLookups() {
      const [branchResult, optionGroups] = await Promise.all([
        fetchBranchList({ isActive: 1, page: 1, perPage: 200 }).catch(() => null),
        fetchApplOptionsBatch([OPT_CUST_TYPE, OPT_PAYMENT_MODE])
          .then((groups) => [
            groups[OPT_CUST_TYPE] ?? [],
            groups[OPT_PAYMENT_MODE] ?? [],
          ])
          .catch(() =>
            Promise.all([
              fetchApplOptions(OPT_CUST_TYPE).catch(() => []),
              fetchApplOptions(OPT_PAYMENT_MODE).catch(() => []),
            ]),
          ),
      ]);
      if (cancelled) return;
      if (branchResult?.items) setBranches(branchResult.items);

      const [custTypes, paymentModes] = optionGroups;
      const custTypeCodes = new Set<number>(CUST_TYPES);
      const mappedCustTypes = custTypes
        .filter((option) => custTypeCodes.has(option.optCode))
        .sort((a, b) => a.srlNo - b.srlNo)
        .map((option) => ({
          value: String(option.optCode),
          label: option.optDescription,
        }));
      setCustTypeOptions(
        mappedCustTypes.length > 0
          ? mappedCustTypes
          : CUST_TYPES.map((code) => ({
              value: String(code),
              label: t(`custTypes.${code}`),
            })),
      );

      const modeCodes = new Set<number>(PAYMENT_MODES);
      const mappedModes = paymentModes
        .filter((option) => modeCodes.has(option.optCode))
        .sort((a, b) => a.srlNo - b.srlNo)
        .map((option) => ({
          value: String(option.optCode),
          label: option.optDescription,
        }));
      setPaymentModeOptions(
        mappedModes.length > 0
          ? mappedModes
          : PAYMENT_MODES.map((code) => ({
              value: String(code),
              label: t(`paymentModes.${code}`),
            })),
      );
    }
    void loadLookups();
    return () => {
      cancelled = true;
    };
  }, [t]);

  useEffect(() => {
    if (!initialized) return;
    let active = true;

    updateUrlQuery({
      keyword: debouncedKeyword || null,
      cust_type_cd: filters.custTypeCd || null,
      branch_id: !isBranchBound ? filters.branchId || null : null,
      tr_status_cd: filters.statusCd || null,
      from_date: filters.fromDate || null,
      to_date: filters.toDate || null,
      page: page > 1 ? page : null,
      per_page: pageSize !== 50 ? pageSize : null,
    });

    setLoading(true);
    setError(false);
    setErrorMessage("");

    fetchShareSubscriptions({
      page,
      perPage: pageSize,
      search: debouncedKeyword.trim() || undefined,
      custTypeCd: filters.custTypeCd ? Number(filters.custTypeCd) : undefined,
      branchId: filters.branchId ? Number(filters.branchId) : undefined,
      statusCd: filters.statusCd ? Number(filters.statusCd) : undefined,
      fromDate: filters.fromDate || undefined,
      toDate: filters.toDate || undefined,
    })
      .then((result) => {
        if (!active) return;
        setItems(result.items ?? []);
        setMeta(result.meta ?? null);
      })
      .catch((caught) => {
        if (!active) return;
        if (isShareSubscriptionClientError(caught) && caught.status === 401) {
          router.replace("/login");
          return;
        }
        setError(true);
        setErrorMessage(
          isShareSubscriptionClientError(caught)
            ? caught.message
            : t("table.loadError"),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    debouncedKeyword,
    filters.branchId,
    filters.custTypeCd,
    filters.fromDate,
    filters.statusCd,
    filters.toDate,
    initialized,
    isBranchBound,
    page,
    pageSize,
    reloadKey,
    router,
    t,
  ]);

  const statusLabel = useCallback(
    (row: ShareSubscription) =>
      row.statusDesc ||
      ((STATUS_CODES as readonly number[]).includes(row.statusCd)
        ? t(`statuses.${row.statusCd as (typeof STATUS_CODES)[number]}`)
        : "—"),
    [t],
  );

  const typeLabel = useCallback(
    (row: ShareSubscription) =>
      row.custTypeDesc ||
      (row.custTypeCd === CUST_TYPE_GROUP ? t("custTypes.1") : t("custTypes.2")),
    [t],
  );

  const modeLabel = useCallback(
    (row: ShareSubscription) =>
      row.paymentModeDesc ||
      ((PAYMENT_MODES as readonly number[]).includes(row.paymentModeCd ?? 0)
        ? t(`paymentModes.${row.paymentModeCd as (typeof PAYMENT_MODES)[number]}`)
        : "—"),
    [t],
  );

  function handleFilterReset() {
    setFilters({
      ...DEFAULT_FILTERS,
      branchId: isBranchBound && user?.branchId ? String(user.branchId) : "",
    });
    setDebouncedKeyword("");
    setPage(1);
  }

  const hasFiltersApplied = Boolean(
    filters.keyword ||
      filters.custTypeCd ||
      filters.statusCd ||
      filters.fromDate ||
      filters.toDate ||
      (!isBranchBound && filters.branchId),
  );

  async function confirmDecision() {
    if (!decision) return;
    if (!decision.approve && !decisionRemarks.trim()) {
      setDecisionError(t("approval.remarksRequired"));
      return;
    }
    setDeciding(true);
    setDecisionError("");
    try {
      const result = await approveShareSubscription({
        subscriptionId: decision.row.subscriptionId,
        approve: decision.approve,
        remarks: decisionRemarks.trim() || null,
      });
      setNotice({
        tone: "success",
        text: result.message || t("edit.saved"),
      });
      setDecision(null);
      setDecisionRemarks("");
      setReloadKey((k) => k + 1);
    } catch (caught) {
      setDecisionError(
        isShareSubscriptionClientError(caught)
          ? caught.message
          : t("approval.failed"),
      );
    } finally {
      setDeciding(false);
    }
  }

  return (
    <ModulePageShell page={pageMeta}>
      <PageToast message={notice?.text ?? null} tone={notice?.tone} />

      {errorMessage && items.length > 0 ? (
        <div
          role="alert"
          className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700"
        >
          <span>{errorMessage}</span>
          <button
            type="button"
            className="cursor-pointer font-bold underline"
            onClick={() => setReloadKey((k) => k + 1)}
          >
            {tCommon("retry")}
          </button>
        </div>
      ) : null}

      <ShareSubscriptionFilters
        values={filters}
        branches={branches}
        custTypeOptions={custTypeOptions}
        today={today}
        isBranchBound={isBranchBound}
        onChange={(next) => {
          setFilters(next);
          setPage(1);
        }}
        onReset={handleFilterReset}
      />

      <ShareSubscriptionTable
        items={items}
        meta={meta}
        page={page}
        pageSize={pageSize}
        loading={loading}
        error={error}
        errorMessage={errorMessage}
        hasFiltersApplied={hasFiltersApplied}
        statusLabel={statusLabel}
        typeLabel={typeLabel}
        modeLabel={modeLabel}
        onRetry={() => setReloadKey((k) => k + 1)}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        onView={setViewing}
        onEdit={setEditing}
        onVerify={(row) => {
          setDecision({ row, approve: true });
          setDecisionRemarks("");
          setDecisionError("");
        }}
        onReject={(row) => {
          setDecision({ row, approve: false });
          setDecisionRemarks("");
          setDecisionError("");
        }}
        onResetFilters={handleFilterReset}
        onCreateNew={() => setFormOpen(true)}
        headerActions={
          <Button type="button" icon={Plus} onClick={() => setFormOpen(true)}>
            {t("form.title")}
          </Button>
        }
      />

      <ShareSubscriptionFormModal
        open={formOpen}
        today={today}
        custTypeOptions={custTypeOptions}
        paymentModeOptions={paymentModeOptions}
        onClose={() => setFormOpen(false)}
        onCreated={(_item, message) => {
          setFormOpen(false);
          setNotice({ tone: "success", text: message });
          setPage(1);
          setReloadKey((k) => k + 1);
        }}
      />

      <ShareSubscriptionDetailModal
        row={viewing}
        statusLabel={statusLabel}
        modeLabel={modeLabel}
        typeLabel={typeLabel}
        onClose={() => setViewing(null)}
      />

      <ShareSubscriptionEditModal
        row={editing}
        today={today}
        paymentModeOptions={paymentModeOptions}
        onClose={() => setEditing(null)}
        onSaved={(message) => {
          setEditing(null);
          setNotice({ tone: "success", text: message });
          setReloadKey((k) => k + 1);
        }}
      />

      <ConfirmDialog
        open={decision != null}
        onClose={() => {
          if (deciding) return;
          setDecision(null);
          setDecisionError("");
        }}
        variant={decision?.approve ? "success" : "danger"}
        title={decision?.approve ? t("approval.verifyTitle") : t("approval.rejectTitle")}
        description={
          decision
            ? t("approval.summary", {
                shares: format.number(decision.row.noOfShares),
                name: decision.row.customerName || decision.row.customerCode,
                amount: money(decision.row.subscriptionAmount),
              })
            : undefined
        }
        itemType={decision ? typeLabel(decision.row) : undefined}
        itemName={
          decision
            ? `${decision.row.subscriptionNo || decision.row.subscriptionId} · ${
                decision.row.customerName || decision.row.customerCode
              }`
            : undefined
        }
        confirmLabel={
          decision?.approve ? t("approval.confirmVerify") : t("approval.confirmReject")
        }
        cancelLabel={t("approval.cancel")}
        loading={deciding}
        onConfirm={confirmDecision}
      >
        {decision ? (
          <TextAreaField
            label={t("approval.remarks")}
            required={!decision.approve}
            rows={3}
            maxLength={200}
            value={decisionRemarks}
            onChange={(value) => {
              setDecisionRemarks(value);
              if (decisionError) setDecisionError("");
            }}
            hint={`${decisionRemarks.length}/200`}
            error={decisionError || undefined}
          />
        ) : null}
      </ConfirmDialog>
    </ModulePageShell>
  );
}
