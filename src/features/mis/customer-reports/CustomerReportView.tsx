"use client";

import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { PageHeader } from "@/components/shared/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { DateField, DateRangeField, SelectField } from "@/components/ui/Form";
import { todayYmd } from "@/features/deposits/savings/deposit-account.rules";
import { BranchSelector, GroupSearch, MemberSearch } from "@/features/lookups";
import type { Group, Member } from "@/features/lookups/types/lookup.types";
import { bffGet, isBffClientError } from "@/lib/client";
import { formatDateDMY } from "@/lib/date-format";
import type { ReportKind, ReportResult, ReportRow } from "./report.types";

export function CustomerReportView({ kind, canPickBranch }: { kind: ReportKind; canPickBranch: boolean }) {
  const t = useTranslations("customerReports");
  const common = useTranslations("groupRegister");
  const today = todayYmd();
  const savings = kind === "savings-collection";
  const grouped = kind !== "new-customers";
  const [asOn, setAsOn] = useState(() => todayYmd());
  const [range, setRange] = useState(() => savings ? { fromDate: todayYmd(), toDate: todayYmd() } : { fromDate: "", toDate: "" });
  const [branch, setBranch] = useState("");
  const [group, setGroup] = useState<Group | null>(null);
  const [member, setMember] = useState<Member | null>(null);
  const [mode, setMode] = useState("details");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(50);
  const [result, setResult] = useState<ReportResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const groupFilters = useMemo(() => ({ branchId: branch ? Number(branch) : undefined }), [branch]);
  const memberFilters = useMemo(() => ({ branchId: branch ? Number(branch) : undefined }), [branch]);
  const title = t(kind === "group-members" ? "groupTitle" : kind === "new-customers" ? "newTitle" : "savingsTitle");
  const incomplete = savings && (!range.fromDate || !range.toDate);

  useEffect(() => {
    if (incomplete) { setResult(null); setLoading(false); return; }
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(page), per_page: String(perPage) });
    if (!savings) params.set("as_on_date", asOn);
    else params.set("report_type", mode);
    if (range.fromDate) params.set("from_date", range.fromDate);
    if (range.toDate) params.set("to_date", range.toDate);
    if (branch) params.set("branch_id", branch);
    if (grouped && group) params.set("group_id", String(group.groupId));
    if (savings && member) params.set("member_id", String(member.memberId));
    setResult(null); setError(""); setLoading(true);
    void bffGet<ReportResult>(`/api/mis/customer-reports/${kind}?${params}`, { signal: controller.signal, dedupeKey: `customer-report:${kind}:${params}`, scope: "auth", ttlMs: 0 })
      .then((data) => { if (!controller.signal.aborted) setResult(data); })
      .catch((err: unknown) => { if (!controller.signal.aborted) setError(isBffClientError(err) ? err.message : t("loadError")); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [kind, savings, grouped, asOn, range.fromDate, range.toDate, branch, group, member, mode, page, perPage, reload, incomplete, t]);

  const columns = useMemo<DataTableColumn<ReportRow>[]>(() => {
    const text = (value: string | null) => value || "—";
    const col = (id: string, label: string, render: (row: ReportRow) => ReactNode): DataTableColumn<ReportRow> => ({ id, header: label, cell: render });
    const list: DataTableColumn<ReportRow>[] = [
      { id: "serial", header: common("serial"), cell: (_, index) => ((result?.meta.page ?? page) - 1) * (result?.meta.perPage ?? perPage) + index + 1 },
    ];
    if (grouped) list.push({ id: "group", header: common("group"), cell: (row, index) => {
      if (index > 0 && result?.items[index - 1]?.group_id === row.group_id) return "";
      return <div className="font-semibold">{row.group_name || t("ungrouped")}<div className="text-xs text-muted">{row.group_code}</div></div>;
    } });
    if (savings) {
      if (mode === "details") list.push(col("member", t("member"), (r) => text(r.member_name)), col("account", t("accountId"), (r) => r.account_id ?? "—"), col("transaction", t("transactionId"), (r) => r.transaction_id ?? "—"), col("date", t("transactionDate"), (r) => formatDateDMY(r.date)), col("particulars", t("particulars"), (r) => text(r.particulars)));
      list.push(col("deposit", t("deposit"), (r) => text(r.deposit)), col("withdrawal", t("withdrawal"), (r) => text(r.withdrawal)), col("balance", t("balance"), (r) => text(r.savings_balance)));
      return list;
    }
    list.push(col("member", t("member"), (r) => <div>{text(r.member_name)}<div className="text-xs text-muted">{r.member_code}</div></div>),
      col("ref", common("reference"), (r) => text(r.ref_no)), col("guardian", t("guardian"), (r) => text(r.father_guardian_name)),
      col("dob", t("dob"), (r) => formatDateDMY(r.date_of_birth)), col("gender", t("gender"), (r) => text(r.gender)),
      col("contact", t("contact"), (r) => text(r.contact_no)), col("joining", t("joiningDate"), (r) => formatDateDMY(r.joining_date)),
      col("address", common("address"), (r) => text(r.address)), col("pan", t("pan"), (r) => text(r.pan_no)),
      col("aadhaar", t("aadhaar"), (r) => text(r.aadhaar_no)), col("voter", t("voter"), (r) => text(r.voter_id_no)),
      col("occupation", t("occupation"), (r) => text(r.occupation)), col("fees", t("fees"), (r) => text(r.admission_fees)),
      col("bank", t("bank"), (r) => text(r.bank_name)), col("ifsc", t("ifsc"), (r) => text(r.ifsc)), col("account", t("accountNo"), (r) => text(r.account_no)),
      col("nominee", t("nominee"), (r) => r.nominee_registered == null ? "—" : ["1", "true"].includes(r.nominee_registered.toLowerCase()) ? t("yes") : ["0", "false"].includes(r.nominee_registered.toLowerCase()) ? t("no") : r.nominee_registered),
      col("status", common("status"), (r) => r.status || (r.status_cd == null ? "—" : String(r.status_cd))));
    return list;
  }, [t, common, grouped, savings, mode, result, page, perPage]);

  const reset = () => { setAsOn(today); setRange(savings ? { fromDate: today, toDate: today } : { fromDate: "", toDate: "" }); setBranch(""); setGroup(null); setMember(null); setMode("details"); setPage(1); };
  return <div className="flex min-w-0 flex-col gap-4">
    <PageHeader title={title} />
    <Alert tone="info">{savings ? t("savingsNote") : t("historyNote")}</Alert>
    <FilterPanel onReset={reset}>
      {!savings && <DateField label={common("asOn")} required value={asOn} max={today} onChange={(v) => { setAsOn(v || today); setPage(1); }} />}
      <DateRangeField label={savings ? t("transactionRange") : t("joiningRange")} fromLabel={common("from")} toLabel={common("to")} required={savings} value={range} onChange={(v) => { setRange(v); setPage(1); }} className="sm:!min-w-60" />
      {canPickBranch && <BranchSelector label={common("branch")} allLabel={common("allBranches")} value={branch} onChange={(v) => { setBranch(v); setGroup(null); setMember(null); setPage(1); }} />}
      {grouped && <GroupSearch label={common("group")} value={group} filters={groupFilters} includeInactiveGroups onSelect={(v) => { setGroup(v); setMember(null); setPage(1); }} onClear={() => { setGroup(null); setMember(null); setPage(1); }} />}
      {savings && <MemberSearch label={t("member")} value={member} filters={memberFilters} includeInactiveMembers onSelect={(v) => { setMember(v); setPage(1); }} onClear={() => { setMember(null); setPage(1); }} />}
      {savings && <SelectField label={t("reportType")} value={mode} options={[{ value: "details", label: t("details") }, { value: "summary", label: t("summary") }]} onChange={(v) => { setMode(v); setPage(1); }} />}
    </FilterPanel>
    {incomplete && <Alert tone="warning">{t("rangeRequired")}</Alert>}
    <DataTable title={title} data={result?.items ?? []} columns={columns} getRowKey={(row, index) => `${row.group_id ?? "none"}:${row.member_id ?? "none"}:${row.transaction_id ?? index}:${index}`} loading={loading} error={Boolean(error)} errorMessage={error} onRetry={() => setReload((v) => v + 1)} emptyTitle={t("empty")} minWidth={savings ? "1300px" : "2600px"}
      pagination={{ page, pageSize: perPage, total: result?.meta.total ?? 0, totalPages: result?.meta.lastPage, pageSizeOptions: [25, 50, 100, 200], onPageChange: setPage, onPageSizeChange: (v) => { setPerPage(v); setPage(1); } }}
      actions={<Button type="button" variant="secondary" icon={RefreshCw} onClick={() => setReload((v) => v + 1)}>{common("refresh")}</Button>} />
  </div>;
}
