"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { DateField, TextField } from "@/components/ui/Form";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { BatchFormActions } from "./BatchFormActions";
import { CollapsibleOpeningCard } from "./CollapsibleOpeningCard";
import { OpeningCustomerSearchField } from "@/features/lookups";
import { OpeningDraftTable } from "./OpeningDraftTable";
import { initialGeneralFundEntry, type GeneralFundEntry } from "./general-fund.form";
import { saveDraft } from "./services/opening-deposit-client";
import {
  dayAfterOpeningDate,
  openingDateBeforeFinancialYear,
  openingDateToInput,
} from "./services/opening-date";
import type { OpeningDraft } from "./services/opening-deposit.schemas";
import type { FinYear } from "@/features/master/fin-year";
import { formatDateDMY } from "@/lib/date-format";
import { getStoredAuthUser } from "@/features/auth/utils/auth-user-storage";

type GeneralFundDefaults = Pick<GeneralFundEntry, "rate" | "remarks">;

function generalFundDefaultsStorageKey() {
  const user = getStoredAuthUser();
  return user ? `mfin.opening.general-fund.defaults.v1.${user.orgId}.${user.userId}` : null;
}

function saveGeneralFundDefaults(defaults: GeneralFundDefaults | null) {
  try {
    const key = generalFundDefaultsStorageKey();
    if (!key) return;
    if (defaults) window.sessionStorage.setItem(key, JSON.stringify(defaults));
    else window.sessionStorage.removeItem(key);
  } catch {
    /* The form remains usable when browser storage is unavailable. */
  }
}

