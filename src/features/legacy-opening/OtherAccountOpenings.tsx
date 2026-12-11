"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Check, FileDown, Pencil, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DateField, SelectField, TextField } from "@/components/ui/Form";
import { Select } from "@/components/ui/Select";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { fetchApplOptionsBatch, type ApplOption } from "@/features/master/appl-options";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import type { Branch } from "@/features/master/branch/types/branch.types";
import { fetchLoanSchemeSetups, type LoanSchemeSetup } from "@/features/master/loan-schemes";
import { fetchMembers } from "@/features/onboarding/member-registration/services/member-client";
import { OpeningCustomerSearchField } from "@/features/lookups";
import { OpeningCustomerType } from "./OpeningCustomerType";
import { BatchFormActions } from "./BatchFormActions";
import { CollapsibleOpeningCard } from "./CollapsibleOpeningCard";
const LoanFinalizeModal = dynamic(
  () => import("./LoanFinalizeModal").then((mod) => mod.LoanFinalizeModal),
  { ssr: false },
);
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
  inttAmount: string;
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

const baseEmpty: Form = {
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
  inttAmount: "",
  schedule: "",
  tenure: "",
  unit: "",
  emi: "",
  disbDate: "",
  principal: "",
  interest: "",
  overdueInterest: "",
  paidUpTo: "",
  remarks: "",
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
const MONEY_PATTERN = /^\d{1,8}(?:\.\d{1,2})?$/;

function parsePaise(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed || !MONEY_PATTERN.test(trimmed)) return null;
  const [whole, frac = ""] = trimmed.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0").slice(0, 2));
}

