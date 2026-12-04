"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Check, FileDown, Pencil, Trash2 } from "lucide-react";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DateField, SelectField, TextField } from "@/components/ui/Form";
import { Select } from "@/components/ui/Select";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { fetchApplOptionsBatch, type ApplOption } from "@/features/master/appl-options";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import type { Branch } from "@/features/master/branch/types/branch.types";
import { fetchLoanSchemeSetups, type LoanSchemeSetup } from "@/features/master/loan-schemes";
import { OpeningCustomerField } from "./OpeningCustomerField";
import { OpeningCustomerType } from "./OpeningCustomerType";
import { BatchFormActions } from "./BatchFormActions";
import { LoanFinalizeModal } from "./LoanFinalizeModal";
import {
  deleteLoanDrafts,
  downloadLoanDrafts,
  fetchLoans,
  saveLoanDraft,
} from "./services/opening-loan-client";
import {
  loanInputSchema,
  type LoanDraft,
  type LoanFinalizeResult,
} from "./services/opening-loan.schemas";
import { openingDateToInput } from "./services/opening-date";
import type { FinYear } from "@/features/master/fin-year";
import { formatDateDMY } from "@/lib/date-format";
import { DEFAULT_OPENING_REMARK } from "./opening.constants";
import {
  CUST_TYPE_GROUP,
  CUST_TYPE_INDIVIDUAL,
  OPT_CUST_TYPE,
} from "@/features/deposits/savings/deposit-account.constants";
import { getStoredAuthUser } from "@/features/auth/utils/auth-user-storage";

type Form = {
  id: string;
  customerType: 1 | 2 | null;
  customerId: number | null;
  customerBranchId: number | null;
  member: string;
  name: string;
  guarantorId: number | null;
  guarantorCode: string;
  guarantorName: string;
  schemeId: string;
  account: string;
  applicationNo: string;
  sanction: string;
  disbursement: string;
  rate: string;
  repayType: string;
  schedule: string;
  tenure: string;
  unit: string;
  emi: string;
  disbDate: string;
  principal: string;
  interest: string;
  overdueInterest: string;
  paidUpTo: string;
  remarks: string;
};

const empty: Form = {
  id: "",
  customerType: CUST_TYPE_INDIVIDUAL,
  customerId: null,
  customerBranchId: null,
  member: "",
  name: "",
  guarantorId: null,
  guarantorCode: "",
  guarantorName: "",
  schemeId: "",
  account: "",
  applicationNo: "",
  sanction: "",
  disbursement: "",
  rate: "",
  repayType: "",
  schedule: "",
  tenure: "",
  unit: "",
  emi: "",
  disbDate: "",
  principal: "",
  interest: "",
  overdueInterest: "",
  paidUpTo: "",
  remarks: DEFAULT_OPENING_REMARK,
};

type LoanDefaults = Pick<
  Form,
  "schemeId" | "repayType" | "tenure" | "unit" | "remarks" | "rate" | "schedule"
>;

function loanDefaultsStorageKey() {
  const user = getStoredAuthUser();
  return user ? `mfin.opening.loan.defaults.v1.${user.orgId}.${user.userId}` : null;
}

function saveLoanDefaults(defaults: LoanDefaults | null) {
  try {
    const key = loanDefaultsStorageKey();
    if (!key) return;
    if (defaults) window.sessionStorage.setItem(key, JSON.stringify(defaults));
    else window.sessionStorage.removeItem(key);
  } catch {
    /* The form remains usable when browser storage is unavailable. */
  }
}

function todayLocal(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-xl border border-border p-4">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {children}
    </section>
  );
}

const optional = (s: string) => s.trim() || null;
const code = (s: string) => (s ? Number(s) : null);

const periodForOption = (label: string): "day" | "week" | "month" | "year" | null => {
  const normalized = label.trim().toLowerCase();
  if (["day", "days", "daily"].includes(normalized)) return "day";
  if (["week", "weeks", "weekly"].includes(normalized)) return "week";
  if (["month", "months", "monthly"].includes(normalized)) return "month";
  if (["year", "years", "yearly", "annual", "annually"].includes(normalized)) return "year";
  return null;
};

