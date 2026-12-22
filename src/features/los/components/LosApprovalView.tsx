"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, CheckCircle2, FileText, RotateCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { Link } from "@/i18n/navigation";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { ModulePageShell } from "@/components/shared/ModulePageShell";
import { PageHeader } from "@/components/shared/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DateField, SelectField, TextField } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { loanModulePage } from "@/features/loan/loan-screen.data";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import { formatDateDMY } from "@/lib/date-format";
import { fetchLoanApprovals, isLosClientError } from "../services/los-client";
import type { LoanApprovalRow } from "../types/los.types";
import { buildDisbursementHandoffHref } from "../utils/sanction-handoff";
import type { ApprovalOutcome, PendingApprovalOutcome } from "./LoanApprovalDrawer";
import { LoanFeeReceipt, PendingLoanFeeApproval } from "./LoanFeePayment";

const LoanApprovalDrawer = dynamic(() => import("./LoanApprovalDrawer").then((module) => module.LoanApprovalDrawer), { ssr: false });
const FeeHistory = dynamic(() => import("./LoanFeeHistory").then((module) => module.LoanFeeHistory));

function decisionTone(code: number | null) {
  if (code === 1) return "success";
  if (code === 2) return "danger";
  return "warning";
}

function positiveId(value: string | number | undefined | null): number | undefined {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}

