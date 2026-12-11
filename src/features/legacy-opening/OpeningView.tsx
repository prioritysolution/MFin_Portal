"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { BadgeIndianRupee, Banknote, BookOpen, Coins, HandHeart, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { SectionTabs } from "@/components/shared/SectionTabs";
import { LoadingState } from "@/components/shared/LoadingState";
import { BatchFormActions } from "./BatchFormActions";
import { CollapsibleOpeningCard } from "./CollapsibleOpeningCard";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { DateField, SelectField, TextField } from "@/components/ui/Form";
import { initialEntry, type BatchEntry } from "./regular-deposit.form";

const OpeningTabFallback = () => <LoadingState variant="list" />;
const TermDepositOpening = dynamic(
  () => import("./TermDepositOpening").then((mod) => mod.TermDepositOpening),
  { loading: OpeningTabFallback, ssr: false },
);
const ShareAccountOpening = dynamic(
  () => import("./ShareAccountOpening").then((mod) => mod.ShareAccountOpening),
  { loading: OpeningTabFallback, ssr: false },
);
const GeneralFundOpening = dynamic(
  () => import("./GeneralFundOpening").then((mod) => mod.GeneralFundOpening),
  { loading: OpeningTabFallback, ssr: false },
);
const ThriftFundOpening = dynamic(
  () => import("./ThriftFundOpening").then((mod) => mod.ThriftFundOpening),
  { loading: OpeningTabFallback, ssr: false },
);
const LoanAccountOpening = dynamic(
  () => import("./OtherAccountOpenings").then((mod) => mod.LoanAccountOpening),
  { loading: OpeningTabFallback, ssr: false },
);
const GeneralLedgerOpening = dynamic(
  () => import("./GeneralLedgerOpening").then((mod) => mod.GeneralLedgerOpening),
  { loading: OpeningTabFallback, ssr: false },
);
import {
  FinancialYearSelector,
  OpeningCustomerSearchField,
} from "@/features/lookups";
import { OpeningCustomerType } from "./OpeningCustomerType";
import { OpeningDraftTable } from "./OpeningDraftTable";
import { saveDraft } from "./services/opening-deposit-client";
import { openingDateBeforeFinancialYear, openingDateToInput } from "./services/opening-date";
import type { OpeningDraft } from "./services/opening-deposit.schemas";
import { custTypeForProduct } from "@/features/deposits/savings/deposit-account.rules";
import { fetchDepositProductSchemes } from "@/features/deposits/savings/services/deposit-account-client";
import {
  CUST_TYPE_GROUP,
  CUST_TYPE_INDIVIDUAL,
  OP_MODE_SINGLE,
  OPT_CUST_TYPE,
  OPT_OP_MODE,
  SAVINGS_DEPOSIT_TYPE,
} from "@/features/deposits/savings/deposit-account.constants";
import { fetchApplOptionsBatch, type ApplOption } from "@/features/master/appl-options";
import type { FinYear } from "@/features/master/fin-year";
import { formatDateDMY } from "@/lib/date-format";
import { getStoredAuthUser } from "@/features/auth/utils/auth-user-storage";

const TAB_IDS = ["deposit", "share", "gf", "tf", "loan", "gl"] as const;
type Tab = (typeof TAB_IDS)[number];
const TAB_STORAGE_KEY = "mfin.opening.active-tab";
type SavingsDefaults = { schemeId: string; customerType: "1" | "2"; remarks: string };

function savingsDefaultsStorageKey() {
  const user = getStoredAuthUser();
  return user ? `mfin.opening.savings.defaults.v1.${user.orgId}.${user.userId}` : null;
}

function saveSavingsDefaults(defaults: SavingsDefaults | null) {
  try {
    const key = savingsDefaultsStorageKey();
    if (!key) return;
    if (defaults) window.sessionStorage.setItem(key, JSON.stringify(defaults));
    else window.sessionStorage.removeItem(key);
  } catch {
    /* The form remains usable when browser storage is unavailable. */
  }
}

