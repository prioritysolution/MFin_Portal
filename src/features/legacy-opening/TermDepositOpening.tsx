"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { BatchFormActions } from "./BatchFormActions";
import { CollapsibleOpeningCard } from "./CollapsibleOpeningCard";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { Button } from "@/components/ui/Button";
import { DateField, SelectField, TextField } from "@/components/ui/Form";
import {
  calculationTermCode,
  estimateMaturityAmount,
  initialTermEntry,
  type TermEntry,
} from "./term-deposit.form";
import { OpeningCustomerSearchField } from "@/features/lookups";
import { OpeningDraftTable } from "./OpeningDraftTable";
import { saveDraft } from "./services/opening-deposit-client";
import {
  dayAfterOpeningDate,
  openingDateBeforeFinancialYear,
  openingDateToInput,
  termMaturityDate,
} from "./services/opening-date";
import type { OpeningDraft } from "./services/opening-deposit.schemas";
import { TenureSlabs } from "./TenureSlabs";
import { fetchDepositProductSchemes } from "@/features/deposits/savings/services/deposit-account-client";
import {
  OPT_MATURITY_INSTRUCTION,
  TERM_DEPOSIT_TYPE,
} from "@/features/deposits/savings/deposit-account.constants";
import type { DepositProductSchemeGroup } from "@/features/deposits/savings/types/deposit-account.types";
import { fetchApplOptionsBatch, type ApplOption } from "@/features/master/appl-options";
import type { FinYear } from "@/features/master/fin-year";
import { formatDateDMY } from "@/lib/date-format";
import { getStoredAuthUser } from "@/features/auth/utils/auth-user-storage";

const OPT_INTEREST_PAYOUT = 10;
const OPT_TENURE_UNIT = 7;
type TermDefaults = {
  productId: string;
  schemeId: string;
  maturityInstruction: string;
  remarks: string;
};

function termDefaultsStorageKey() {
  const user = getStoredAuthUser();
  return user ? `mfin.opening.term.defaults.v1.${user.orgId}.${user.userId}` : null;
}

function saveTermDefaults(defaults: TermDefaults | null) {
  try {
    const key = termDefaultsStorageKey();
    if (!key) return;
    if (defaults) window.sessionStorage.setItem(key, JSON.stringify(defaults));
    else window.sessionStorage.removeItem(key);
  } catch {
    /* The form remains usable when browser storage is unavailable. */
  }
}