export function LosApprovalView({
  approvalQueue = false,
  isHead = false,
  initialApplicationId,
}: {
  approvalQueue?: boolean;
  isHead?: boolean;
  initialApplicationId?: number;
}) {
  const t = useTranslations("loanModule.screens.approval");
  const tBlockers = useTranslations("loanApprovalBlockers");
  const tFees = useTranslations("loanFees");
  const tModule = useTranslations("loanModule");
  const common = useTranslations("common");
  const finance = useTranslations("financeApproval");
  const format = useFormatter();
  const [mode, setMode] = useState<"pending" | "decided">(initialApplicationId ? "decided" : "pending");
  const [rows, setRows] = useState<LoanApprovalRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [keyword, setKeyword] = useState("");
  const [branch, setBranch] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [exactId, setExactId] = useState(initialApplicationId ? String(initialApplicationId) : "");
  const [applicationId, setApplicationId] = useState(initialApplicationId);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [reload, setReload] = useState(0);
  const [branches, setBranches] = useState<{ value: string; label: string }[]>([]);
  const [opened, setOpened] = useState<{ row: LoanApprovalRow; history: boolean } | null>(null);
  const [uncertain, setUncertain] = useState<Record<number, PendingApprovalOutcome>>({});
  const [outcome, setOutcome] = useState<{ row: LoanApprovalRow; result: ApprovalOutcome; recovered: boolean } | null>(null);
  const [feesOpen, setFeesOpen] = useState(false);
  const [feeSearch, setFeeSearch] = useState("");
  const [feeApplication, setFeeApplication] = useState<number | undefined>();
  const pending = approvalQueue || mode === "pending";
  const invalidDate = Boolean(from && to && from > to);

  useEffect(() => {
    if (!isHead) return;
    const controller = new AbortController();
    fetchBranchList({ page: 1, perPage: 100, isActive: 1 }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setBranches(result.items.map((item) => ({ value: String(item.branchId), label: item.branchName })));
      })
      .catch(() => {});
    return () => controller.abort();
  }, [isHead]);

  useEffect(() => {
    const nextKeyword = search.trim();
    const nextApplicationId = positiveId(exactId);
    if (nextKeyword === keyword && nextApplicationId === applicationId) return;
    const timer = setTimeout(() => {
      setLoading(true);
      setLoadError("");
      setKeyword(nextKeyword);
      setApplicationId(nextApplicationId);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [applicationId, exactId, keyword, search]);

  useEffect(() => {
    const controller = new AbortController();
    if (!invalidDate) {
      fetchLoanApprovals({
        page, per_page: pageSize, pending_only: pending, keyword: keyword || undefined,
        branch_id: positiveId(branch), approval_status_cd: pending ? undefined : positiveId(status),
        application_id: pending ? undefined : applicationId, from_date: from || undefined, to_date: to || undefined,
      }, approvalQueue, controller.signal).then((result) => {
        if (controller.signal.aborted) return;
        if (page > Math.max(1, result.meta.last_page)) {
          setPage(Math.max(1, result.meta.last_page));
          return;
        }
        setRows(result.items);
        setTotal(result.total);
      }).catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setLoadError(isLosClientError(error) ? error.message : tModule("loadError"));
          setRows([]);
          setTotal(0);
        }
      }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }
    return () => controller.abort();
  }, [applicationId, approvalQueue, branch, from, invalidDate, keyword, page, pageSize, pending, reload, status, tModule, to]);

  function resetList() {
    setPage(1);
    setLoading(true);
    setLoadError("");
    setReload((value) => value + 1);
  }

  function resetFilters() {
    setSearch("");
    setKeyword("");
    setBranch("");
    setStatus("");
    setFrom("");
    setTo("");
    setExactId("");
    setApplicationId(undefined);
    resetList();
  }

  function openHistory(application: number) {
    setOpened(null);
    resetFilters();
    setExactId(String(application));
    setApplicationId(application);
    setMode("decided");
  }

  function recorded(row: LoanApprovalRow, result: ApprovalOutcome, recovered = false) {
    setOutcome({ row, result, recovered });
    setOpened(null);
    setUncertain((current) => {
      const remaining = { ...current };
      delete remaining[row.loan_application_id];
      return remaining;
    });
    resetList();
  }

  const money = (value: number | string | null | undefined) => value == null || value === "" || !Number.isFinite(Number(value))
    ? "—" : format.number(Number(value), { style: "currency", currency: "INR" });
  const statusLabel = (code: number | null) =>
    t(code === 1 ? "review.approved" : code === 2 ? "review.rejected" : code === 3 ? "review.revision" : "columns.pendingCommittee");
  const disburseHref = (id: number | null | undefined) => buildDisbursementHandoffHref(positiveId(id));

  const columns: DataTableColumn<LoanApprovalRow>[] = [
    { id: "application", header: t("columns.appNo"), cell: (row) => <div>
      <p className="font-semibold">{row.application_no}</p>
      <p className="text-xs text-muted">{formatDateDMY(row.application_date)}</p>
    </div> },
    { id: "borrower", header: t("columns.borrower"), cell: (row) => <div>
      <p className="font-semibold">{row.member_name}</p>
      <p className="text-xs text-muted">{[row.member_code, row.group_name].filter(Boolean).join(" · ")}</p>
    </div> },
    { id: "scheme", header: t("review.scheme"), cell: (row) => <div>
      <p className="font-medium">{row.scheme_name}</p>
      <p className="text-xs text-muted">{row.branch_name ?? branches.find((item) => item.value === String(row.branch_id))?.label ?? (row.branch_id ? `#${row.branch_id}` : "")}</p>
    </div> },
    { id: "applied", header: t("columns.appliedAmount"), align: "end", cell: (row) => <span className="tabular-nums">{money(row.application_amount)}</span> },
    { id: "recommended", header: t("columns.foRecommended"), align: "end", cell: (row) => <strong className="tabular-nums">{money(row.recommended_amount)}</strong> },
    pending ? { id: "visit", header: t("columns.fieldVisit"), cell: (row) => <div>
      <p>{formatDateDMY(row.inspection_date)}</p><p className="text-xs text-muted">{row.fo_name}</p>
    </div> } : { id: "sanctioned", header: t("columns.sanctionAmount"), align: "end", cell: (row) => <strong className="tabular-nums">{money(row.sanctioned_amount)}</strong> },
    { id: "status", header: t("columns.status"), cell: (row) => <div className="space-y-1">
      <Badge tone={decisionTone(row.approval_status_cd)}>{row.approval_status || statusLabel(row.approval_status_cd)}</Badge>
      {pending && row.approval_queue_blocker === "application_fee_due" ? <p className="text-xs font-medium text-amber-700 dark:text-amber-300">{tBlockers("applicationFeeDue")} · {money(row.application_charges_due)}</p> : null}
      {!pending ? <p className="text-xs text-muted">{[formatDateDMY(row.approval_date), row.approver_name, row.loan_account_no].filter(Boolean).join(" · ")}</p> : null}
    </div> },
  ];
  const result = outcome?.result;
  const accountId = positiveId(result?.loan_account_id) ?? (result && "loan_account" in result ? positiveId(result.loan_account?.loan_account_id) : undefined);
  const accountNo = result?.loan_account_no ?? (result && "loan_account" in result ? result.loan_account?.loan_account_no : null);
  const summary = result && "schedule_summary" in result ? result.schedule_summary : null;
  const sanctionPayment = result && "sanction_charge_payment" in result ? result.sanction_charge_payment : null;
  const awaitingFee = sanctionPayment?.payment_status === "pending_approval";
  const resultHref = result?.approval_status_cd === 1 && !awaitingFee ? disburseHref(accountId) : null;
  const resultFacts = result ? [
    [t("review.decisionId"), result.loan_approval_id],
    ...(result.approval_status_cd === 1 ? [
      [t("review.account"), accountNo ?? accountId ?? "—"],
      [t("fields.sanctionedAmount"), money(result.sanctioned_amount)],
      [t("review.outstanding"), money(result.estimated_deductions)],
      [t("review.estimatedNet"), money(result.estimated_net_disbursal_amount)],
      ...(summary ? [
        [t("review.installments"), summary.installments],
        [t("kfs.installmentAmount"), money(summary.installment_amount)],
        [t("kfs.firstDue"), formatDateDMY(summary.first_due_date)],
        [t("kfs.lastDue"), formatDateDMY(summary.final_due_date)],
        [t("kfs.totalInterest"), money(summary.total_interest)],
        [t("kfs.totalRepayment"), money(summary.amount_receivable)],
      ] : []),
    ] : []),
    ...(result.approval_status_cd === 2 && "released_deposit_freeze_ids" in result && Array.isArray(result.released_deposit_freeze_ids)
      ? [[t("review.liensReleased"), result.released_deposit_freeze_ids.length ? result.released_deposit_freeze_ids.map((id) => `#${id}`).join(", ") : "0"]] : []),
  ] : [];

  return <ModulePageShell page={approvalQueue ? loanModulePage("/approval/loan", "financeApproval.loanPage") : loanModulePage("/los/approval", "loanModule.screens.approval")}>
    {approvalQueue ? <PageHeader title={finance("pages.loan")} description={finance("loanPage.description")} /> : null}
    {outcome && result ? <section aria-live="polite" className="mb-4 space-y-3 rounded-xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 font-semibold"><CheckCircle2 className="h-4 w-4" />{t(outcome.recovered ? "review.decisionFound" : "toast.decisionSaved")}</h2>
          <p className="mt-1 text-sm text-muted">{outcome.row.application_no} · {outcome.row.member_name} · {result.approval_status || statusLabel(result.approval_status_cd)}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => {
            const id = outcome.row.loan_application_id;
            setFeeSearch(String(id)); setFeeApplication(id); setFeesOpen(true);
          }}>{tFees("history")}</Button>
          <Button size="sm" variant="ghost" onClick={() => setOutcome(null)}>{t("handoff.dismiss")}</Button>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        {resultFacts.filter(([, value]) => value != null).map(([label, value]) => <div key={label}>
          <dt className="text-xs text-muted">{label}</dt><dd className="font-semibold tabular-nums">{value}</dd>
        </div>)}
      </dl>
      {sanctionPayment ? <Alert tone={awaitingFee ? "info" : "success"}>
        <LoanFeeReceipt payment={sanctionPayment} />
        {awaitingFee ? <div className="mt-2 space-y-1">
          <p>{tFees("sanctionPending")}</p>
          <PendingLoanFeeApproval />
        </div> : null}
      </Alert> : null}
      {resultHref ? <Link href={resultHref} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-semibold text-brand-ink hover:bg-surface-muted">
        {t("handoff.goToDisbursement")} <ArrowUpRight className="h-4 w-4" />
      </Link> : result.approval_status_cd === 1 && !awaitingFee ? <p className="text-sm text-muted">{t("handoff.noVerifiedAccountId")}</p> : null}
    </section> : null}
    {Object.values(uncertain).map(({ row }) => <div key={row.loan_application_id} className="mb-3">
      <Alert tone="warning">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span>{t("review.uncertain", { application: row.application_no, id: row.loan_application_id })}</span>
          <Button variant="secondary" size="sm" onClick={() => setOpened({ row, history: false })}>{t("review.checkHistory")}</Button>
        </div>
      </Alert>
    </div>)}
    {!approvalQueue ? <nav aria-label={t("title")} className="mb-3 flex flex-wrap gap-2">
      {(["pending", "decided"] as const).map((tab) => <Button key={tab} aria-current={tab === mode ? "page" : undefined}
        variant={tab === mode ? "primary" : "secondary"} onClick={() => { if (tab !== mode) { setMode(tab); resetList(); } }}>
        {t(`tabs.${tab}`)}
      </Button>)}
    </nav> : null}
    <FilterPanel onReset={resetFilters}>
      <TextField label={tModule("search")} placeholder={t("review.search")} value={search} maxLength={150} onChange={setSearch} />
      {isHead ? <SelectField label={finance("branch")} value={branch} options={branches} placeholder={finance("allBranches")} onChange={(value) => { setBranch(value); resetList(); }} /> : null}
      {!pending ? <>
        <TextField label={t("review.applicationId")} inputMode="numeric" value={exactId} onChange={setExactId} />
        <SelectField label={t("columns.status")} value={status} placeholder={t("review.allDecisions")} options={[1, 2, 3].map((code) => ({ value: String(code), label: statusLabel(code) }))} onChange={(value) => { setStatus(value); resetList(); }} />
      </> : null}
      <DateField label={t(pending ? "review.applicationFrom" : "review.decisionFrom")} value={from} onChange={(value) => { setFrom(value); resetList(); }} />
      <DateField label={t(pending ? "review.applicationTo" : "review.decisionTo")} value={to} min={from || undefined} onChange={(value) => { setTo(value); resetList(); }} />
    </FilterPanel>
    <DataTable
      title={t(pending ? "tabs.pending" : "tabs.decided")}
      actions={<div className="flex flex-wrap gap-2">
        {approvalQueue ? <Button size="sm" variant="secondary" onClick={() => setFeesOpen(true)}>{tFees("history")}</Button> : null}
        <Button size="sm" variant="secondary" icon={RotateCw} onClick={resetList}>{common("retry")}</Button>
      </div>}
      columns={columns}
      data={invalidDate ? [] : rows}
      getRowKey={(row) => String(row.loan_approval_id ?? row.loan_application_id)}
      loading={loading && !invalidDate}
      error={invalidDate || Boolean(loadError)}
      errorMessage={invalidDate ? t("review.dateRange") : loadError || undefined}
      onRetry={invalidDate ? undefined : resetList}
      emptyTitle={t(pending ? "review.noPending" : "review.noDecisions")}
      minWidth="850px"
      pagination={{
        page, pageSize, total, pageSizeOptions: [20, 50, 100],
        onPageChange: (value) => { setLoading(true); setLoadError(""); setPage(value); },
        onPageSizeChange: (value) => { setPageSize(value); resetList(); },
      }}
      rowActions={{
        header: tModule("actions"),
        render: (row) => {
          const href = row.approval_status_cd === 1 ? disburseHref(row.loan_account_id) : null;
          return <div className="flex flex-wrap justify-end gap-2">
            <Button size="sm" variant="secondary" icon={FileText} disabled={loading || !positiveId(row.loan_application_id)} onClick={() => setOpened({ row, history: !pending })}>
              {t(pending ? "review.openApplication" : "review.viewDecision")}
            </Button>
            {href ? <Link href={href} className="inline-flex items-center gap-1 px-2 text-sm font-medium text-brand-ink underline">{t("handoff.disburseAction")} <ArrowUpRight className="h-3.5 w-3.5" /></Link> : null}
          </div>;
        },
      }}
    />
    {opened ? <LoanApprovalDrawer key={`${opened.row.loan_application_id}:${opened.row.loan_approval_id ?? "pending"}`} row={opened.row} finance={approvalQueue} history={opened.history} money={money} isHead={isHead}
      uncertain={opened.history ? undefined : uncertain[opened.row.loan_application_id]} onClose={() => setOpened(null)} onRecorded={recorded}
      onUncertain={(attempt) => { setUncertain((current) => ({ ...current, [attempt.row.loan_application_id]: attempt })); resetList(); }}
      onHistory={openHistory} onQueueRefresh={resetList} /> : null}
    <Modal open={feesOpen} size="lg" placement="right" title={tFees("history")} confirmOnClose={false} onClose={() => setFeesOpen(false)}>
      <div className="space-y-4">
        <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); setFeeApplication(positiveId(feeSearch)); }}>
          <TextField label={t("review.applicationId")} inputMode="numeric" value={feeSearch} onChange={setFeeSearch} />
          <Button type="submit" disabled={!positiveId(feeSearch)}>{tModule("search")}</Button>
        </form>
        {feesOpen && feeApplication ? <FeeHistory key={feeApplication} applicationId={feeApplication}
          memberId={outcome?.row.loan_application_id === feeApplication ? outcome.row.cust_id_primary : undefined}
          branchId={outcome?.row.loan_application_id === feeApplication ? outcome.row.branch_id : undefined}
          collectStages={["sanction"]} /> : null}
      </div>
    </Modal>
  </ModulePageShell>;
}