function rememberTab(value: string) {
  try {
    window.sessionStorage.setItem(TAB_STORAGE_KEY, value);
  } catch {
    /* Storage may be unavailable. */
  }
}

const products: Record<Tab, { type: string; scheme: string }> = {
  deposit: { type: "SB", scheme: "" },
  share: { type: "SHARE", scheme: "" },
  gf: { type: "GF", scheme: "" },
  tf: { type: "TF", scheme: "" },
  loan: { type: "LOAN", scheme: "" },
  gl: { type: "GL", scheme: "" },
};

export function OpeningView() {
  const tTabs = useTranslations("legacyOpening.tabs");
  const tMode = useTranslations("legacyOpening.depositMode");
  const tFields = useTranslations("legacyOpening.fields");
  const tCommon = useTranslations("legacyOpening.common");
  const tSb = useTranslations("legacyOpening.sb");
  const tAct = useTranslations("legacyOpening.actions");
  const tFy = useTranslations("legacyOpening.finYear");

  const tabs = [
    { id: "deposit" as const, title: tTabs("deposit"), icon: Coins },
    { id: "share" as const, title: tTabs("share"), icon: Users },
    { id: "gf" as const, title: tTabs("gf"), icon: HandHeart },
    { id: "tf" as const, title: tTabs("tf"), icon: Banknote },
    { id: "loan" as const, title: tTabs("loan"), icon: BadgeIndianRupee },
    { id: "gl" as const, title: tTabs("gl"), icon: BookOpen },
  ];

  const [tab, setTab] = useState<Tab>("deposit");
  const [form, setForm] = useState<BatchEntry>(() => ({
    ...initialEntry,
    remarks: tCommon("defaultRemark"),
  }));
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useToastText();
  const [notice, setNotice] = useToastText();
  const formRef = useRef<HTMLFormElement>(null);
  const sbSectionRef = useRef<HTMLDivElement>(null);
  const [sbExpanded, setSbExpanded] = useState(false);
  const [schemes, setSchemes] = useState<{ value: string; label: string; product: number }[]>([]);
  const [schemeStatus, setSchemeStatus] = useState<"loading" | "ready" | "error">("loading");
  const [schemeReload, setSchemeReload] = useState(0);
  const [customerTypes, setCustomerTypes] = useState<ApplOption[]>([]);
  const [operationModes, setOperationModes] = useState<ApplOption[]>([]);
  const [optionsStatus, setOptionsStatus] = useState<"loading" | "ready" | "error">("loading");
  const [optionsReload, setOptionsReload] = useState(0);
  const [tabRestored, setTabRestored] = useState(false);
  type OpeningViewKey = "sb" | "fd" | "share" | "gf" | "tf" | "loan" | "gl";
  const [visitedTabs, setVisitedTabs] = useState<Partial<Record<OpeningViewKey, boolean>>>({});
  const sbOptionsLoadedRef = useRef<number | null>(null);
  const sbSchemesLoadedRef = useRef<number | null>(null);
  const [finYearId, setFinYearId] = useState<string>("");
  const [finYears, setFinYears] = useState<FinYear[]>([]);
  const selectedFinYear = finYears.find((y) => String(y.yearId) === finYearId);
  const defaultOpeningDate = openingDateBeforeFinancialYear(selectedFinYear?.startDate);
  const balanceAsOnDate = form.asOnDate || defaultOpeningDate;
  const defaultDateApplied = useRef(false);
  const restoredSavingsDefaults = useRef(false);

  useEffect(() => {
    if (!defaultOpeningDate || defaultDateApplied.current) return;
    defaultDateApplied.current = true;
    setForm((current) =>
      current.date || current.id ? current : { ...current, date: defaultOpeningDate },
    );
  }, [defaultOpeningDate]);

  const handleYearsLoaded = (loadedYears: FinYear[]) => {
    setFinYears(
      loadedYears.map((year) => ({
        ...year,
        startDate: openingDateToInput(year.startDate),
        endDate: openingDateToInput(year.endDate),
      })),
    );
    const activeYears = loadedYears.filter((year) => year.isActive);
    const active = activeYears.length === 1 ? activeYears[0] : undefined;
    setFinYearId(active ? String(active.yearId) : "");
  };

  const activeViewKey: OpeningViewKey =
    tab === "deposit" ? (form.type === "FD" ? "fd" : "sb") : tab;
  const mountedTabs: Partial<Record<OpeningViewKey, boolean>> = tabRestored
    ? { ...visitedTabs, [activeViewKey]: true }
    : visitedTabs;

  useEffect(() => {
    if (!tabRestored || !mountedTabs.sb) return;
    if (sbOptionsLoadedRef.current === optionsReload) return;
    const controller = new AbortController();
    fetchApplOptionsBatch([OPT_CUST_TYPE, OPT_OP_MODE], false, controller.signal)
      .then((options) => {
        if (controller.signal.aborted) return;
        sbOptionsLoadedRef.current = optionsReload;
        setCustomerTypes(
          (options[OPT_CUST_TYPE] ?? []).filter(
            (option) =>
              option.isActive &&
              (option.optCode === CUST_TYPE_GROUP || option.optCode === CUST_TYPE_INDIVIDUAL),
          ),
        );
        setOperationModes((options[OPT_OP_MODE] ?? []).filter((option) => option.isActive));
        setOptionsStatus("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setOptionsStatus("error");
      });
    return () => {
      controller.abort();
    };
  }, [mountedTabs.sb, optionsReload, tabRestored]);

  useEffect(() => {
    if (!tabRestored || !mountedTabs.sb) return;
    if (sbSchemesLoadedRef.current === schemeReload) return;
    const controller = new AbortController();
    fetchDepositProductSchemes(SAVINGS_DEPOSIT_TYPE, controller.signal)
      .then((groups) => {
        if (controller.signal.aborted) return;
        sbSchemesLoadedRef.current = schemeReload;
        setSchemes(
          groups.flatMap((group) =>
            group.schemes
              .filter((scheme) => scheme.isActive !== false)
              .map((scheme) => ({
                value: String(scheme.schemeId),
                label: scheme.schemeCode
                  ? `${scheme.schemeCode} · ${scheme.schemeName}`
                  : scheme.schemeName,
                product: group.prodTypeCd,
              })),
          ),
        );
        setSchemeStatus("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setSchemeStatus("error");
      });
    return () => {
      controller.abort();
    };
  }, [mountedTabs.sb, schemeReload, tabRestored]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const saved = window.sessionStorage.getItem(TAB_STORAGE_KEY);
        if (saved === "deposit-fd") {
          setTab("deposit");
          setForm((current) => ({ ...current, type: "FD", scheme: "" }));
        } else if (saved && TAB_IDS.some((item) => item === saved)) {
          setTab(saved as Tab);
        }
      } catch {
        /* Fall back to the default tab if storage is unavailable. */
      }
      setTabRestored(true);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (
      !tabRestored ||
      tab !== "deposit" ||
      form.type !== "SB" ||
      !defaultOpeningDate ||
      schemeStatus !== "ready" ||
      optionsStatus !== "ready" ||
      restoredSavingsDefaults.current
    ) {
      return;
    }
    restoredSavingsDefaults.current = true;
    try {
      const key = savingsDefaultsStorageKey();
      if (!key) return;
      const saved: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? "null");
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) return;
      const values = saved as Record<string, unknown>;
      const customerType =
        values.customerType === "1" || values.customerType === "2" ? values.customerType : null;
      const schemeId = typeof values.schemeId === "string" ? values.schemeId : "";
      const scheme = schemes.find(
        (item) =>
          item.value === schemeId &&
          (custTypeForProduct(item.product) == null ||
            custTypeForProduct(item.product) === Number(customerType)),
      );
      if (!customerType || !scheme || !customerTypes.some((item) => String(item.optCode) === customerType)) {
        return;
      }
      const remarks =
        typeof values.remarks === "string" && values.remarks.length <= 100
          ? values.remarks
          : tCommon("defaultRemark");
      queueMicrotask(() => {
        setForm((current) =>
          current.type !== "SB" ||
          current.id ||
          current.customerId ||
          current.member ||
          current.schemeId ||
          current.balance ||
          current.customerType !== initialEntry.customerType
            ? current
            : { ...current, customerType, schemeId, scheme: scheme.label, remarks },
        );
      });
    } catch {
      /* Ignore unavailable or invalid session data. */
    }
  }, [
    tabRestored,
    tab,
    form.type,
    defaultOpeningDate,
    schemeStatus,
    optionsStatus,
    schemes,
    customerTypes,
    tCommon,
  ]);

  const set = (key: keyof BatchEntry, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));
  const duplicateJointMember =
    form.customerType === String(CUST_TYPE_INDIVIDUAL) &&
    form.customerId != null &&
    form.customerId === form.jointId;

  const clear = () => {
    saveSavingsDefaults(null);
    setForm({
      ...initialEntry,
      date: defaultOpeningDate,
      ...products[tab],
      schemeId: "",
      id: "",
      account: "",
      member: "",
      name: "",
      jointMember: "",
      jointName: "",
      balance: "",
      amount: "",
      installment: "",
      remarks: "",
    });
    setError("");
    setNotice("");
  };

  const changeTab = (next: Tab) => {
    const nextKey: OpeningViewKey =
      next === "deposit" ? (form.type === "FD" ? "fd" : "sb") : next;
    setVisitedTabs((prev) => ({
      ...prev,
      [activeViewKey]: true,
      [nextKey]: true,
    }));
    setTab(next);
    rememberTab(next === "deposit" && form.type === "FD" ? "deposit-fd" : next);
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (form.account.trim().length > 15) {
      setError(tCommon("accountRefMaxError"));
      return;
    }
    const selectedScheme = schemes.find(
      (scheme) =>
        scheme.value === form.schemeId &&
        (custTypeForProduct(scheme.product) == null ||
          custTypeForProduct(scheme.product) === Number(form.customerType)),
    );
    if (form.operationMode !== String(OP_MODE_SINGLE) && duplicateJointMember) {
      setError(tSb("duplicateJointSubmitError"));
      return;
    }
    if (
      optionsStatus !== "ready" ||
      schemeStatus !== "ready" ||
      !customerTypes.some((option) => String(option.optCode) === form.customerType) ||
      !operationModes.some((option) => String(option.optCode) === form.operationMode) ||
      !form.customerId ||
      !selectedScheme ||
      !form.date ||
      !/^\d{1,8}(?:\.\d{1,2})?$/.test(form.balance.trim()) ||
      (["2", "3"].includes(form.operationMode) && !form.jointId)
    ) {
      setError(tCommon("requiredFieldsError"));
      return;
    }
    if (!defaultOpeningDate) {
      setError(tCommon("activeFinYearMissing"));
      return;
    }
    const today = new Date();
    const todayYmd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    if (!balanceAsOnDate || balanceAsOnDate > defaultOpeningDate || balanceAsOnDate > todayYmd) {
      setError(tCommon("balanceAsOnDateError"));
      return;
    }
    if (form.date > balanceAsOnDate) {
      setError(tCommon("openingDateAfterBalanceError", { date: formatDateDMY(balanceAsOnDate) }));
      return;
    }
    if (form.operationMode === "4") {
      setError(tSb("twoJointUnavailableError"));
      return;
    }
    setSaving(true);
    setError("");
    try {
      await saveDraft({
        ...(form.id ? { opening_id: Number(form.id) } : {}),
        deposit_type_cd: 1,
        cust_type_cd: form.customerType === "1" ? 1 : 2,
        customer_id: form.customerId,
        scheme_id: Number(form.schemeId),
        prod_type_cd: selectedScheme.product > 0 ? selectedScheme.product : null,
        op_mode_cd: Number(form.operationMode),
        cust_id_joint1: form.operationMode === String(OP_MODE_SINGLE) ? null : form.jointId,
        ref_ac_no: form.account.trim() || null,
        opening_date: form.date,
        as_on_date: balanceAsOnDate,
        opening_balance: form.balance.trim(),
        remarks: form.remarks.trim() || null,
      });
      const updated = Boolean(form.id);
      const defaults: SavingsDefaults = {
        schemeId: selectedScheme.value,
        customerType: form.customerType,
        remarks: form.remarks,
      };
      saveSavingsDefaults(defaults);
      setForm({
        ...initialEntry,
        date: defaultOpeningDate,
        asOnDate: defaultOpeningDate,
        ...defaults,
        scheme: selectedScheme.label,
      });
      setError("");
      setNotice(updated ? tCommon("draftUpdated") : tCommon("draftAdded"));
      setRevision((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : tCommon("saveError"));
    } finally {
      setSaving(false);
    }
  };

  const edit = (row: OpeningDraft) => {
    setForm({
      ...initialEntry,
      id: String(row.opening_id),
      customerType: row.cust_type_cd === 1 ? "1" : "2",
      customerId: row.customer_id ?? null,
      customerBranchId: row.branch_id ?? null,
      member: row.customer_code || (row.customer_id ? `#${row.customer_id}` : ""),
      name: row.customer_name || "",
      account: row.ref_ac_no || "",
      operationMode: row.op_mode_cd == null ? "" : String(row.op_mode_cd),
      jointId: row.cust_id_joint1 ?? null,
      jointMember: row.cust_id_joint1 ? `#${row.cust_id_joint1}` : "",
      schemeId: row.scheme_id == null ? "" : String(row.scheme_id),
      scheme: row.scheme_name || "",
      date: openingDateToInput(row.opening_date),
      asOnDate: openingDateToInput(row.as_on_date),
      balance: row.opening_balance,
      remarks: row.remarks || "",
    });
    setError("");
    setNotice("");
    setSbExpanded(true);
    sbSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  if (!tabRestored) return <LoadingState variant="list" tabs={6} />;

  return (
    <div className="space-y-5">
      <Card>
        <div>
          <SectionTabs tabs={tabs} activeId={tab} onChange={changeTab} label={tTabs("label")} />
          <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            {tab === "deposit" && (
              <fieldset className="flex flex-wrap gap-5 text-sm text-foreground">
                <legend className="sr-only">{tMode("legend")}</legend>
                {[
                  { type: "SB", label: tMode("sb") },
                  { type: "FD", label: tMode("fd") },
                ].map((option) => (
                  <label key={option.type} className="flex cursor-pointer items-center gap-2">
                    <input
                      type="radio"
                      name="depositType"
                      checked={tab === "deposit" && form.type === option.type}
                      onChange={() => {
                        const nextKey: OpeningViewKey = option.type === "FD" ? "fd" : "sb";
                        setVisitedTabs((prev) => ({
                          ...prev,
                          [activeViewKey]: true,
                          [nextKey]: true,
                        }));
                        setTab("deposit");
                        setForm((current) => ({ ...current, type: option.type }));
                        rememberTab(option.type === "FD" ? "deposit-fd" : "deposit");
                      }}
                    />
                    {option.label}
                  </label>
                ))}
              </fieldset>
            )}
            <div className="w-full sm:ml-auto sm:w-64 sm:shrink-0">
              <FinancialYearSelector
                value={finYearId}
                onChange={setFinYearId}
                onYearsLoaded={handleYearsLoaded}
                label={tFy("label")}
                hideLabel
                hint=""
                placeholder={tFy("noActive")}
                autoSelectActive={false}
                disabled
                required
              />
            </div>
          </div>
        </div>
      </Card>
      {mountedTabs.fd && (
        <TermDepositOpening
          visible={tab === "deposit" && form.type === "FD"}
          selectedFinYear={selectedFinYear}
        />
      )}
      {mountedTabs.share && (
        <ShareAccountOpening visible={tab === "share"} selectedFinYear={selectedFinYear} />
      )}
      {mountedTabs.gf && (
        <GeneralFundOpening visible={tab === "gf"} selectedFinYear={selectedFinYear} />
      )}
      {mountedTabs.tf && (
        <ThriftFundOpening visible={tab === "tf"} selectedFinYear={selectedFinYear} />
      )}
      {mountedTabs.loan && (
        <LoanAccountOpening visible={tab === "loan"} selectedFinYear={selectedFinYear} />
      )}
      {mountedTabs.gl && (
        <GeneralLedgerOpening visible={tab === "gl"} selectedFinYear={selectedFinYear} />
      )}
      <div className="space-y-5" hidden={tab !== "deposit" || form.type === "FD"}>
        <CollapsibleOpeningCard
          title={tSb("cardTitle")}
          panelId="opening-sb-form-section"
          expanded={sbExpanded}
          onToggle={() => setSbExpanded((value) => !value)}
          containerRef={sbSectionRef}
        >
          <form ref={formRef} onSubmit={(event) => void save(event)} className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              <OpeningCustomerType
                name="opening-customer-type"
                value={form.customerType}
                options={customerTypes}
                status={optionsStatus}
                onChange={(value) =>
                  setForm((current) => ({
                    ...current,
                    customerType: value === CUST_TYPE_GROUP ? "1" : "2",
                    customerId: null,
                    customerBranchId: null,
                    member: "",
                    name: "",
                    operationMode: "",
                    jointId: null,
                    jointMember: "",
                    jointName: "",
                    schemeId: "",
                    scheme: "",
                  }))
                }
              />
              <OpeningCustomerSearchField
                label={form.customerType === "1" ? tFields("groupNo") : tFields("customerNo")}
                type={form.customerType === "1" ? 1 : 2}
                value={form.member}
                onInputChange={(member) =>
                  setForm((current) => ({
                    ...current,
                    member,
                    customerId: null,
                    customerBranchId: null,
                    name: "",
                    jointId: null,
                    jointMember: "",
                    jointName: "",
                  }))
                }
                onSelect={(item) =>
                  setForm((current) => ({
                    ...current,
                    customerId: item.customer_id,
                    customerBranchId: item.branch_id ?? null,
                    member: item.ref_code?.trim() || item.customer_code || `#${item.customer_id}`,
                    name: item.customer_name,
                    jointId: null,
                    jointMember: "",
                    jointName: "",
                  }))
                }
              />
              <TextField
                label={form.customerType === "1" ? tFields("groupName") : tFields("customerName")}
                value={form.name}
                readOnly
              />
              <TextField
                label={tFields("accountRef")}
                value={form.account}
                onChange={(v) => set("account", v)}
                maxLength={15}
                hint={tFields("accountRefHint")}
              />
              <SelectField
                label={tFields("operationMode")}
                value={form.operationMode}
                onChange={(value) =>
                  setForm((current) => ({
                    ...current,
                    operationMode: value,
                    jointId: null,
                    jointMember: "",
                    jointName: "",
                  }))
                }
                options={operationModes.map((option) => ({
                  value: String(option.optCode),
                  label: option.optDescription,
                  disabled: option.optCode === 4,
                }))}
                hint={tFields("operationModeHint")}
                placeholder={
                  optionsStatus === "loading"
                    ? tFields("operationModeLoading")
                    : tFields("operationModePlaceholder")
                }
                emptyMessage={tFields("operationModeEmpty")}
                disabled={optionsStatus !== "ready"}
                required
              />
              {form.operationMode && form.operationMode !== String(OP_MODE_SINGLE) ? (
                <>
                  <div>
                    <OpeningCustomerSearchField
                      label={tFields("jointMemberCode")}
                      type={2}
                      branchId={form.customerBranchId ?? undefined}
                      disabled={!form.customerId}
                      required={["2", "3"].includes(form.operationMode)}
                      value={form.jointMember}
                      onInputChange={(jointMember) =>
                        setForm((current) => ({
                          ...current,
                          jointMember,
                          jointId: null,
                          jointName: "",
                        }))
                      }
                      onSelect={(item) => {
                        setError("");
                        setForm((current) => ({
                          ...current,
                          jointId: item.customer_id,
                          jointMember:
                            item.ref_code?.trim() || item.customer_code || `#${item.customer_id}`,
                          jointName: item.customer_name,
                        }));
                      }}
                    />
                    {form.jointId && (
                      <button
                        type="button"
                        className="mt-1 text-xs text-muted underline"
                        onClick={() =>
                          setForm((current) => ({
                            ...current,
                            jointId: null,
                            jointMember: "",
                            jointName: "",
                          }))
                        }
                      >
                        {tFields("clearJointMember")}
                      </button>
                    )}
                  </div>
                  <TextField label={tFields("jointMemberName")} value={form.jointName} readOnly />
                  {duplicateJointMember && (
                    <p role="alert" className="text-sm text-rose-600">
                      {tSb("duplicateJointError")}
                    </p>
                  )}
                </>
              ) : null}
              <SelectField
                label={tFields("schemeProduct")}
                value={form.schemeId ?? ""}
                onChange={(value) =>
                  setForm((current) => ({
                    ...current,
                    schemeId: value,
                    scheme: schemes.find((scheme) => scheme.value === value)?.label ?? "",
                  }))
                }
                options={schemes.filter((scheme) => {
                  const required = custTypeForProduct(scheme.product);
                  return required == null || required === Number(form.customerType);
                })}
                placeholder={
                  schemeStatus === "loading"
                    ? tFields("schemeLoading")
                    : tFields("schemePlaceholder")
                }
                emptyMessage={tFields("schemeEmpty")}
                disabled={schemeStatus !== "ready"}
                searchable
                required
              />
              <DateField
                label={tFields("openingDate")}
                value={form.date}
                onChange={(v) => set("date", v)}
                max={balanceAsOnDate || undefined}
                disabled={!defaultOpeningDate}
                hint={
                  balanceAsOnDate
                    ? tFields("onOrBeforeDate", { date: formatDateDMY(balanceAsOnDate) })
                    : undefined
                }
                required
              />
              <TextField
                label={tFields("openingBalance")}
                value={form.balance}
                onChange={(v) => set("balance", v)}
                inputMode="decimal"
                required
              />
              <DateField
                label={tFields("balanceAsOnDate")}
                value={balanceAsOnDate}
                onChange={(value) => set("asOnDate", value)}
                min={form.date || undefined}
                max={defaultOpeningDate || undefined}
                disabled={!defaultOpeningDate}
                hint={
                  defaultOpeningDate
                    ? tFields("onOrBeforeDate", { date: formatDateDMY(defaultOpeningDate) })
                    : undefined
                }
                required
              />
              {form.asOnDate && defaultOpeningDate && form.asOnDate !== defaultOpeningDate ? (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => set("asOnDate", defaultOpeningDate)}
                >
                  {tFields("useDate", { date: formatDateDMY(defaultOpeningDate) })}
                </Button>
              ) : null}
              <TextField
                label={tFields("remarks")}
                value={form.remarks}
                onChange={(v) => set("remarks", v)}
                maxLength={100}
              />
            </div>
            {optionsStatus === "error" && (
              <p role="alert" className="text-sm text-rose-600">
                {tSb("lookupsLoadError")}{" "}
                <button
                  type="button"
                  className="underline"
                  onClick={() => {
                    setOptionsStatus("loading");
                    setOptionsReload((current) => current + 1);
                  }}
                >
                  {tAct("tryAgain")}
                </button>
              </p>
            )}
            {schemeStatus === "error" && (
              <p role="alert" className="text-sm text-rose-600">
                {tSb("schemesLoadError")}{" "}
                <button
                  type="button"
                  className="underline"
                  onClick={() => {
                    setSchemeStatus("loading");
                    setSchemeReload((current) => current + 1);
                  }}
                >
                  {tAct("tryAgain")}
                </button>
              </p>
            )}
            <BatchFormActions editing={Boolean(form.id)} clear={clear} busy={saving} />
          </form>
        </CollapsibleOpeningCard>
        <PageToast message={error} tone="error" />
        <PageToast message={notice} />
        {tab === "deposit" && form.type === "SB" && (
          <OpeningDraftTable type={1} revision={revision} onEdit={edit} />
        )}
      </div>
    </div>
  );
}