export function TermDepositOpening({
  visible,
  selectedFinYear,
}: {
  visible: boolean;
  selectedFinYear?: FinYear;
}) {
  const t = useTranslations("legacyOpening.term");
  const tFields = useTranslations("legacyOpening.fields");
  const tCommon = useTranslations("legacyOpening.common");
  const tAct = useTranslations("legacyOpening.actions");

  const [form, setForm] = useState<TermEntry>(() => ({
    ...initialTermEntry,
    remarks: tCommon("defaultRemark"),
  }));
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useToastText();
  const [notice, setNotice] = useToastText();
  const formRef = useRef<HTMLFormElement>(null);
  const formSectionRef = useRef<HTMLDivElement>(null);
  const [formExpanded, setFormExpanded] = useState(false);
  const maturityDateEdited = useRef(false);
  const maturityAmountEdited = useRef(false);
  const defaultOpeningDate = openingDateBeforeFinancialYear(selectedFinYear?.startDate);
  const paidUpToMin = dayAfterOpeningDate(form.date);
  const balanceAsOnDate = form.asOnDate || defaultOpeningDate;
  const defaultDateApplied = useRef(false);
  const restoredDefaults = useRef(false);

  useEffect(() => {
    if (!defaultOpeningDate || defaultDateApplied.current) return;
    defaultDateApplied.current = true;
    setForm((current) =>
      current.date || current.id ? current : { ...current, date: defaultOpeningDate },
    );
  }, [defaultOpeningDate]);

  const [groups, setGroups] = useState<DepositProductSchemeGroup[]>([]);
  const [catalogStatus, setCatalogStatus] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [reload, setReload] = useState(0);
  const [maturityOptions, setMaturityOptions] = useState<ApplOption[]>([]);
  const [payoutOptions, setPayoutOptions] = useState<ApplOption[]>([]);
  const [termOptions, setTermOptions] = useState<ApplOption[]>([]);
  const calculationUnit = calculationTermCode(
    form.tenureUnit ||
      termOptions.find((option) => String(option.optCode) === form.tenureUnit)?.optDescription ||
      "",
  );
  const [maturityStatus, setMaturityStatus] = useState<"loading" | "ready" | "error">("loading");
  const [maturityReload, setMaturityReload] = useState(0);
  const maturityLoadedRef = useRef<number | null>(null);
  const catalogLoadedRef = useRef<number | null>(null);

  useEffect(() => {
    if (maturityDateEdited.current) return;
    const maturity = termMaturityDate(form.date, form.tenure, calculationUnit);
    setForm((current) => (current.maturity === maturity ? current : { ...current, maturity }));
  }, [form.date, form.tenure, calculationUnit]);

  useEffect(() => {
    if (maturityAmountEdited.current) return;
    const complete =
      form.productId &&
      form.schemeId &&
      form.date &&
      form.amount &&
      Number(form.amount) > 0 &&
      form.payout &&
      termMaturityDate(form.date, form.tenure, calculationUnit);
    const maturityAmount = complete
      ? estimateMaturityAmount(form.openingBalance, form.rate, form.tenure, calculationUnit)
      : "";
    setForm((current) =>
      current.maturityAmount === maturityAmount ? current : { ...current, maturityAmount },
    );
  }, [
    form.productId,
    form.schemeId,
    form.date,
    form.amount,
    form.openingBalance,
    form.rate,
    form.tenure,
    calculationUnit,
    form.payout,
  ]);

  useEffect(() => {
    if (!visible || maturityLoadedRef.current === maturityReload) return;
    const controller = new AbortController();
    fetchApplOptionsBatch(
      [OPT_MATURITY_INSTRUCTION, OPT_INTEREST_PAYOUT, OPT_TENURE_UNIT],
      false,
      controller.signal,
    )
      .then((options) => {
        if (!controller.signal.aborted) {
          maturityLoadedRef.current = maturityReload;
          setMaturityOptions(
            (options[OPT_MATURITY_INSTRUCTION] ?? []).filter((item) => item.isActive),
          );
          setPayoutOptions((options[OPT_INTEREST_PAYOUT] ?? []).filter((item) => item.isActive));
          setTermOptions((options[OPT_TENURE_UNIT] ?? []).filter((item) => item.isActive));
          setMaturityStatus("ready");
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setMaturityStatus("error");
      });
    return () => {
      controller.abort();
    };
  }, [visible, maturityReload]);

  useEffect(() => {
    if (!visible || catalogLoadedRef.current === reload) return;
    const controller = new AbortController();
    fetchDepositProductSchemes(TERM_DEPOSIT_TYPE, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        catalogLoadedRef.current = reload;
        setGroups(result.filter((group) => group.depositTypeCd === TERM_DEPOSIT_TYPE));
        setCatalogStatus("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setCatalogStatus("error");
      });
    return () => {
      controller.abort();
    };
  }, [visible, reload]);

  useEffect(() => {
    if (
      !visible ||
      !defaultOpeningDate ||
      catalogStatus !== "ready" ||
      maturityStatus !== "ready" ||
      restoredDefaults.current
    ) {
      return;
    }
    restoredDefaults.current = true;
    try {
      const key = termDefaultsStorageKey();
      if (!key) return;
      const saved: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? "null");
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) return;
      const values = saved as Record<string, unknown>;
      const productId = typeof values.productId === "string" ? values.productId : "";
      const schemeId = typeof values.schemeId === "string" ? values.schemeId : "";
      const group = groups.find(
        (item) =>
          String(item.prodTypeCd) === productId &&
          item.schemes.some((scheme) => String(scheme.schemeId) === schemeId && scheme.isActive !== false),
      );
      const scheme = group?.schemes.find(
        (item) => String(item.schemeId) === schemeId && item.isActive !== false,
      );
      if (!group || !scheme) return;
      const instruction = typeof values.maturityInstruction === "string" ? values.maturityInstruction : "";
      const remarks =
        typeof values.remarks === "string" && values.remarks.length <= 100
          ? values.remarks
          : tCommon("defaultRemark");
      const payout =
        scheme.inttPayoutCd != null &&
        payoutOptions.some((option) => option.optCode === scheme.inttPayoutCd)
          ? String(scheme.inttPayoutCd)
          : "";
      queueMicrotask(() => {
        setForm((current) =>
          current.id ||
          current.customerId ||
          current.member ||
          current.productId ||
          current.amount ||
          current.openingBalance
            ? current
            : {
                ...current,
                productId,
                product: group.prodTypeDesc,
                schemeId,
                scheme: scheme.schemeName,
                rate: scheme.roiPercent != null ? String(scheme.roiPercent) : "",
                payout,
                maturityInstruction: maturityOptions.some(
                  (option) => String(option.optCode) === instruction,
                )
                  ? instruction
                  : "",
                remarks,
              },
        );
      });
    } catch {
      /* Ignore unavailable or invalid session data. */
    }
  }, [
    visible,
    defaultOpeningDate,
    catalogStatus,
    maturityStatus,
    groups,
    payoutOptions,
    maturityOptions,
    tCommon,
  ]);

  const productOptions = Array.from(
    new Map(
      groups
        .filter((group) => group.prodTypeCd > 0)
        .map(
          (group) =>
            [
              String(group.prodTypeCd),
              {
                value: String(group.prodTypeCd),
                label: group.prodTypeDesc,
                disabled: !groups.some(
                  (candidate) =>
                    candidate.prodTypeCd === group.prodTypeCd &&
                    candidate.schemes.some((scheme) => scheme.isActive !== false),
                ),
              },
            ] as const,
        ),
    ).values(),
  );

  const schemeOptions = Array.from(
    new Map(
      groups
        .filter((group) => String(group.prodTypeCd) === form.productId)
        .flatMap((group) =>
          group.schemes
            .filter((scheme) => scheme.isActive !== false)
            .map(
              (scheme) =>
                [
                  String(scheme.schemeId),
                  {
                    value: String(scheme.schemeId),
                    label: scheme.schemeCode
                      ? `${scheme.schemeCode} · ${scheme.schemeName}`
                      : scheme.schemeName,
                  },
                ] as const,
            ),
        ),
    ).values(),
  );

  const set = (key: keyof TermEntry, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const clear = () => {
    saveTermDefaults(null);
    maturityDateEdited.current = false;
    maturityAmountEdited.current = false;
    setForm({
      ...initialTermEntry,
      date: defaultOpeningDate,
      asOnDate: defaultOpeningDate,
      member: "",
      name: "",
      account: "",
      amount: "",
      openingBalance: "",
      rate: "",
      tenure: "",
      tenureUnit: "",
      slabId: "",
      maturity: "",
      maturityAmount: "",
      paidUpTo: "",
      remarks: "",
    });
    setError("");
    setNotice("");
  };

  const today = new Date();
  const todayYmd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;

    if (form.account.trim().length > 15) {
      setError(tCommon("accountRefMaxError"));
      return;
    }
    if (!form.customerId) {
      setError(t("selectMemberError"));
      return;
    }
    if (catalogStatus !== "ready" || !form.productId || !form.schemeId) {
      setError(t("selectProductSchemeError"));
      return;
    }
    const productValid = productOptions.some(
      (product) => product.value === form.productId && !product.disabled,
    );
    const schemeValid = schemeOptions.some((scheme) => scheme.value === form.schemeId);
    if (!productValid || !schemeValid) {
      setError(t("unavailableProductSchemeError"));
      return;
    }
    if (!defaultOpeningDate) {
      setError(tCommon("activeFinYearMissing"));
      return;
    }
    if (!balanceAsOnDate || balanceAsOnDate > defaultOpeningDate || balanceAsOnDate > todayYmd) {
      setError(tCommon("balanceAsOnDateError"));
      return;
    }
    if (!form.date) {
      setError(t("openingDateRequiredError"));
      return;
    }
    if (form.date > balanceAsOnDate) {
      setError(tCommon("openingDateAfterBalanceError", { date: formatDateDMY(balanceAsOnDate) }));
      return;
    }

    const validNumber = (value: string) => /^\d+(?:\.\d+)?$/.test(value.trim());
    const validMoney = (value: string) => /^\d{1,8}(?:\.\d{1,2})?$/.test(value.trim());

    if (!validNumber(form.amount) || Number(form.amount) <= 0) {
      setError(t("installmentAmountError"));
      return;
    }
    if (!validMoney(form.openingBalance) || Number(form.openingBalance) < 0) {
      setError(t("openingBalanceRangeError"));
      return;
    }
    if (!/^\d+$/.test(form.tenure) || Number(form.tenure) <= 0) {
      setError(t("positiveTenureError"));
      return;
    }
    const unitCd = Number(form.tenureUnit);
    if (!termOptions.some((option) => option.optCode === unitCd)) {
      setError(t("validTenureUnitError"));
      return;
    }
    const termLimits: Record<number, number> = { 1: 120, 2: 17, 3: 120, 4: 50 };
    if (!termLimits[unitCd] || Number(form.tenure) > termLimits[unitCd]) {
      const unitLabel =
        termOptions.find((o) => o.optCode === unitCd)?.optDescription || t("unitsFallback");
      setError(t("tenureMaxError", { max: termLimits[unitCd] ?? 0, unit: unitLabel }));
      return;
    }
    if (Number(form.productId) === 2 && (unitCd === 1 || unitCd === 2)) {
      setError(t("rdTenureUnitError"));
      return;
    }
    const validRate = (v: string) => /^\d{1,3}(?:\.\d{1,2})?$/.test(v.trim()) && Number(v) <= 100;
    if (!validRate(form.rate)) {
      setError(t("rateRangeError"));
      return;
    }
    if (!form.payout || !payoutOptions.some((option) => String(option.optCode) === form.payout)) {
      setError(t("payoutRequiredError"));
      return;
    }
    if (!form.maturity || form.maturity <= form.date) {
      setError(t("maturityAfterOpeningError"));
      return;
    }
    if (!validMoney(form.maturityAmount) || Number(form.maturityAmount) <= 0) {
      setError(t("maturityAmountError"));
      return;
    }
    if (form.paidUpTo) {
      if (!paidUpToMin || form.paidUpTo < paidUpToMin) {
        setError(t("paidUpToAfterOpeningError"));
        return;
      }
      if (!defaultOpeningDate || form.paidUpTo > defaultOpeningDate) {
        setError(t("paidUpToAfterFyError"));
        return;
      }
      if (form.paidUpTo > form.maturity) {
        setError(t("paidUpToAfterMaturityError"));
        return;
      }
      if (form.paidUpTo > todayYmd) {
        setError(t("paidUpToFutureError"));
        return;
      }
    }
    if (
      form.maturityInstruction &&
      !maturityOptions.some((option) => String(option.optCode) === form.maturityInstruction)
    ) {
      setError(t("maturityInstructionInvalidError"));
      return;
    }

    setSaving(true);
    setError("");
    try {
      await saveDraft({
        ...(form.id ? { opening_id: Number(form.id) } : {}),
        deposit_type_cd: 2,
        cust_type_cd: 2,
        customer_id: form.customerId,
        scheme_id: Number(form.schemeId),
        prod_type_cd: Number(form.productId),
        op_mode_cd: 1,
        ref_ac_no: form.account.trim() || null,
        opening_date: form.date,
        as_on_date: balanceAsOnDate,
        opening_balance: form.openingBalance.trim(),
        tenure: Number(form.tenure),
        term_cd: unitCd,
        installment_amount: form.amount.trim(),
        intt_rate: form.rate.trim(),
        intt_payout_cd: Number(form.payout),
        matu_ins_cd: form.maturityInstruction ? Number(form.maturityInstruction) : null,
        maturity_date: form.maturity,
        maturity_amt: form.maturityAmount.trim(),
        paid_upto: form.paidUpTo || null,
        remarks: form.remarks.trim() || null,
      });
      const updated = Boolean(form.id);
      const defaults: TermDefaults = {
        productId: form.productId || "",
        schemeId: form.schemeId || "",
        maturityInstruction: form.maturityInstruction,
        remarks: form.remarks,
      };
      saveTermDefaults(defaults);
      const selectedGroup = groups.find(
        (group) =>
          String(group.prodTypeCd) === defaults.productId &&
          group.schemes.some((scheme) => String(scheme.schemeId) === defaults.schemeId),
      );
      const selectedScheme = selectedGroup?.schemes.find(
        (scheme) => String(scheme.schemeId) === defaults.schemeId,
      );
      maturityDateEdited.current = false;
      maturityAmountEdited.current = false;
      setForm({
        ...initialTermEntry,
        date: defaultOpeningDate,
        asOnDate: defaultOpeningDate,
        ...defaults,
        product: selectedGroup?.prodTypeDesc || "",
        scheme: selectedScheme?.schemeName || "",
        rate: selectedScheme?.roiPercent != null ? String(selectedScheme.roiPercent) : "",
        payout:
          selectedScheme?.inttPayoutCd != null &&
          payoutOptions.some((option) => option.optCode === selectedScheme.inttPayoutCd)
            ? String(selectedScheme.inttPayoutCd)
            : "",
      });
      setError("");
      setNotice(updated ? t("draftUpdated") : t("draftAdded"));
      setRevision((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : tCommon("saveError"));
    } finally {
      setSaving(false);
    }
  };

  function edit(row: OpeningDraft) {
    maturityDateEdited.current = true;
    maturityAmountEdited.current = true;
    const inputDate = openingDateToInput(row.opening_date);
    setForm({
      ...initialTermEntry,
      id: String(row.opening_id),
      customerId: row.customer_id ?? null,
      member: row.customer_code || (row.customer_id ? `#${row.customer_id}` : ""),
      name: row.customer_name || "",
      account: row.ref_ac_no || "",
      productId: row.prod_type_cd == null ? "" : String(row.prod_type_cd),
      product: row.prod_type_desc || "",
      schemeId: row.scheme_id == null ? "" : String(row.scheme_id),
      scheme: row.scheme_name || "",
      date: inputDate,
      asOnDate: openingDateToInput(row.as_on_date),
      openingBalance: row.opening_balance,
      amount: row.installment_amount || "",
      rate: row.intt_rate || "",
      tenure: row.tenure == null ? "" : String(row.tenure),
      tenureUnit: row.term_cd == null ? "" : String(row.term_cd),
      payout: row.intt_payout_cd == null ? "" : String(row.intt_payout_cd),
      maturityInstruction: row.matu_ins_cd == null ? "" : String(row.matu_ins_cd),
      maturity: openingDateToInput(row.maturity_date),
      maturityAmount: row.maturity_amt || "",
      paidUpTo: openingDateToInput(row.paid_upto),
      remarks: row.remarks || "",
    });
    setError("");
    setNotice("");
    setFormExpanded(true);
    formSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div hidden={!visible} className="space-y-5">
      <CollapsibleOpeningCard
        title={t("cardTitle")}
        panelId="opening-term-form-section"
        expanded={formExpanded}
        onToggle={() => setFormExpanded((value) => !value)}
        containerRef={formSectionRef}
      >
        <form ref={formRef} onSubmit={(event) => void save(event)} className="space-y-5">
          <div className="grid gap-4 xl:grid-cols-3">
            <section className="space-y-4 rounded-xl border border-border p-4" aria-labelledby="term-basic">
              <h3 id="term-basic" className="text-sm font-semibold text-foreground">
                {tCommon("basicDetails")}
              </h3>
              <OpeningCustomerSearchField
                label={tFields("customerNo")}
                type={2}
                value={form.member}
                onInputChange={(member) =>
                  setForm((current) => ({ ...current, member, customerId: null, name: "" }))
                }
                onSelect={(item) =>
                  setForm((current) => ({
                    ...current,
                    customerId: item.customer_id,
                    member: item.ref_code?.trim() || item.customer_code || `#${item.customer_id}`,
                    name: item.customer_name,
                  }))
                }
              />
              <TextField label={tFields("customerName")} value={form.name} readOnly />
              <TextField
                label={tFields("accountRef")}
                value={form.account}
                onChange={(v) => set("account", v)}
                maxLength={15}
                hint={tFields("accountRefLegacyHint")}
              />
              <SelectField
                label={t("depositProduct")}
                value={form.productId ?? ""}
                onChange={(value) =>
                  setForm((current) => ({
                    ...current,
                    productId: value,
                    product: productOptions.find((product) => product.value === value)?.label ?? "",
                    schemeId: "",
                    scheme: "",
                    tenureUnit: "",
                    tenureUnitLabel: "",
                    slabId: "",
                    rate: "",
                    payout: "",
                    tenure: "",
                    maturity: "",
                    maturityAmount: "",
                  }))
                }
                options={productOptions}
                placeholder={catalogStatus === "ready" ? t("selectProduct") : t("loadingProducts")}
                emptyMessage={t("noProducts")}
                hint={
                  productOptions.some((product) => product.disabled)
                    ? t("productNoActiveScheme")
                    : undefined
                }
                disabled={catalogStatus !== "ready"}
                searchable
                required
              />
              <SelectField
                label={t("scheme")}
                value={form.schemeId ?? ""}
                onChange={(value) => {
                  const selectedScheme = groups
                    .filter((group) => String(group.prodTypeCd) === form.productId)
                    .flatMap((group) => group.schemes)
                    .find((scheme) => String(scheme.schemeId) === value && scheme.isActive !== false);
                  setForm((current) => ({
                    ...current,
                    schemeId: value,
                    scheme: selectedScheme?.schemeName || "",
                    tenureUnit: "",
                    tenureUnitLabel: "",
                    slabId: "",
                    rate: selectedScheme?.roiPercent != null ? String(selectedScheme.roiPercent) : "",
                    payout:
                      selectedScheme?.inttPayoutCd != null ? String(selectedScheme.inttPayoutCd) : "",
                    tenure: "",
                    maturity: "",
                    maturityAmount: "",
                  }));
                }}
                options={schemeOptions}
                placeholder={form.productId ? t("selectScheme") : t("selectProductFirst")}
                emptyMessage={t("noSchemesForProduct")}
                disabled={catalogStatus !== "ready" || !form.productId}
                searchable
                required
              />
              {catalogStatus === "error" && (
                <p role="alert" className="text-sm text-rose-600">
                  {t("catalogLoadError")}{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => {
                      setCatalogStatus("loading");
                      setReload((current) => current + 1);
                    }}
                  >
                    {tAct("tryAgain")}
                  </button>
                </p>
              )}
              <DateField
                label={tFields("openingDate")}
                value={form.date}
                onChange={(v) => set("date", v)}
                max={balanceAsOnDate || defaultOpeningDate || undefined}
                disabled={!defaultOpeningDate}
                hint={
                  balanceAsOnDate
                    ? tFields("onOrBeforeDate", { date: formatDateDMY(balanceAsOnDate) })
                    : undefined
                }
                required
              />
            </section>
            <section className="space-y-4 rounded-xl border border-border p-4" aria-labelledby="term-deposit">
              <h3 id="term-deposit" className="text-sm font-semibold text-foreground">
                {t("depositDetails")}
              </h3>
              <TextField
                label={t("installmentDepositAmount")}
                value={form.amount}
                onChange={(v) => set("amount", v)}
                inputMode="decimal"
                required
              />
              <TextField
                label={tFields("openingBalance")}
                value={form.openingBalance}
                onChange={(v) => set("openingBalance", v)}
                inputMode="decimal"
                required
              />
              <DateField
                label={tFields("balanceAsOnDate")}
                value={balanceAsOnDate}
                onChange={(v) => set("asOnDate", v)}
                min={form.date || undefined}
                max={
                  defaultOpeningDate && defaultOpeningDate < todayYmd ? defaultOpeningDate : todayYmd
                }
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
                  {tFields("resetToDate", { date: formatDateDMY(defaultOpeningDate) })}
                </Button>
              ) : null}
              <TenureSlabs
                key={form.schemeId || "none"}
                schemeId={form.schemeId}
                prodTypeCd={form.productId ? Number(form.productId) : undefined}
                value={form.tenure}
                unit={form.tenureUnit}
                unitCatalog={termOptions}
                slabId={form.slabId}
                onChange={(v) => set("tenure", v)}
                onUnitChange={(unit, label) =>
                  setForm((current) => ({
                    ...current,
                    tenureUnit: unit,
                    tenureUnitLabel: label,
                    slabId: "",
                    rate: current.slabId ? "" : current.rate,
                  }))
                }
                onSlabSelect={(slab) =>
                  setForm((current) => ({
                    ...current,
                    tenureUnit: String(slab.termCd),
                    tenureUnitLabel: slab.termDesc || `Term ${slab.termCd}`,
                    slabId: String(slab.id),
                    rate: String(slab.roi),
                  }))
                }
              />
              <TextField
                label={t("interestRatePa")}
                value={form.rate}
                onChange={(v) => set("rate", v)}
                inputMode="decimal"
                required
              />
              <SelectField
                label={t("interestPayout")}
                value={form.payout}
                onChange={(v) => set("payout", v)}
                options={payoutOptions.map((option) => ({
                  value: String(option.optCode),
                  label: option.optDescription,
                }))}
                placeholder={
                  maturityStatus === "loading" ? t("payoutLoading") : t("payoutPlaceholder")
                }
                disabled={maturityStatus !== "ready"}
                required
              />
            </section>
            <section className="space-y-4 rounded-xl border border-border p-4" aria-labelledby="term-maturity">
              <h3 id="term-maturity" className="text-sm font-semibold text-foreground">
                {t("maturityDetails")}
              </h3>
              <DateField
                label={t("maturityDate")}
                value={form.maturity}
                onChange={(v) => {
                  maturityDateEdited.current = true;
                  set("maturity", v);
                }}
                min={form.date || undefined}
                required
              />
              <TextField
                label={t("maturityAmount")}
                value={form.maturityAmount}
                onChange={(v) => {
                  maturityAmountEdited.current = true;
                  set("maturityAmount", v);
                }}
                inputMode="decimal"
                required
                hint={t("maturityAmountHint")}
              />
              <DateField
                label={t("interestPaidUpTo")}
                value={form.paidUpTo}
                onChange={(v) => set("paidUpTo", v)}
                min={paidUpToMin || undefined}
                max={[defaultOpeningDate, form.maturity, todayYmd].filter(Boolean).sort()[0] || undefined}
                disabled={!paidUpToMin || !defaultOpeningDate}
                hint={
                  defaultOpeningDate
                    ? t("paidUpToHint", { date: formatDateDMY(defaultOpeningDate) })
                    : t("paidUpToNeedFyAndDate")
                }
              />
              <SelectField
                label={t("maturityInstruction")}
                value={form.maturityInstruction}
                onChange={(v) => set("maturityInstruction", v)}
                options={maturityOptions.map((option) => ({
                  value: String(option.optCode),
                  label: option.optDescription,
                }))}
                placeholder={
                  maturityStatus === "loading"
                    ? t("maturityInstructionLoading")
                    : t("maturityInstructionPlaceholder")
                }
                emptyMessage={t("maturityInstructionEmpty")}
                disabled={maturityStatus !== "ready"}
              />
              {form.maturityInstruction === "4" && (
                <p className="text-xs text-muted">{t("maturitySavingsHint")}</p>
              )}
              {maturityStatus === "error" && (
                <p role="alert" className="text-sm text-rose-600">
                  {t("payoutMaturityLoadError")}{" "}
                  <button
                    type="button"
                    className="underline"
                    onClick={() => {
                      setMaturityStatus("loading");
                      setMaturityReload((current) => current + 1);
                    }}
                  >
                    {tAct("tryAgain")}
                  </button>
                </p>
              )}
              <TextField
                label={tFields("remarks")}
                value={form.remarks}
                onChange={(v) => set("remarks", v)}
                maxLength={100}
              />
            </section>
          </div>
          <BatchFormActions editing={Boolean(form.id)} clear={clear} busy={saving} />
        </form>
      </CollapsibleOpeningCard>
      <PageToast message={error} tone="error" />
      <PageToast message={notice} />
      {visible && <OpeningDraftTable type={2} revision={revision} onEdit={edit} />}
    </div>
  );
}
