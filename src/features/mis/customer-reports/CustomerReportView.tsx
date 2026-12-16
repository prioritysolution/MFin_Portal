"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ReportFilters, ReportHeader, ReportInfo, ReportResults } from "@/features/mis/components/ReportUi";
import { Button } from "@/components/ui/Button";
import { DateField, DateRangeField, SelectField } from "@/components/ui/Form";
import { todayYmd } from "@/features/deposits/savings/deposit-account.rules";
import { BranchSelector, GroupSearch, MemberSearch } from "@/features/lookups";
import type { Group, Member } from "@/features/lookups/types/lookup.types";
import { bffGet, isBffClientError } from "@/lib/client";
import { formatDateDMY } from "@/lib/date-format";
import type { ReportKind, ReportResult, ReportRow } from "./report.types";
import { ReportDownloadButtons } from "./ReportDownloadButtons";
import { Link } from "@/i18n/navigation";

export function CustomerReportView({ kind, canPickBranch }: { kind: ReportKind; canPickBranch: boolean }) {
  const t = useTranslations("customerReports");
  const tc = useTranslations("collectionReports");
  const tw = useTranslations("reportDownloads");
  const tr = useTranslations("reportUi");
  const common = useTranslations("groupRegister");
  const tCommon = useTranslations("common");
  const today = todayYmd();
  const savings = kind === "savings-collection";
  const collection = savings || kind === "loan-collection" || kind === "collection-summary";
  const loan = kind === "loan-collection" || kind === "collection-summary";
  const combined = kind === "collection-summary";
  const grouped = kind !== "new-customers";
  const [asOn, setAsOn] = useState(() => todayYmd());
  const [range, setRange] = useState(() => collection ? { fromDate: todayYmd(), toDate: todayYmd() } : { fromDate: "", toDate: "" });
  const [branch, setBranch] = useState("");
  const [group, setGroup] = useState<Group | null>(null);
  const [member, setMember] = useState<Member | null>(null);
  const [mode, setMode] = useState("details");
  const [page, setPage] = useState(1);
  const [visiblePage, setVisiblePage] = useState(1);
  const [perPage, setPerPage] = useState(50);
  const [result, setResult] = useState<ReportResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const loadingNext = useRef(false);
  const pendingJump = useRef<number | null>(null);
  const jumpSequence = useRef(0);
  const [scrollRequest, setScrollRequest] = useState<{ index: number; sequence: number } | null>(null);
  const groupFilters = useMemo(() => ({ branchId: branch ? Number(branch) : undefined }), [branch]);
  const memberFilters = useMemo(() => ({ branchId: branch ? Number(branch) : undefined, groupId: group?.groupId }), [branch, group?.groupId]);
  const title = loan ? tc(combined ? "collectionTitle" : "loanTitle") : t(kind === "group-members" ? "groupTitle" : kind === "new-customers" ? "newTitle" : "savingsTitle");
  const incomplete = collection && (!range.fromDate || !range.toDate);
  const reportParams = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), per_page: String(perPage) });
    if (!collection) params.set("as_on_date", asOn); else params.set("report_type", mode);
    if (range.fromDate) params.set("from_date", range.fromDate);
    if (range.toDate) params.set("to_date", range.toDate);
    if (branch) params.set("branch_id", branch);
    if (grouped && group) params.set("group_id", String(group.groupId));
    if (collection && member) params.set("member_id", String(member.memberId));
    return params.toString();
  }, [page, perPage, collection, asOn, mode, range.fromDate, range.toDate, branch, grouped, group, member]);
  const exportParams = useMemo(() => { const params = new URLSearchParams(reportParams); params.set("page", String(visiblePage)); return params.toString(); }, [reportParams, visiblePage]);
  useEffect(() => { pendingJump.current = null; }, [kind, asOn, range.fromDate, range.toDate, branch, group?.groupId, member?.memberId, mode, perPage]);
  useEffect(() => { if (pendingJump.current != null && result && result.items.length > pendingJump.current) { setScrollRequest({ index: pendingJump.current, sequence: ++jumpSequence.current }); pendingJump.current = null; } }, [result]);

  useEffect(() => {
    if (incomplete) { setResult(null); setError(""); setLoading(false); return; }
    const controller = new AbortController();
    if (page === 1) { setResult(null); setVisiblePage(1); } setError(""); setLoading(true);
    void bffGet<ReportResult>(`/api/mis/customer-reports/${kind}?${reportParams}`, { signal: controller.signal, dedupeKey: `customer-report:${kind}:${reportParams}`, scope: "auth", ttlMs: 0 })
      .then((data) => { if (!controller.signal.aborted) setResult((previous) => page === 1 || !previous ? data : { ...data, items: [...previous.items, ...data.items] }); })
      .catch((err: unknown) => { if (!controller.signal.aborted) setError(isBffClientError(err) ? err.message : t("loadError")); })
      .finally(() => { if (!controller.signal.aborted) { setLoading(false); loadingNext.current = false; } });
    return () => controller.abort();
  }, [kind, reportParams, reload, incomplete, t, page]);

  const loadMore = () => {
    const next = result?.meta.nextPage;
    if (next == null || loading || loadingNext.current || error) return;
    loadingNext.current = true; setPage(next);
  };
  const refresh = () => { loadingNext.current = false; setPage(1); setReload((v) => v + 1); };
  const jumpTo = (index: number) => setScrollRequest({ index, sequence: ++jumpSequence.current });
  const nextPage = () => { const index = visiblePage * perPage; if (index < (result?.items.length ?? 0)) jumpTo(index); else { pendingJump.current = index; loadMore(); } };

  const columns = useMemo<DataTableColumn<ReportRow>[]>(() => {
    const text = (value: string | null) => value || "—";
    const numeric = new Set(["account", "transaction", "deposit", "withdrawal", "savingsInterest", "savingsCharges", "disbursement", "repayment", "charges", "total", "loanAmount", "interestRate", "interestAmount", "receivable", "installmentNo", "installmentAmount", "weeks", "weekly", "net", "loanDue", "outstanding", "balance", "savingsBalance", "fees"]);
    const col = (id: string, label: string, render: (row: ReportRow) => ReactNode): DataTableColumn<ReportRow> => ({ id, header: label, cell: render, ...(collection && numeric.has(id) ? { align: "end", className: "tabular-nums" } : {}) });
    const list: DataTableColumn<ReportRow>[] = [
      { id: "serial", header: common("serial"), cell: (_, index) => index + 1 },
    ];
    if (grouped) list.push({ id: "group", header: common("group"), cell: (row) => <div className="font-semibold">{row.group_name || t("ungrouped")}<div className="text-xs text-muted">{row.group_code}</div></div> });
    if (collection) {
      if (mode !== "summary") {
        list.push(col("member", t("member"), (r) => text(r.member_name)), col("account", t("accountId"), (r) => r.account_id ?? "—"));
        if (loan) list.push(col("eventType", tc("eventType"), (r) => text(r.event_type)));
        list.push(col("transaction", t("transactionId"), (r) => (savings ? r.transaction_id : r.event_id) ?? "—"), col("date", t("transactionDate"), (r) => formatDateDMY(savings ? r.date : r.event_date)), col("particulars", t("particulars"), (r) => text(r.particulars)));
      }
      if (savings || combined) list.push(col("deposit", t("deposit"), (r) => text(r.deposit)), col("withdrawal", t("withdrawal"), (r) => text(r.withdrawal)));
      if (combined && mode === "workbook") list.push(col("savingsInterest", tw("savingsInterest"), (r) => text(r.savings_interest)), col("savingsCharges", tw("savingsCharges"), (r) => text(r.savings_charges)), col("disbursement", tw("loanDisbursement"), (r) => text(r.loan_disbursement)));
      if (loan) {
        list.push(col("repayment", tc("loanRepayment"), (r) => text(r.loan_repayment)), col("charges", tc("chargeAmount"), (r) => text(r.charge_amount)), col("total", tc("totalCollection"), (r) => text(r.total_collection)), col("loanAmount", tc("loanAmount"), (r) => text(r.loan_amount)));
        if (mode !== "summary") list.push(col("interestRate", tc("interestRate"), (r) => text(r.interest_rate)));
        list.push(col("interestAmount", tc("interestAmount"), (r) => text(r.interest_amount)), col("receivable", tc("receivable"), (r) => text(r.amount_receivable)));
        if (mode === "details") list.push(col("installmentNo", tc("installmentNo"), (r) => r.installment_no ?? "—"), col("installmentAmount", tc("installmentAmount"), (r) => text(r.installment_amount)));
        if (combined && mode === "workbook") list.push(col("weeks", tw("tenureWeeks"), (r) => text(r.tenure_weeks)), col("weekly", tw("weeklyInstallment"), (r) => text(r.weekly_installment)), col("net", tw("netCollection"), (r) => text(r.net_collection)));
        list.push(col("loanDue", tc("loanDue"), (r) => text(r.loan_due)), col("outstanding", tc("loanOutstanding"), (r) => text(r.loan_outstanding)));
      }
      if (savings || combined) list.push(col("balance", t("balance"), (r) => text(r.savings_balance)));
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
    if (kind === "group-members") list.push(col("savingsBalance", t("balance"), (r) => <div>{text(r.savings_balance)}{r.member_id && <div><Link className="text-brand underline" href={`/deposits/member-ledger?member_id=${r.member_id}`}>{tw("ledger")}</Link></div>}</div>), col("loanDue", tc("loanDue"), (r) => text(r.loan_due)), col("idProof", tw("idProof"), (r) => <div>{text(r.id_proof)}{r.member_id && r.id_proof_kyc_id && <div><Link className="text-brand underline" href={`/customer-kyc?member_id=${r.member_id}&kyc_id=${r.id_proof_kyc_id}`}>{tw("proof")}</Link></div>}</div>));
    return list;
  }, [t, tc, tw, common, grouped, collection, savings, loan, combined, mode, kind]);

  const reset = () => { setAsOn(today); setRange(collection ? { fromDate: today, toDate: today } : { fromDate: "", toDate: "" }); setBranch(""); setGroup(null); setMember(null); setMode("details"); setPage(1); };
  return <div className="flex min-w-0 flex-col gap-4">
    <ReportHeader title={title} description={tr("description")} />
    {!collection && <ReportInfo>{t("historyNote")}</ReportInfo>}
    {loan && <ReportInfo>{tc("loanNote")}</ReportInfo>}
    {(savings || combined) && mode === "summary" && <ReportInfo>{t("savingsNote")}</ReportInfo>}
    <ReportFilters activeCount={Number(!collection && asOn !== today) + Number(Boolean(range.fromDate || range.toDate)) + Number(Boolean(branch)) + Number(Boolean(group)) + Number(Boolean(member)) + Number(collection && mode !== "details")} onReset={reset}>
      {!collection && <DateField label={common("asOn")} required value={asOn} max={today} onChange={(v) => { setAsOn(v || today); setPage(1); }} />}
      <DateRangeField label={collection ? t("transactionRange") : t("joiningRange")} fromLabel={common("from")} toLabel={common("to")} required={collection} value={range} onChange={(v) => { setRange(v); setPage(1); }} className="sm:!min-w-60" />
      {canPickBranch && <BranchSelector label={common("branch")} allLabel={common("allBranches")} value={branch} onChange={(v) => { setBranch(v); setGroup(null); setMember(null); setPage(1); }} />}
      {grouped && <GroupSearch label={common("group")} value={group} filters={groupFilters} includeInactiveGroups onSelect={(v) => { setGroup(v); setMember(null); setPage(1); }} onClear={() => { setGroup(null); setMember(null); setPage(1); }} />}
      {collection && <MemberSearch key={`${branch}:${group?.groupId ?? "all"}`} label={t("member")} value={member} filters={memberFilters} includeInactiveMembers onSelect={(v) => { setMember(v); setPage(1); }} onClear={() => { setMember(null); setPage(1); }} />}
      {collection && <SelectField label={t("reportType")} value={mode} options={[{ value: "details", label: t("details") }, { value: "summary", label: t("summary") }, ...(combined ? [{ value: "workbook", label: tw("workbook") }] : [])]} onChange={(v) => { setMode(v || "details"); setPage(1); }} />}
    </ReportFilters>
    {incomplete && <ReportInfo>{t("rangeRequired")}</ReportInfo>}
    <ReportResults title={title} total={result?.meta.total ?? null} loaded={result?.items.length ?? 0} pageSize={perPage} onPageSizeChange={(value) => { setPerPage(value); setPage(1); }} hasMore={Boolean(result?.meta.nextPage) && !error} loading={loading} onLoadMore={loadMore} visiblePage={visiblePage} onPrevious={() => jumpTo(Math.max(0, (visiblePage - 2) * perPage))} onNext={nextPage} actions={<><Button type="button" size="sm" variant="secondary" icon={RefreshCw} onClick={refresh}>{common("refresh")}</Button><ReportDownloadButtons kind={kind} url={`/api/mis/customer-reports/${kind}?${exportParams}`} total={result?.meta.total ?? null} disabled={incomplete || !result} /></>}>
    <DataTable scrollRequest={scrollRequest} virtualResetKey={`${kind}:${asOn}:${range.fromDate}:${range.toDate}:${branch}:${group?.groupId ?? ""}:${member?.memberId ?? ""}:${mode}:${perPage}:${reload}`} caption={title} data={result?.items ?? []} columns={columns} getRowKey={(row, index) => `${row.group_id ?? "none"}:${row.event_type ?? ""}:${row.event_id ?? row.transaction_id ?? index}:${index}`} loading={loading} error={Boolean(error)} errorMessage={error} onRetry={() => setReload((v) => v + 1)} emptyTitle={t("empty")} emptyAction={<Button type="button" variant="secondary" size="sm" onClick={reset}>{tCommon("reset")}</Button>} minWidth={collection && !loan ? "1300px" : "2600px"} virtualized reportStyle onReachEnd={loadMore} onVisibleRowChange={(index) => setVisiblePage(Math.floor(index / perPage) + 1)} className="!border-0 !p-0 !shadow-none min-h-0"
    />
    </ReportResults>
  </div>;
}