export function LoanAccountOpening({
  visible,
  selectedFinYear,
}: {
  visible: boolean;
  selectedFinYear?: FinYear;
}) {
  const [form, setForm] = useState<Form>(empty);
  const today = todayLocal();
  const disbIso = openingDateToInput(form.disbDate);
  const formRef = useRef<HTMLFormElement>(null);

  const [schemes, setSchemes] = useState<LoanSchemeSetup[]>([]);
  const [types, setTypes] = useState<ApplOption[]>([]);
  const [schedules, setSchedules] = useState<ApplOption[]>([]);
  const [units, setUnits] = useState<ApplOption[]>([]);
  const [customerTypes, setCustomerTypes] = useState<ApplOption[]>([]);
  const [optionStatus, setOptionStatus] = useState<"loading" | "ready" | "error">("loading");
  const [optionReload, setOptionReload] = useState(0);

  const [canFilterBranches, setCanFilterBranches] = useState(false);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchFilter, setBranchFilter] = useState("");
  const activeBranchId = branchFilter ? Number(branchFilter) : undefined;

  const [rows, setRows] = useState<LoanDraft[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [meta, setMeta] = useState<{
    total: number;
    last_page: number;
    total_outstanding?: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [listError, setListError] = useState("");
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<number[] | null>(null);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [error, setError] = useToastText();
  const [notice, setNotice] = useToastText();
  const restoredDefaults = useRef(false);

  useEffect(() => {
    if (!visible || branches.length > 0) return;
    const user = getStoredAuthUser();
    if (!user?.isHead && !user?.isAdmin) return;
    let cancelled = false;
    fetchBranchList({ page: 1, perPage: 200, isActive: 1 })
      .then((res) => {
        if (!cancelled) {
          setCanFilterBranches(true);
          setBranches(res.items);
        }
      })
      .catch(() => {
        /* Branch filter falls back silently if branch lookup fails. */
      });
    return () => {
      cancelled = true;
    };
  }, [visible, branches.length]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    async function load() {
      try {
        const options = await fetchApplOptionsBatch([18, 22, 7, OPT_CUST_TYPE]);
        const repay = options[18] ?? [],
          schedule = options[22] ?? [],
          term = options[7] ?? [],
          customerOptions = options[OPT_CUST_TYPE] ?? [];
        const all: LoanSchemeSetup[] = [];
        let current = 1;
        while (true) {
          const result = await fetchLoanSchemeSetups({ page: current, perPage: 200, isActive: 1 });
          all.push(...result.items.filter((item) => item.isActive));
          if (!result.meta && result.items.length === 200) {
            throw new Error("Loan scheme pagination is unavailable.");
          }
          if (!result.meta || current >= result.meta.lastPage || result.items.length === 0) break;
          current += 1;
        }
        if (!cancelled) {
          setSchemes(all);
          setTypes(repay.filter((v) => v.isActive));
          setSchedules(schedule.filter((v) => v.isActive));
          setUnits(term.filter((v) => v.isActive));
          setCustomerTypes(
            customerOptions.filter(
              (v) =>
                v.isActive &&
                (v.optCode === CUST_TYPE_GROUP || v.optCode === CUST_TYPE_INDIVIDUAL),
            ),
          );
          setOptionStatus("ready");
        }
      } catch {
        if (!cancelled) setOptionStatus("error");
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [visible, optionReload]);

  useEffect(() => {
    if (!visible || optionStatus !== "ready" || restoredDefaults.current) return;
    restoredDefaults.current = true;
    try {
      const key = loanDefaultsStorageKey();
      if (!key) return;
      const saved: unknown = JSON.parse(window.sessionStorage.getItem(key) ?? "null");
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) return;
      const values = saved as Record<string, unknown>;
      const stringValue = (name: string, max: number) =>
        typeof values[name] === "string" && values[name].length <= max ? values[name] : "";
      const schemeId = stringValue("schemeId", 20);
      if (!schemes.some((scheme) => String(scheme.id) === schemeId)) return;
      const repayType = stringValue("repayType", 20);
      const schedule = stringValue("schedule", 20);
      const unit = stringValue("unit", 20);
      const tenure = stringValue("tenure", 5);
      const rate = stringValue("rate", 6);
      const remarks = stringValue("remarks", 100);
      setForm((current) =>
        current.id || current.customerId || current.member || current.schemeId
          ? current
          : {
              ...current,
              schemeId,
              repayType: types.some((option) => String(option.optCode) === repayType)
                ? repayType
                : "",
              schedule: schedules.some((option) => String(option.optCode) === schedule)
                ? schedule
                : "",
              unit: units.some((option) => String(option.optCode) === unit) ? unit : "",
              tenure: /^\d{0,5}$/.test(tenure) ? tenure : "",
              rate: /^\d{1,3}(?:\.\d{1,2})?$/.test(rate) && Number(rate) <= 100 ? rate : "",
              remarks,
            },
      );
    } catch {
      /* Ignore unavailable or invalid session data. */
    }
  }, [visible, optionStatus, schemes, types, schedules, units]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setLoading(true);
    setListError("");
    fetchLoans(page, pageSize, activeBranchId)
      .then((result) => {
        if (!cancelled) {
          setRows(result.data);
          setMeta(result.meta);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setRows([]);
          setMeta(null);
          setListError(err instanceof Error ? err.message : "Could not load loan drafts.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [visible, page, pageSize, activeBranchId, reload]);

  const set = (key: keyof Form, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  function unitForSchedule(value: string, currentUnit: string) {
    const schedule = schedules.find((option) => String(option.optCode) === value);
    const period = schedule ? periodForOption(schedule.optDescription) : null;
    const matchingUnits = period
      ? units.filter((option) => periodForOption(option.optDescription) === period)
      : [];
    return period
      ? matchingUnits.length === 1
        ? String(matchingUnits[0]!.optCode)
        : ""
      : currentUnit;
  }

  function setSchedule(value: string) {
    setForm((current) => ({
      ...current,
      schedule: value,
      unit: unitForSchedule(value, current.unit),
    }));
  }

  function setScheme(value: string) {
    const scheme = schemes.find((item) => String(item.id) === value);
    if (!scheme) {
      setForm((current) => ({ ...current, schemeId: value }));
      return;
    }
    const schedule = schedules.some((option) => option.optCode === scheme.repayScheduleCd)
      ? String(scheme.repayScheduleCd)
      : "";
    setForm((current) => ({
      ...current,
      schemeId: value,
      rate: Number.isFinite(scheme.roiPercent) ? String(scheme.roiPercent) : "",
      schedule,
      unit: unitForSchedule(schedule, current.unit),
    }));
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setError("");
    const currentToday = todayLocal();

    if (form.disbDate && form.disbDate > currentToday) {
      setError("Disbursement date cannot be in the future.");
      return;
    }
    if (form.paidUpTo && form.paidUpTo > currentToday) {
      setError("Interest paid up to date cannot be in the future.");
      return;
    }
    if (form.paidUpTo && form.disbDate && form.paidUpTo < form.disbDate) {
      setError("Interest paid up to date cannot precede the disbursement date.");
      return;
    }
    if (form.customerType == null || !customerTypes.some((v) => v.optCode === form.customerType)) {
      setError("Select an available customer type and customer.");
      return;
    }
    if (
      optionStatus !== "ready" ||
      !schemes.some((v) => String(v.id) === form.schemeId) ||
      !types.some((v) => String(v.optCode) === form.repayType) ||
      (form.schedule && !schedules.some((v) => String(v.optCode) === form.schedule)) ||
      (form.unit && !units.some((v) => String(v.optCode) === form.unit))
    ) {
      setError("Select an active loan scheme and valid loan options.");
      return;
    }
    if (form.guarantorCode.trim() && form.guarantorId == null) {
      setError("Select a valid guarantor from search or clear the guarantor field.");
      return;
    }

    const input = loanInputSchema.safeParse({
      ...(form.id ? { opening_id: Number(form.id) } : {}),
      scheme_id: Number(form.schemeId),
      cust_type_cd: form.customerType,
      customer_id: form.customerId,
      guarantor_id: form.guarantorId,
      application_no: optional(form.applicationNo),
      ref_ac_no: form.account.trim() || null,
      sanc_amount: form.sanction,
      disb_date: optional(form.disbDate),
      loan_amount: form.disbursement,
      intt_rate: form.rate,
      repay_type_cd: Number(form.repayType),
      repay_schedule_cd: code(form.schedule),
      loan_duration: code(form.tenure),
      duration_cd: code(form.unit),
      emi_amount: optional(form.emi),
      opening_balance_prn: optional(form.principal),
      opening_balance_intt: optional(form.interest),
      opening_od_intt: optional(form.overdueInterest),
      intt_paid_upto: optional(form.paidUpTo),
      remarks: optional(form.remarks),
    });

    if (!input.success) {
      setError(input.error.issues[0]?.message || "Complete the loan details.");
      return;
    }

    setBusy(true);
    try {
      await saveLoanDraft(input.data);
      setNotice(form.id ? "Loan draft updated." : "Loan draft added.");
      const defaults: LoanDefaults = {
        schemeId: form.schemeId,
        repayType: form.repayType,
        tenure: form.tenure,
        unit: form.unit,
        remarks: form.remarks,
        rate: form.rate,
        schedule: form.schedule,
      };
      saveLoanDefaults(defaults);
      setForm({ ...empty, ...defaults });
      setSelected([]);
      setPage(1);
      setReload((v) => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save loan draft.");
    } finally {
      setBusy(false);
    }
  }

  function edit(row: LoanDraft) {
    setForm({
      id: String(row.opening_id),
      customerType: row.cust_type_cd ?? null,
      customerId: row.customer_id ?? null,
      customerBranchId: row.branch_id ?? null,
      member: row.customer_code || (row.customer_id ? `#${row.customer_id}` : ""),
      name: row.customer_name || "",
      guarantorId: row.guarantor_id ?? null,
      guarantorCode: row.guarantor_id != null ? `#${row.guarantor_id}` : "",
      guarantorName: "",
      schemeId: row.scheme_id ? String(row.scheme_id) : "",
      account: row.ref_ac_no || "",
      applicationNo: row.application_no || "",
      sanction: row.sanc_amount || "",
      disbursement: row.loan_amount || "",
      rate: row.intt_rate || "",
      repayType: row.repay_type_cd ? String(row.repay_type_cd) : "",
      schedule: row.repay_schedule_cd ? String(row.repay_schedule_cd) : "",
      tenure: row.loan_duration ? String(row.loan_duration) : "",
      unit: row.duration_cd ? String(row.duration_cd) : "",
      emi: row.emi_amount || "",
      disbDate: openingDateToInput(row.disb_date),
      principal: row.opening_balance_prn || "",
      interest: row.opening_balance_intt || "",
      overdueInterest: row.opening_od_intt || "",
      paidUpTo: openingDateToInput(row.intt_paid_upto),
      remarks: row.remarks || "",
    });
    setError("");
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function remove() {
    if (!pendingDelete || busy) return;
    setBusy(true);
    setError("");
    try {
      await deleteLoanDrafts(pendingDelete);
      setNotice("Loan drafts deleted.");
      setSelected([]);
      setPendingDelete(null);
      setPage(1);
      setReload((v) => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete loan drafts.");
      setPendingDelete(null);
    } finally {
      setBusy(false);
    }
  }

  function handleFinalized(result: LoanFinalizeResult) {
    setFinalizeOpen(false);
    const createdCount = result.items.filter((item) => !item.already_finalized).length;
    const alreadyCount = result.items.length - createdCount;
    setNotice(
      alreadyCount > 0
        ? `Finalized ${result.count} loan draft(s): ${createdCount} newly created, ${alreadyCount} already finalized.`
        : `Finalized ${result.count} loan draft(s) and created active loan accounts without GL vouchers.`,
    );
    setSelected([]);
    setPage(1);
    setReload((v) => v + 1);
  }

  const selectedDrafts = useMemo(
    () => rows.filter((row) => selected.includes(String(row.opening_id))),
    [rows, selected],
  );

  const columns: DataTableColumn<LoanDraft>[] = [
    {
      id: "account",
      header: "Account / App ref",
      cell: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{r.ref_ac_no || "—"}</p>
          {r.application_no ? (
            <p className="text-xs text-muted">{r.application_no}</p>
          ) : null}
        </div>
      ),
    },
    {
      id: "customer",
      header: "Customer",
      cell: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.customer_name || "—"}</p>
          <p className="text-xs text-muted">
            {[
              r.customer_code,
              r.cust_type_cd === 1 ? "Group" : r.cust_type_cd === 2 ? "Individual" : null,
              r.branch_name,
            ]
              .filter(Boolean)
              .join(" · ") || "—"}
          </p>
        </div>
      ),
    },
    {
      id: "scheme",
      header: "Loan scheme",
      cell: (r) => (
        <div>
          <p>{r.scheme_name || "—"}</p>
          {r.scheme_code ? <p className="text-xs text-muted">{r.scheme_code}</p> : null}
        </div>
      ),
    },
    {
      id: "disbDate",
      header: "Disb. date",
      cell: (r) => formatDateDMY(openingDateToInput(r.disb_date)) || "—",
    },
    {
      id: "sanction",
      header: "Sanction / Disb.",
      align: "end",
      cell: (r) => (
        <div>
          <p>{r.sanc_amount != null ? `₹ ${r.sanc_amount}` : "—"}</p>
          {r.loan_amount != null ? (
            <p className="text-xs text-muted">₹ {r.loan_amount}</p>
          ) : null}
        </div>
      ),
    },
    {
      id: "principal",
      header: "Principal",
      align: "end",
      cell: (r) => (r.opening_balance_prn != null ? `₹ ${r.opening_balance_prn}` : "—"),
    },
    {
      id: "interest",
      header: "Interest / OD",
      align: "end",
      cell: (r) => (
        <div>
          <p>{r.opening_balance_intt != null ? `₹ ${r.opening_balance_intt}` : "—"}</p>
          {r.opening_od_intt && Number(r.opening_od_intt) > 0 ? (
            <Badge tone="warning" caps={false} className="mt-0.5">
              OD ₹ {r.opening_od_intt}
            </Badge>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div hidden={!visible} className="space-y-5">
      <Card title="Account Opening Details (Loan Account)">
        <form ref={formRef} onSubmit={(event) => void save(event)} className="space-y-5">
          <div className="grid gap-4 xl:grid-cols-3">
            <Group title="Basic Details">
              <OpeningCustomerType
                name="loan-opening-customer-type"
                value={form.customerType == null ? "" : String(form.customerType)}
                options={customerTypes}
                status={optionStatus}
                onChange={(value) => {
                  const customerType =
                    value === CUST_TYPE_GROUP ? CUST_TYPE_GROUP : CUST_TYPE_INDIVIDUAL;
                  setForm((current) => ({
                    ...current,
                    customerType,
                    customerId: null,
                    customerBranchId: null,
                    member: "",
                    name: "",
                    account: "",
                  }));
                  setError("");
                }}
              />
              {form.customerType == null ? (
                <p role="status" className="text-sm text-amber-700">
                  Select the customer type and reselect the customer for this draft.
                </p>
              ) : (
                <OpeningCustomerField
                  label={form.customerType === CUST_TYPE_GROUP ? "Group no." : "Customer no."}
                  type={form.customerType}
                  value={form.member}
                  onInputChange={(member) =>
                    setForm((current) => ({
                      ...current,
                      member,
                      customerId: null,
                      customerBranchId: null,
                      name: "",
                    }))
                  }
                  onSelect={(v) =>
                    setForm((current) => ({
                      ...current,
                      customerId: v.customer_id,
                      customerBranchId: v.branch_id ?? null,
                      member: v.ref_code?.trim() || v.customer_code || `#${v.customer_id}`,
                      name: v.customer_name,
                    }))
                  }
                />
              )}
              <TextField
                label={form.customerType === CUST_TYPE_GROUP ? "Group name" : "Customer name"}
                value={form.name}
                readOnly
              />
              <TextField
                label="Account reference number"
                value={form.account}
                onChange={(v) => set("account", v)}
                maxLength={25}
              />
              <TextField
                label="Application number"
                value={form.applicationNo}
                onChange={(v) => set("applicationNo", v)}
                maxLength={255}
              />
              <SelectField
                label="Loan scheme"
                value={form.schemeId}
                onChange={setScheme}
                options={schemes.map((v) => ({
                  value: String(v.id),
                  label: v.schemeCode ? `${v.schemeCode} · ${v.schemeName}` : v.schemeName,
                }))}
                placeholder="Select loan scheme"
                disabled={optionStatus !== "ready"}
                required
              />
              <DateField
                label="Disbursement date"
                value={form.disbDate}
                onChange={(v) => set("disbDate", v)}
                max={today}
                hint={`On or before ${formatDateDMY(today)}. Required to finalize.`}
              />
            </Group>

            <Group title="Loan Details">
              <TextField
                label="Sanction amount"
                value={form.sanction}
                onChange={(v) => set("sanction", v)}
                inputMode="decimal"
                required
              />
              <TextField
                label="Disbursement amount"
                value={form.disbursement}
                onChange={(v) => set("disbursement", v)}
                inputMode="decimal"
                required
              />
              <TextField
                label="Rate of interest (ROI) %"
                value={form.rate}
                onChange={(v) => set("rate", v)}
                inputMode="decimal"
                required
              />
              <SelectField
                label="Repayment type"
                value={form.repayType}
                onChange={(v) => set("repayType", v)}
                options={types.map((v) => ({
                  value: String(v.optCode),
                  label: v.optDescription,
                }))}
                placeholder="Select repayment type"
                disabled={optionStatus !== "ready"}
                required
              />
              <SelectField
                label="Repayment schedule"
                value={form.schedule}
                onChange={setSchedule}
                options={schedules.map((v) => ({
                  value: String(v.optCode),
                  label: v.optDescription,
                }))}
                placeholder="Select repayment schedule"
                disabled={optionStatus !== "ready"}
              />
              <TextField
                label="Tenure"
                value={form.tenure}
                onChange={(v) => set("tenure", v)}
                inputMode="numeric"
                inputClassName="pe-32"
                trailing={
                  <Select
                    aria-label="Tenure unit"
                    value={form.unit}
                    onChange={(v) => set("unit", v)}
                    options={units.map((v) => ({
                      value: String(v.optCode),
                      label: v.optDescription,
                    }))}
                    placeholder="Unit"
                    disabled={optionStatus !== "ready"}
                    searchable={false}
                    clearable={false}
                    size="sm"
                    className="w-28 border-s border-border ps-1 [&_button[aria-haspopup=listbox]]:border-0 [&_button[aria-haspopup=listbox]]:shadow-none"
                  />
                }
              />
              <TextField
                label="EMI amount"
                value={form.emi}
                onChange={(v) => set("emi", v)}
                inputMode="decimal"
              />
            </Group>

            <Group title="Outstanding at Opening">
              <TextField
                label="Principal"
                value={form.principal}
                onChange={(v) => set("principal", v)}
                inputMode="decimal"
              />
              <TextField
                label="Interest"
                value={form.interest}
                onChange={(v) => set("interest", v)}
                inputMode="decimal"
              />
              <TextField
                label="Overdue interest (OD)"
                value={form.overdueInterest}
                onChange={(v) => set("overdueInterest", v)}
                inputMode="decimal"
                hint="Optional non-negative overdue interest balance."
              />
              <DateField
                label="Interest paid up to"
                value={form.paidUpTo}
                onChange={(v) => set("paidUpTo", v)}
                min={disbIso || undefined}
                max={today}
                hint={
                  disbIso
                    ? `Between ${formatDateDMY(disbIso)} and ${formatDateDMY(today)}.`
                    : `On or before ${formatDateDMY(today)}.`
                }
              />
              <div>
                <OpeningCustomerField
                  label="Guarantor (optional)"
                  type={2}
                  branchId={form.customerBranchId ?? undefined}
                  required={false}
                  value={form.guarantorCode}
                  onInputChange={(guarantorCode) =>
                    setForm((current) => ({
                      ...current,
                      guarantorCode,
                      guarantorId: null,
                      guarantorName: "",
                    }))
                  }
                  onSelect={(v) =>
                    setForm((current) => ({
                      ...current,
                      guarantorId: v.customer_id,
                      guarantorCode: v.ref_code?.trim() || v.customer_code || `#${v.customer_id}`,
                      guarantorName: v.customer_name,
                    }))
                  }
                />
                {form.guarantorName ? (
                  <p className="mt-1 text-xs text-slate-700">{form.guarantorName}</p>
                ) : null}
                {form.guarantorId != null ? (
                  <button
                    type="button"
                    className="mt-1 text-xs text-muted underline"
                    onClick={() =>
                      setForm((current) => ({
                        ...current,
                        guarantorId: null,
                        guarantorCode: "",
                        guarantorName: "",
                      }))
                    }
                  >
                    Clear guarantor
                  </button>
                ) : null}
              </div>
              <TextField
                label="Remarks"
                value={form.remarks}
                onChange={(v) => set("remarks", v)}
                maxLength={100}
              />
            </Group>
          </div>

          {optionStatus === "error" && (
            <p role="alert" className="text-sm text-rose-600">
              Could not load loan schemes and options.{" "}
              <button
                type="button"
                className="underline"
                onClick={() => {
                  setOptionStatus("loading");
                  setOptionReload((v) => v + 1);
                }}
              >
                Try again
              </button>
            </p>
          )}
          <PageToast message={error} tone="error" />
          <PageToast message={notice} />
          <BatchFormActions
            editing={Boolean(form.id)}
            clear={() => {
              saveLoanDefaults(null);
              setForm(empty);
              setError("");
            }}
            busy={busy}
          />
        </form>
      </Card>

      <DataTable
        title="Saved loan drafts"
        description={`Total: ${meta?.total ?? 0} | Total outstanding: ₹ ${meta?.total_outstanding ?? "0.00"}`}
        actions={
          canFilterBranches && branches.length > 0 ? (
            <div className="w-full sm:w-64">
              <SelectField
                label="Branch"
                hideLabel
                value={branchFilter}
                onChange={(value) => {
                  setBranchFilter(value);
                  setSelected([]);
                  setPage(1);
                }}
                options={[
                  { value: "", label: "All accessible branches" },
                  ...branches.map((branch) => ({
                    value: String(branch.branchId),
                    label: branch.branchCode
                      ? `${branch.branchCode} · ${branch.branchName}`
                      : branch.branchName,
                  })),
                ]}
                clearable={false}
                placeholder="All accessible branches"
              />
            </div>
          ) : undefined
        }
        data={rows}
        columns={columns}
        getRowKey={(r) => String(r.opening_id)}
        loading={loading}
        error={Boolean(listError)}
        errorMessage={listError}
        onRetry={() => setReload((v) => v + 1)}
        emptyTitle="No loan drafts"
        emptyMessage="Add a loan draft to begin."
        minHeight="0"
        minWidth="920px"
        selection={{
          getRowKey: (r) => String(r.opening_id),
          selectedKeys: selected,
          onSelectionChange: setSelected,
        }}
        rowActions={{
          render: (r) => (
            <div className="flex gap-1">
              <Button
                size="sm"
                variant="secondary"
                icon={Pencil}
                aria-label={`Edit ${r.ref_ac_no || r.opening_id}`}
                onClick={() => edit(r)}
              />
              <Button
                size="sm"
                variant="danger"
                icon={Trash2}
                aria-label={`Delete ${r.ref_ac_no || r.opening_id}`}
                onClick={() => setPendingDelete([r.opening_id])}
              />
            </div>
          ),
        }}
        pagination={{
          page,
          pageSize,
          total: meta?.total ?? 0,
          totalPages: meta?.last_page,
          pageSizeOptions: [20, 50, 100, 200],
          onPageChange: (v) => {
            setPage(v);
            setSelected([]);
          },
          onPageSizeChange: (v) => {
            setPageSize(v);
            setPage(1);
            setSelected([]);
          },
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="danger"
          icon={Trash2}
          disabled={!selected.length || selected.length > 200 || busy}
          onClick={() => setPendingDelete(selected.map(Number))}
        >
          Delete selected ({selected.length})
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon={FileDown}
            disabled={busy}
            onClick={() => {
              setError("");
              void downloadLoanDrafts(selected.map(Number), activeBranchId).catch((err: unknown) =>
                setError(err instanceof Error ? err.message : "Could not export loan drafts."),
              );
            }}
          >
            {selected.length ? "Export selected Excel" : "Export Excel"}
          </Button>
          <Button
            icon={Check}
            disabled={!selected.length || selected.length > 200 || busy}
            onClick={() => {
              setError("");
              setFinalizeOpen(true);
            }}
          >
            Finalize selected ({selected.length})
          </Button>
        </div>
      </div>

      <ConfirmDialog
        open={pendingDelete !== null}
        onClose={() => {
          if (!busy) setPendingDelete(null);
        }}
        onConfirm={remove}
        actionType="delete"
        title="Delete loan drafts?"
        description={`Delete ${pendingDelete?.length ?? 0} selected loan draft(s)?`}
        confirmLabel="Delete"
        loading={busy}
      />

      <LoanFinalizeModal
        open={finalizeOpen}
        drafts={selectedDrafts}
        selectedFinYear={selectedFinYear}
        branchId={activeBranchId}
        onClose={() => setFinalizeOpen(false)}
        onFinalized={handleFinalized}
      />
    </div>
  );
}
