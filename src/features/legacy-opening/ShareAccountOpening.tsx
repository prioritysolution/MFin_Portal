"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { DateField, TextField } from "@/components/ui/Form";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { BatchFormActions } from "./BatchFormActions";
import { CollapsibleOpeningCard } from "./CollapsibleOpeningCard";
import { OpeningCustomerSearchField } from "@/features/lookups";
import { OpeningDraftTable } from "./OpeningDraftTable";
import { initialShareEntry, shareAmountPaise, type ShareEntry } from "./share.form";
import { saveDraft } from "./services/opening-deposit-client";
import { openingDateBeforeFinancialYear, openingDateToInput } from "./services/opening-date";
import type { OpeningDraft } from "./services/opening-deposit.schemas";
import type { FinYear } from "@/features/master/fin-year";
import { formatDateDMY } from "@/lib/date-format";
import { getStoredAuthUser } from "@/features/auth/utils/auth-user-storage";

type ShareDefaults = Pick<ShareEntry, "faceValue" | "remarks">;

function shareDefaultsStorageKey() {
  const user = getStoredAuthUser();
  return user ? `mfin.opening.share.defaults.v1.${user.orgId}.${user.userId}` : null;
}

function saveShareDefaults(defaults: ShareDefaults | null) {
  try {
    const key = shareDefaultsStorageKey();
    if (!key) return;
    if (defaults) window.sessionStorage.setItem(key, JSON.stringify(defaults));
    else window.sessionStorage.removeItem(key);
  } catch {
    /* The form remains usable when browser storage is unavailable. */
  }
}

export function ShareAccountOpening({
  visible,
  selectedFinYear,
}: {
  visible: boolean;
  selectedFinYear?: FinYear;
}) {
  const t = useTranslations("legacyOpening.share");
  const tFields = useTranslations("legacyOpening.fields");
  const tCommon = useTranslations("legacyOpening.common");

  const [form, setForm] = useState<ShareEntry>(() => ({
    ...initialShareEntry,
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
      const key = shareDefaultsStorageKey();
      if (!key) return;
      const saved: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? "null");
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) return;
      const values = saved as Record<string, unknown>;
      const faceValue =
        typeof values.faceValue === "string" &&
        shareAmountPaise("1", values.faceValue.trim()) !== null
          ? values.faceValue
          : "";
      const remarks =
        typeof values.remarks === "string" && values.remarks.length <= 100
          ? values.remarks
          : tCommon("defaultRemark");
      setForm((current) =>
        current.id || current.customerId || current.member || current.faceValue
          ? current
          : { ...current, faceValue, remarks },
      );
    } catch {
      /* Ignore unavailable or invalid session data. */
    }
  }, [visible, defaultOpeningDate, tCommon]);

  const set = (key: keyof ShareEntry, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const clear = () => {
    saveShareDefaults(null);
    setForm({ ...initialShareEntry, date: defaultOpeningDate, remarks: "" });
    setError("");
    setNotice("");
  };

  const amountPaise = shareAmountPaise(form.shares, form.faceValue.trim());

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;
    if (!form.customerId || form.account.trim().length > 15 || !form.date) {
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
    if (amountPaise == null) {
      setError(t("validationSharesAmount"));
      return;
    }
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await saveDraft({
        ...(form.id ? { opening_id: Number(form.id) } : {}),
        deposit_type_cd: 3,
        cust_type_cd: 2,
        customer_id: form.customerId,
        op_mode_cd: 1,
        ref_ac_no: form.account.trim() || null,
        opening_date: form.date,
        no_of_shares: Number(form.shares),
        face_value: form.faceValue.trim(),
        remarks: form.remarks.trim() || null,
      });
      const updated = Boolean(form.id);
      const defaults: ShareDefaults = { faceValue: form.faceValue, remarks: form.remarks };
      saveShareDefaults(defaults);
      setForm({ ...initialShareEntry, date: defaultOpeningDate, ...defaults });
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
      shares: row.no_of_shares == null ? "" : String(row.no_of_shares),
      faceValue: row.face_value ?? "",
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
        panelId="opening-share-form-section"
        expanded={formExpanded}
        onToggle={() => setFormExpanded((value) => !value)}
        containerRef={formSectionRef}
      >
        <form ref={formRef} onSubmit={(event) => void save(event)} className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            <section className="space-y-4 rounded-xl border border-border p-4" aria-labelledby="share-basic">
              <h3 id="share-basic" className="text-sm font-semibold text-foreground">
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
            <section className="space-y-4 rounded-xl border border-border p-4" aria-labelledby="share-details">
              <h3 id="share-details" className="text-sm font-semibold text-foreground">
                {t("shareDetails")}
              </h3>
              <TextField
                label={t("sharesCount")}
                value={form.shares}
                onChange={(v) => set("shares", v)}
                inputMode="numeric"
                maxLength={8}
                required
              />
              <TextField
                label={t("faceValue")}
                value={form.faceValue}
                onChange={(v) => set("faceValue", v)}
                inputMode="decimal"
                required
              />
              <TextField
                label={t("shareAmount")}
                value={
                  amountPaise == null
                    ? ""
                    : new Intl.NumberFormat("en-IN", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      }).format(amountPaise / 100)
                }
                readOnly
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
      {visible && <OpeningDraftTable type={3} revision={revision} onEdit={edit} />}
    </div>
  );
}