function todayLocal() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function GeneralFundOpening({
  visible,
  selectedFinYear,
}: {
  visible: boolean;
  selectedFinYear?: FinYear;
}) {
  const t = useTranslations("legacyOpening.gf");
  const tFields = useTranslations("legacyOpening.fields");
  const tCommon = useTranslations("legacyOpening.common");

  const [form, setForm] = useState<GeneralFundEntry>(() => ({
    ...initialGeneralFundEntry,
    remarks: tCommon("defaultRemark"),
  }));
  const [revision, setRevision] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useToastText();
  const [notice, setNotice] = useToastText();
  const formRef = useRef<HTMLFormElement>(null);
  const formSectionRef = useRef<HTMLDivElement>(null);
  const [formExpanded, setFormExpanded] = useState(false);
  const defaultOpeningDate = openingDateBeforeFinancialYear(selectedFinYear?.startDate);
  const paidUpToMin = dayAfterOpeningDate(form.date);
  const paidUpToMax =
    defaultOpeningDate && defaultOpeningDate < todayLocal() ? defaultOpeningDate : todayLocal();
  const defaultDateApplied = useRef(false);
  const restoredDefaults = useRef(false);

  useEffect(() => {
    if (!defaultOpeningDate || defaultDateApplied.current) return;
    defaultDateApplied.current = true;
    setForm((current) =>
      current.date || current.id ? current : { ...current, date: defaultOpeningDate },
    );
  }, [defaultOpeningDate]);

  useEffect(() => {
    if (!visible || !defaultOpeningDate || restoredDefaults.current) return;
    restoredDefaults.current = true;
    try {
      const key = generalFundDefaultsStorageKey();
      if (!key) return;
      const saved: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? "null");
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) return;
      const values = saved as Record<string, unknown>;
      const rate =
        typeof values.rate === "string" &&
        (!values.rate || (/^\d{1,3}(?:\.\d{1,2})?$/.test(values.rate) && Number(values.rate) <= 100))
          ? values.rate
          : "";
      const remarks =
        typeof values.remarks === "string" && values.remarks.length <= 100
          ? values.remarks
          : tCommon("defaultRemark");
      setForm((current) =>
        current.id || current.customerId || current.member || current.rate
          ? current
          : { ...current, rate, remarks },
      );
    } catch {
      /* Ignore unavailable or invalid session data. */
    }
  }, [visible, defaultOpeningDate, tCommon]);

  const set = (key: keyof GeneralFundEntry, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const clear = () => {
    saveGeneralFundDefaults(null);
    setForm({ ...initialGeneralFundEntry, date: defaultOpeningDate, remarks: "" });
    setError("");
    setNotice("");
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (
      !form.customerId ||
      form.account.trim().length > 15 ||
      !form.date ||
      !/^\d{1,8}(?:\.\d{1,2})?$/.test(form.balance.trim())
    ) {
      setError(t("validationCustomerDateBalance"));
      return;
    }
    if (!defaultOpeningDate) {
      setError(tCommon("activeFinYearMissing"));
      return;
    }
    if (form.date > defaultOpeningDate) {
      setError(tCommon("openingDateAfterBalanceError", { date: formatDateDMY(defaultOpeningDate) }));
      return;
    }
    if (
      form.rate.trim() &&
      (!/^\d{1,3}(?:\.\d{1,2})?$/.test(form.rate.trim()) || Number(form.rate) > 100)
    ) {
      setError(t("validationRateRange"));
      return;
    }
    if (
      form.interestPaidUntil &&
      (!paidUpToMin ||
        !defaultOpeningDate ||
        form.interestPaidUntil < paidUpToMin ||
        form.interestPaidUntil > paidUpToMax)
    ) {
      setError(t("validationPaidUpTo"));
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await saveDraft({
        ...(form.id ? { opening_id: Number(form.id) } : {}),
        deposit_type_cd: 4,
        cust_type_cd: 2,
        customer_id: form.customerId,
        op_mode_cd: 1,
        ref_ac_no: form.account.trim() || null,
        opening_date: form.date,
        opening_balance: form.balance.trim(),
        intt_rate: form.rate.trim() || null,
        paid_upto: form.interestPaidUntil || null,
        remarks: form.remarks.trim() || null,
      });
      const updated = Boolean(form.id);
      const defaults: GeneralFundDefaults = { rate: form.rate, remarks: form.remarks };
      saveGeneralFundDefaults(defaults);
      setForm({ ...initialGeneralFundEntry, date: defaultOpeningDate, ...defaults });
      setError("");
      setNotice(updated ? tCommon("draftUpdated") : tCommon("draftAdded"));
      setRevision((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("saveError"));
    } finally {
      setSaving(false);
    }
  };

  const edit = (row: OpeningDraft) => {
    const inputDate = openingDateToInput(row.opening_date);
    setForm({
      id: String(row.opening_id),
      customerId: row.customer_id ?? null,
      member: row.customer_code || (row.customer_id ? `#${row.customer_id}` : ""),
      name: row.customer_name || "",
      account: row.ref_ac_no || "",
      finYearId: selectedFinYear ? String(selectedFinYear.yearId) : "",
      date: inputDate,
      balance: row.opening_balance,
      rate: row.intt_rate ?? "",
      interestPaidUntil: openingDateToInput(row.paid_upto),
      remarks: row.remarks || "",
    });
    setError("");
    setNotice("");
    setFormExpanded(true);
    formSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  return (
    <div hidden={!visible} className="space-y-5">
      <CollapsibleOpeningCard
        title={t("cardTitle")}
        panelId="opening-gf-form-section"
        expanded={formExpanded}
        onToggle={() => setFormExpanded((value) => !value)}
        containerRef={formSectionRef}
      >
        <form ref={formRef} onSubmit={(event) => void save(event)} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <section className="space-y-4 rounded-xl border border-border p-4" aria-labelledby="gf-basic">
              <h3 id="gf-basic" className="text-sm font-semibold text-foreground">
                {tCommon("basicDetails")}
              </h3>
              <OpeningCustomerSearchField
                label={tFields("customerNo")}
                type={2}
                value={form.member}
                onInputChange={(member) =>
                  setForm((current) => ({ ...current, member, customerId: null, name: "" }))
                }
                onSelect={(customer) =>
                  setForm((current) => ({
                    ...current,
                    customerId: customer.customer_id,
                    member:
                      customer.ref_code?.trim() ||
                      customer.customer_code ||
                      `#${customer.customer_id}`,
                    name: customer.customer_name,
                  }))
                }
              />
              <TextField label={tFields("customerName")} value={form.name} readOnly required />
              <TextField
                label={tFields("accountRef")}
                value={form.account}
                onChange={(v) => set("account", v)}
                maxLength={15}
                hint={tFields("accountRefHint")}
              />
              <DateField
                label={tFields("openingDate")}
                value={form.date}
                onChange={(v) => set("date", v)}
                max={defaultOpeningDate || undefined}
                disabled={!defaultOpeningDate}
                hint={
                  defaultOpeningDate
                    ? tFields("onOrBeforeDate", { date: formatDateDMY(defaultOpeningDate) })
                    : undefined
                }
                required
              />
              <TextField
                label={tFields("remarks")}
                value={form.remarks}
                onChange={(v) => set("remarks", v)}
                maxLength={100}
              />
            </section>
            <section className="space-y-4 rounded-xl border border-border p-4" aria-labelledby="gf-details">
              <h3 id="gf-details" className="text-sm font-semibold text-foreground">
                {t("gfDetails")}
              </h3>
              <TextField
                label={t("interestRatePa")}
                value={form.rate}
                onChange={(v) => set("rate", v)}
                inputMode="decimal"
              />
              <DateField
                label={t("lastInterestPaidUpTo")}
                value={form.interestPaidUntil}
                onChange={(v) => set("interestPaidUntil", v)}
                min={paidUpToMin || undefined}
                max={defaultOpeningDate ? paidUpToMax : undefined}
                disabled={!paidUpToMin || !defaultOpeningDate}
                hint={
                  defaultOpeningDate
                    ? t("paidUpToHint", { date: formatDateDMY(paidUpToMax) })
                    : t("paidUpToNeedFyAndDate")
                }
              />
              <TextField
                label={tFields("openingBalance")}
                value={form.balance}
                onChange={(v) => set("balance", v)}
                inputMode="decimal"
                required
              />
              <TextField
                label={tFields("balanceAsOnDate")}
                value={defaultOpeningDate ? formatDateDMY(defaultOpeningDate) : ""}
                readOnly
              />
            </section>
          </div>
          <BatchFormActions editing={Boolean(form.id)} clear={clear} busy={saving} />
        </form>
      </CollapsibleOpeningCard>
      <PageToast message={error} tone="error" />
      <PageToast message={notice} />
      {visible && <OpeningDraftTable type={4} revision={revision} onEdit={edit} />}
    </div>
  );
}
