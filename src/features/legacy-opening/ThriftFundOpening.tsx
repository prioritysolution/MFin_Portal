"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { DateField, TextField } from "@/components/ui/Form";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { BatchFormActions } from "./BatchFormActions";
import { CollapsibleOpeningCard } from "./CollapsibleOpeningCard";
import { OpeningCustomerSearchField } from "@/features/lookups";
import { OpeningDraftTable } from "./OpeningDraftTable";
import { initialThriftEntry, type ThriftEntry } from "./other-accounts.form";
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

function todayLocal() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

const moneyPattern = /^\d{1,8}(?:\.\d{1,2})?$/;
const ratePattern = /^\d{1,3}(?:\.\d{1,2})?$/;
type ThriftDefaults = Pick<ThriftEntry, "installment" | "rate" | "remarks">;

function thriftDefaultsStorageKey() {
  const user = getStoredAuthUser();
  return user ? `mfin.opening.thrift.defaults.v1.${user.orgId}.${user.userId}` : null;
}

function saveThriftDefaults(defaults: ThriftDefaults | null) {
  try {
    const key = thriftDefaultsStorageKey();
    if (!key) return;
    if (defaults) window.sessionStorage.setItem(key, JSON.stringify(defaults));
    else window.sessionStorage.removeItem(key);
  } catch {
    /* The form remains usable when browser storage is unavailable. */
  }
}

export function ThriftFundOpening({
  visible,
  selectedFinYear,
}: {
  visible: boolean;
  selectedFinYear?: FinYear;
}) {
  const t = useTranslations("legacyOpening.tf");
  const tFields = useTranslations("legacyOpening.fields");
  const tCommon = useTranslations("legacyOpening.common");

  const [form, setForm] = useState<ThriftEntry>(() => ({
    ...initialThriftEntry,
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
      const key = thriftDefaultsStorageKey();
      if (!key) return;
      const saved: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? "null");
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) return;
      const values = saved as Record<string, unknown>;
      const installment =
        typeof values.installment === "string" &&
        moneyPattern.test(values.installment) &&
        Number(values.installment) > 0
          ? values.installment
          : "";
      const rate =
        typeof values.rate === "string" &&
        ratePattern.test(values.rate) &&
        Number(values.rate) <= 100
          ? values.rate
          : "";
      const remarks =
        typeof values.remarks === "string" && values.remarks.length <= 100
          ? values.remarks
          : tCommon("defaultRemark");
      setForm((current) =>
        current.id || current.customerId || current.member || current.installment || current.rate
          ? current
          : { ...current, installment, rate, remarks },
      );
    } catch {
      /* Ignore unavailable or invalid session data. */
    }
  }, [visible, defaultOpeningDate, tCommon]);

  const set = (key: keyof ThriftEntry, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const clear = () => {
    saveThriftDefaults(null);
    setForm({ ...initialThriftEntry, date: defaultOpeningDate, remarks: "" });
    setError("");
    setNotice("");
  };

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (!form.customerId || form.account.trim().length > 15 || !form.date || form.date > todayLocal()) {
      setError(t("validationCustomerDate"));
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
      !moneyPattern.test(form.installment.trim()) ||
      Number(form.installment) <= 0 ||
      !moneyPattern.test(form.balance.trim())
    ) {
      setError(t("validationInstallmentBalance"));
      return;
    }
    if (!ratePattern.test(form.rate.trim()) || Number(form.rate) > 100) {
      setError(t("validationRateRange"));
      return;
    }
    if (
      form.last &&
      (!paidUpToMin || !defaultOpeningDate || form.last < paidUpToMin || form.last > paidUpToMax)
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
        deposit_type_cd: 5,
        cust_type_cd: 2,
        customer_id: form.customerId,
        op_mode_cd: 1,
        ref_ac_no: form.account.trim() || null,
        opening_date: form.date,
        installment_amount: form.installment.trim(),
        intt_rate: form.rate.trim(),
        paid_upto: form.last || null,
        opening_balance: form.balance.trim(),
        remarks: form.remarks.trim() || null,
      });
      const updated = Boolean(form.id);
      const defaults: ThriftDefaults = {
        installment: form.installment,
        rate: form.rate,
        remarks: form.remarks,
      };
      saveThriftDefaults(defaults);
      setForm({ ...initialThriftEntry, date: defaultOpeningDate, ...defaults });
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
      installment: row.installment_amount ?? "",
      rate: row.intt_rate ?? "",
      last: openingDateToInput(row.paid_upto),
      balance: row.opening_balance,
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
        panelId="opening-tf-form-section"
        expanded={formExpanded}
        onToggle={() => setFormExpanded((value) => !value)}
        containerRef={formSectionRef}
      >
        <form ref={formRef} onSubmit={(event) => void save(event)} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <section className="space-y-4 rounded-xl border border-border p-4" aria-labelledby="tf-basic">
              <h3 id="tf-basic" className="text-sm font-semibold text-foreground">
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
            <section className="space-y-4 rounded-xl border border-border p-4" aria-labelledby="tf-details">
              <h3 id="tf-details" className="text-sm font-semibold text-foreground">
                {t("tfDetails")}
              </h3>
              <TextField
                label={t("monthlyInstallment")}
                value={form.installment}
                onChange={(v) => set("installment", v)}
                inputMode="decimal"
                required
              />
              <TextField
                label={t("interestRatePa")}
                value={form.rate}
                onChange={(v) => set("rate", v)}
                inputMode="decimal"
                required
              />
              <DateField
                label={t("lastInstallmentPaidUpTo")}
                value={form.last}
                onChange={(v) => set("last", v)}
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
      {visible && <OpeningDraftTable type={5} revision={revision} onEdit={edit} />}
    </div>
  );
}