function formatRupeesFromPaise(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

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
}: {
  visible: boolean;
  selectedFinYear?: FinYear;
}) {
  const t = useTranslations("legacyOpening.loan");
  const tFields = useTranslations("legacyOpening.fields");
  const tCommon = useTranslations("legacyOpening.common");
  const tAct = useTranslations("legacyOpening.actions");

  const defaultForm: Form = { ...baseEmpty, remarks: tCommon("defaultRemark") };
  const [form, setForm] = useState<Form>(() => ({
    ...baseEmpty,
    remarks: tCommon("defaultRemark"),
  }));
  const today = todayLocal();
  const disbIso = openingDateToInput(form.disbDate);
  const formRef = useRef<HTMLFormElement>(null);
  const formSectionRef = useRef<HTMLDivElement>(null);
  const [formExpanded, setFormExpanded] = useState(false);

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
  const optionsLoadedRef = useRef<number | null>(null);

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
    if (!visible || form.guarantorId == null || form.guarantorName) return;
    const targetId = form.guarantorId;
    let cancelled = false;
    fetchMembers({ memberId: targetId, page: 1, perPage: 1 })
      .then((res) => {
        if (cancelled) return;
        const match = res.items.find((m) => m.memberId === targetId);
        if (!match) return;
        setForm((current) => {
          if (current.guarantorId !== targetId || current.guarantorName) return current;

          const resolvedCode =
            match.refCode?.trim() || String(match.memberCode).trim() || `#${match.memberId}`;
          return {
            ...current,
            guarantorCode:
              !current.guarantorCode || current.guarantorCode.startsWith("#")
                ? resolvedCode
                : current.guarantorCode,
            guarantorName: match.memberName,
          };
        });
      })
      .catch(() => {
        /* Keep guarantor ID placeholder if lookup fails. */
      });
    return () => {
      cancelled = true;
    };
  }, [visible, form.guarantorId, form.guarantorName]);

  useEffect(() => {
    if (!visible || optionsLoadedRef.current === optionReload) return;
    const controller = new AbortController();
    async function load() {
      try {
        const options = await fetchApplOptionsBatch(
          [18, 22, 7, OPT_CUST_TYPE],
          false,
          controller.signal,
        );
        const repay = options[18] ?? [],
          schedule = options[22] ?? [],
          term = options[7] ?? [],
          customerOptions = options[OPT_CUST_TYPE] ?? [];
        const all: LoanSchemeSetup[] = [];
        let current = 1;
        while (true) {
          if (controller.signal.aborted) return;
          const result = await fetchLoanSchemeSetups(
            { page: current, perPage: 200, isActive: 1 },
            controller.signal,
          );
          all.push(...result.items.filter((item) => item.isActive));
          if (!result.meta && result.items.length === 200) {
            throw new Error("Loan scheme pagination is unavailable.");
          }
          if (!result.meta || current >= result.meta.lastPage || result.items.length === 0) break;
          current += 1;
        }
        if (!controller.signal.aborted) {
          optionsLoadedRef.current = optionReload;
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
        if (!controller.signal.aborted) setOptionStatus("error");
      }
    }
    void load();
    return () => {
      controller.abort();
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
      queueMicrotask(() => {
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
      });
    } catch {
      /* Ignore unavailable or invalid session data. */
    }
  }, [visible, optionStatus, schemes, types, schedules, units]);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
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
            setListError(err instanceof Error ? err.message : t("draftsLoadError"));
          }
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    });
    return () => {
      cancelled = true;
    };
  }, [visible, page, pageSize, activeBranchId, reload, t]);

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
      setError(t("errDisbFuture"));
      return;
    }
    if (!form.paidUpTo) {
      setError(t("errPaidUpToRequired"));
      return;
    }
    if (form.paidUpTo > currentToday) {
      setError(t("errPaidUpToFuture"));
      return;
    }
    if (form.paidUpTo && form.disbDate && form.paidUpTo < form.disbDate) {
      setError(t("errPaidUpToBeforeDisb"));
      return;
    }
    if (form.customerType == null || !customerTypes.some((v) => v.optCode === form.customerType)) {
      setError(t("errCustomerRequired"));
      return;
    }
    if (
      optionStatus !== "ready" ||
      !schemes.some((v) => String(v.id) === form.schemeId) ||
      !types.some((v) => String(v.optCode) === form.repayType) ||
      (form.schedule && !schedules.some((v) => String(v.optCode) === form.schedule)) ||
      (form.unit && !units.some((v) => String(v.optCode) === form.unit))
    ) {
      setError(t("errSchemeOptionsRequired"));
      return;
    }
    if (form.guarantorCode.trim() && form.guarantorId == null) {
      setError(t("errGuarantorIncomplete"));
      return;
    }
    if (receivableMismatch) {
      setError(
        t(
          receivableMismatch.isEmi
            ? "receivableMismatchWarning"
            : "disbursementMismatchWarning",
          {
            expected: receivableMismatch.expected,
            calculated: receivableMismatch.calculated,
            difference: receivableMismatch.difference,
          },
        ),
      );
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
      intt_amount: Number(form.repayType) === 1 ? optional(form.inttAmount) : null,
      repay_type_cd: Number(form.repayType),
      repay_schedule_cd: code(form.schedule),
      loan_duration: code(form.tenure),
      duration_cd: code(form.unit),
      emi_amount: optional(form.emi),
      opening_balance_prn: optional(form.principal),
      opening_balance_intt: optional(form.interest),
      opening_od_intt: optional(form.overdueInterest),
      intt_paid_upto: form.paidUpTo,
      remarks: optional(form.remarks),
    });

    if (!input.success) {
      setError(input.error.issues[0]?.message || t("errCompleteDetails"));
      return;
    }

    setBusy(true);
    try {
      await saveLoanDraft(input.data);
      setNotice(form.id ? t("updatedNotice") : t("addedNotice"));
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
      setForm({ ...defaultForm, ...defaults });
      setSelected([]);
      setPage(1);
      setReload((v) => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("saveError"));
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
      inttAmount: row.intt_amount || "",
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
    setFormExpanded(true);
    formSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function remove() {
    if (!pendingDelete || busy) return;
    setBusy(true);
    setError("");
    try {
      await deleteLoanDrafts(pendingDelete);
      setNotice(t("deletedNotice"));
      setSelected([]);
      setPendingDelete(null);
      setPage(1);
      setReload((v) => v + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("deleteError"));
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
        ? t("finalizedMixedNotice", {
            count: result.count,
            created: createdCount,
            already: alreadyCount,
          })
        : t("finalizedNotice", { count: result.count }),
    );
    setSelected([]);
    setPage(1);
    setReload((v) => v + 1);
  }

  const selectedDrafts = useMemo(
    () => rows.filter((row) => selected.includes(String(row.opening_id))),
    [rows, selected],
  );

  const receivableMismatch = (() => {
    const disbPaise = parsePaise(form.disbursement);
    const emiPaise = parsePaise(form.emi);
    const tenureCount = /^\d+$/.test(form.tenure.trim()) ? Number(form.tenure.trim()) : null;
    const isEmi = Number(form.repayType) === 1;
    const rawInttAmt = form.inttAmount.trim();
    const inttAmtPaise = isEmi ? (rawInttAmt ? parsePaise(rawInttAmt) : 0) : 0;
    if (
      disbPaise == null ||
      disbPaise <= 0 ||
      emiPaise == null ||
      emiPaise <= 0 ||
      tenureCount == null ||
      tenureCount <= 0 ||
      inttAmtPaise == null
    ) {
      return null;
    }
    const expectedTotalPaise = disbPaise + inttAmtPaise;
    const scheduleTotalPaise = tenureCount * emiPaise;
    if (expectedTotalPaise === scheduleTotalPaise) return null;
    return {
      isEmi,
      expected: formatRupeesFromPaise(expectedTotalPaise),
      calculated: formatRupeesFromPaise(scheduleTotalPaise),
      difference: formatRupeesFromPaise(Math.abs(expectedTotalPaise - scheduleTotalPaise)),
    };
  })();

  const columns: DataTableColumn<LoanDraft>[] = [
    {
      id: "account",
      header: t("columns.accountAppRef"),
      cell: (r) => (
        <div>
          <p className="font-mono text-xs font-semibold text-slate-900">{r.ref_ac_no || "—"}</p>
          {r.application_no ? <p className="text-xs text-muted">{r.application_no}</p> : null}
        </div>
      ),
    },
    {
      id: "customer",
      header: t("columns.customer"),
      cell: (r) => (
        <div>
          <p className="font-medium text-foreground">{r.customer_name || "—"}</p>
          <p className="text-xs text-muted">
            {[
              r.customer_code,
              r.cust_type_cd === 1
                ? t("groupLabel")
                : r.cust_type_cd === 2
                  ? t("individualLabel")
                  : null,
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
      header: t("columns.scheme"),
      cell: (r) => {
        const subline = [
          r.scheme_code,
          r.intt_amount ? t("inttAmtTag", { amount: r.intt_amount }) : null,
        ]
          .filter(Boolean)
          .join(" · ");
        return (
          <div>
            <p>{r.scheme_name || "—"}</p>
            {subline ? <p className="text-xs text-muted">{subline}</p> : null}
          </div>
        );
      },
    },
    {
      id: "disbDate",
      header: t("columns.disbDate"),
      cell: (r) => formatDateDMY(openingDateToInput(r.disb_date)) || "—",
    },
    {
      id: "sanction",
      header: t("columns.sanctionDisb"),
      align: "end",
      cell: (r) => (
        <div>
          <p>{r.sanc_amount != null ? `₹ ${r.sanc_amount}` : "—"}</p>
          {r.loan_amount != null ? <p className="text-xs text-muted">₹ {r.loan_amount}</p> : null}
        </div>
      ),
    },
    {
      id: "principal",
      header: t("columns.principal"),
      align: "end",
      cell: (r) => (r.opening_balance_prn != null ? `₹ ${r.opening_balance_prn}` : "—"),
    },
    {
      id: "interest",
      header: t("columns.interestOd"),
      align: "end",
      cell: (r) => (
        <div>
          <p>{r.opening_balance_intt != null ? `₹ ${r.opening_balance_intt}` : "—"}</p>
          {r.opening_od_intt && Number(r.opening_od_intt) > 0 ? (
            <Badge tone="warning" caps={false} className="mt-0.5">
              {t("odBadge", { amount: r.opening_od_intt })}
            </Badge>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <div hidden={!visible} className="space-y-5">
      <CollapsibleOpeningCard
        title={t("cardTitle")}
        panelId="loan-opening-form-section"
        expanded={formExpanded}
        onToggle={() => setFormExpanded((value) => !value)}
        containerRef={formSectionRef}
      >
        <form ref={formRef} onSubmit={(event) => void save(event)} className="space-y-5">
          <div className="grid gap-4 xl:grid-cols-3">
            <Group title={tCommon("basicDetails")}>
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
                  {t("reselectCustomerNotice")}
                </p>
              ) : (
                <OpeningCustomerSearchField
                  label={
                    form.customerType === CUST_TYPE_GROUP
                      ? tFields("groupNo")
                      : tFields("customerNo")
                  }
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
                label={
                  form.customerType === CUST_TYPE_GROUP
                    ? tFields("groupName")
                    : tFields("customerName")
                }
                value={form.name}
                readOnly
              />
              <TextField
                label={tFields("accountRef")}
                value={form.account}
                onChange={(v) => set("account", v)}
                maxLength={25}
              />
              <TextField
                label={t("applicationNo")}
                value={form.applicationNo}
                onChange={(v) => set("applicationNo", v)}
                maxLength={255}
              />
              <SelectField
                label={t("loanScheme")}
                value={form.schemeId}
                onChange={setScheme}
                options={schemes.map((v) => ({
                  value: String(v.id),
                  label: v.schemeCode ? `${v.schemeCode} · ${v.schemeName}` : v.schemeName,
                }))}
                placeholder={t("selectScheme")}
                disabled={optionStatus !== "ready"}
                required
              />
              <DateField
                label={t("disbursementDate")}
                value={form.disbDate}
                onChange={(v) => set("disbDate", v)}
                max={today}
                hint={t("disbDateHint", { date: formatDateDMY(today) })}
              />
            </Group>

            <Group title={t("loanDetails")}>
              <TextField
                label={t("sanctionAmount")}
                value={form.sanction}
                onChange={(v) => set("sanction", v)}
                inputMode="decimal"
                required
              />
              <TextField
                label={t("disbursementAmount")}
                value={form.disbursement}
                onChange={(v) => set("disbursement", v)}
                inputMode="decimal"
                required
              />
              <TextField
                label={t("roiPercent")}
                value={form.rate}
                onChange={(v) => set("rate", v)}
                inputMode="decimal"
                required
              />
              <SelectField
                label={t("repaymentType")}
                value={form.repayType}
                onChange={(v) =>
                  setForm((current) => ({
                    ...current,
                    repayType: v,
                    inttAmount: Number(v) === 1 ? current.inttAmount : "",
                  }))
                }
                options={types.map((v) => ({
                  value: String(v.optCode),
                  label: v.optDescription,
                }))}
                placeholder={t("selectRepayType")}
                disabled={optionStatus !== "ready"}
                required
              />
              {Number(form.repayType) === 1 ? (
                <TextField
                  label={t("inttAmount")}
                  value={form.inttAmount}
                  onChange={(v) => set("inttAmount", v)}
                  inputMode="decimal"
                  hint={t("inttAmountHint")}
                />
              ) : null}
              <SelectField
                label={t("repaymentSchedule")}
                value={form.schedule}
                onChange={setSchedule}
                options={schedules.map((v) => ({
                  value: String(v.optCode),
                  label: v.optDescription,
                }))}
                placeholder={t("selectRepaySchedule")}
                disabled={optionStatus !== "ready"}
              />
              <TextField
                label={t("tenure")}
                value={form.tenure}
                onChange={(v) => set("tenure", v)}
                inputMode="numeric"
                inputClassName="pe-32"
                trailing={
                  <Select
                    aria-label={t("tenureUnitAria")}
                    value={form.unit}
                    onChange={(v) => set("unit", v)}
                    options={units.map((v) => ({
                      value: String(v.optCode),
                      label: v.optDescription,
                    }))}
                    placeholder={t("unitPlaceholder")}
                    disabled={optionStatus !== "ready"}
                    searchable={false}
                    clearable={false}
                    size="sm"
                    className="w-28 border-s border-border ps-1 [&_button[aria-haspopup=listbox]]:border-0 [&_button[aria-haspopup=listbox]]:shadow-none"
                  />
                }
              />
              <TextField
                label={t("emiAmount")}
                value={form.emi}
                onChange={(v) => set("emi", v)}
                inputMode="decimal"
              />
              {receivableMismatch ? (
                <Alert tone="warning" className="text-xs">
                  {t(
                    receivableMismatch.isEmi
                      ? "receivableMismatchWarning"
                      : "disbursementMismatchWarning",
                    {
                      expected: receivableMismatch.expected,
                      calculated: receivableMismatch.calculated,
                      difference: receivableMismatch.difference,
                    },
                  )}
                </Alert>
              ) : null}
            </Group>

            <Group title={t("outstandingTitle")}>
              <TextField
                label={t("principal")}
                value={form.principal}
                onChange={(v) => set("principal", v)}
                inputMode="decimal"
              />
              <TextField
                label={t("interest")}
                value={form.interest}
                onChange={(v) => set("interest", v)}
                inputMode="decimal"
              />
              <TextField
                label={t("overdueInterest")}
                value={form.overdueInterest}
                onChange={(v) => set("overdueInterest", v)}
                inputMode="decimal"
                hint={t("overdueInterestHint")}
              />
              <DateField
                label={t("interestPaidUpTo")}
                required
                value={form.paidUpTo}
                onChange={(v) => set("paidUpTo", v)}
                min={disbIso || undefined}
                max={today}
                hint={
                  disbIso
                    ? t("paidUpToBetweenHint", {
                        from: formatDateDMY(disbIso),
                        to: formatDateDMY(today),
                      })
                    : t("paidUpToBeforeHint", { date: formatDateDMY(today) })
                }
              />
              <div className="space-y-4">
                <div>
                  <OpeningCustomerSearchField
                    label={t("guarantor")}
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
                      {t("clearGuarantor")}
                    </button>
                  ) : null}
                </div>
                <TextField label={t("guarantorName")} value={form.guarantorName} readOnly />
              </div>
              <TextField
                label={tFields("remarks")}
                value={form.remarks}
                onChange={(v) => set("remarks", v)}
                maxLength={100}
              />
            </Group>
          </div>

          {optionStatus === "error" && (
            <p role="alert" className="text-sm text-rose-600">
              {t("optionsLoadError")}{" "}
              <button
                type="button"
                className="underline"
                onClick={() => {
                  setOptionStatus("loading");
                  setOptionReload((v) => v + 1);
                }}
              >
                {tAct("tryAgain")}
              </button>
            </p>
          )}
              <BatchFormActions
                editing={Boolean(form.id)}
                clear={() => {
                  saveLoanDefaults(null);
                  setForm(baseEmpty);
                  setError("");
                }}
                busy={busy}
              />
        </form>
      </CollapsibleOpeningCard>
      <PageToast message={error} tone="error" />
      <PageToast message={notice} />

      <DataTable
        title={t("tableTitle")}
        description={t("tableDescription", {
          total: meta?.total ?? 0,
          outstanding: meta?.total_outstanding ?? "—",
        })}
        actions={
          canFilterBranches && branches.length > 0 ? (
            <div className="w-full sm:w-64">
              <SelectField
                label={t("branchLabel")}
                hideLabel
                value={branchFilter}
                onChange={(value) => {
                  setBranchFilter(value);
                  setSelected([]);
                  setPage(1);
                }}
                options={[
                  { value: "", label: t("allBranches") },
                  ...branches.map((branch) => ({
                    value: String(branch.branchId),
                    label: branch.branchCode
                      ? `${branch.branchCode} · ${branch.branchName}`
                      : branch.branchName,
                  })),
                ]}
                clearable={false}
                placeholder={t("allBranches")}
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
        emptyTitle={t("emptyTitle")}
        emptyMessage={t("emptyMessage")}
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
                aria-label={t("editAria", { ref: r.ref_ac_no || String(r.opening_id) })}
                onClick={() => edit(r)}
              />
              <Button
                size="sm"
                variant="danger"
                icon={Trash2}
                aria-label={t("deleteAria", { ref: r.ref_ac_no || String(r.opening_id) })}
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
          {tAct("deleteSelected", { count: selected.length })}
        </Button>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            icon={FileDown}
            disabled={busy}
            onClick={() => {
              setError("");
              void downloadLoanDrafts(selected.map(Number), activeBranchId).catch((err: unknown) =>
                setError(err instanceof Error ? err.message : t("exportError")),
              );
            }}
          >
            {selected.length ? tAct("exportSelectedExcel") : tAct("exportExcel")}
          </Button>
          <Button
            icon={Check}
            disabled={!selected.length || selected.length > 200 || busy}
            onClick={() => {
              setError("");
              setFinalizeOpen(true);
            }}
          >
            {tAct("finalizeSelected", { count: selected.length })}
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
        title={t("deleteTitle")}
        description={t("deleteDesc", { count: pendingDelete?.length ?? 0 })}
        confirmLabel={tAct("delete")}
        loading={busy}
      />

      <LoanFinalizeModal
        open={finalizeOpen}
        drafts={selectedDrafts}
        branchId={activeBranchId}
        onClose={() => setFinalizeOpen(false)}
        onFinalized={handleFinalized}
      />
    </div>
  );
}
