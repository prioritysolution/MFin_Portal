"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { DateField, SelectField, TextAreaField, TextField } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { fetchApplOptions, type ApplOption } from "@/features/master/appl-options";
import { LOAN_REPAY_SCHEDULE_OPT_GRP_ID } from "@/features/master/loan-schemes/constants";
import { formatDateDMY } from "@/lib/date-format";
import { fetchLoanApplicationDetail, fetchLoanApprovals, fetchSanctionPreview, isLosClientError, submitLoanApproval } from "../services/los-client";
import { feePaymentInput, type LoanFeeChoice } from "../utils/loan-fees";
import { LoanFeePayment } from "./LoanFeePayment";
import type { LoanApprovalAddResult, LoanApprovalRow, LoanSanctionPreviewQuery, LoanSanctionPreviewResult } from "../types/los.types";
import { extractInspectionFieldErrors } from "../utils/field-verification";
import { buildApprovalSubmitPayload, buildSanctionTermsKey, canSubmitLoanApprovalDecision, isSanctionPreviewConsistent, sanctionReviewSnapshot, type SanctionTermsDraft } from "../utils/sanction-preview";
import { ApprovalFacts, LoanSanctionPreviewPanel } from "./LoanSanctionPreviewPanel";

function DrawerSectionLoading() {
  const t = useTranslations("loanModule.screens.approval");
  return <p role="status" className="rounded-lg border border-border bg-surface-muted/40 p-4 text-sm text-muted">{t("dossier.loadingDossier")}</p>;
}

const Dossier = dynamic(() => import("./LoanApprovalDossier").then((module) => module.LoanApprovalDossier), { loading: DrawerSectionLoading });
const FeeHistory = dynamic(() => import("./LoanFeeHistory").then((module) => module.LoanFeeHistory), { loading: DrawerSectionLoading });
const decisionLabels = { 1: "review.approved", 2: "review.rejected", 3: "review.revision" } as const;
export type ApprovalDecision = keyof typeof decisionLabels;
export type ApprovalOutcome = LoanApprovalAddResult | LoanApprovalRow;
export type PendingApprovalOutcome = {
  row: LoanApprovalRow;
  baseline: number[] | null;
};
type Failure = { message: string; fields: Record<string, string> };
type Section = "application" | "terms" | "fees" | "decision";

function previewQuery(terms: SanctionTermsDraft): LoanSanctionPreviewQuery {
  const numeric = (value: string) => value.trim() || undefined;
  return {
    application_id: terms.applicationId,
    sanctioned_amount: numeric(terms.sanctionedAmount),
    interest_rate: numeric(terms.interestRate),
    loan_duration: numeric(terms.loanDuration),
    repay_schedule_cd: numeric(terms.repayScheduleCd),
    moratorium_days: numeric(terms.moratoriumDays),
    first_due_date: terms.firstDueDate || undefined,
  };
}

function failure(error: unknown, fallback: string): Failure {
  return isLosClientError(error)
    ? { message: error.message, fields: extractInspectionFieldErrors(error.details) }
    : { message: error instanceof Error ? error.message : fallback, fields: {} };
}

async function decisionHistory(applicationId: number, signal?: AbortSignal) {
  const rows: LoanApprovalRow[] = [];
  let page = 1;
  while (true) {
    const result = await fetchLoanApprovals({ application_id: applicationId, pending_only: false, page, per_page: 100 }, false, signal);
    rows.push(...result.items.filter((item) => item.loan_application_id === applicationId && Number(item.loan_approval_id) > 0));
    if (!result.meta.has_more) return rows;
    if (result.meta.page !== page || page >= result.meta.last_page) throw new Error("Invalid decision history pagination");
    page += 1;
  }
}

export function LoanApprovalDrawer({ row, finance, history, money, uncertain, onClose, onUncertain, onRecorded, onHistory, onQueueRefresh, isHead }: {
  row: LoanApprovalRow;
  finance: boolean;
  isHead?: boolean;
  history: boolean;
  money: (value: number | string | null | undefined) => string;
  uncertain: PendingApprovalOutcome | undefined;
  onClose: () => void;
  onUncertain: (attempt: PendingApprovalOutcome) => void;
  onRecorded: (row: LoanApprovalRow, result: ApprovalOutcome, recovered?: boolean) => void;
  onHistory: (applicationId: number) => void;
  onQueueRefresh: () => void;
}) {
  const t = useTranslations("loanModule.screens.approval");
  const tFees = useTranslations("loanFees");
  const tBlockers = useTranslations("loanApprovalBlockers");
  const [feeChoice, setFeeChoice] = useState<LoanFeeChoice | null>(null);
  const [borrowerId, setBorrowerId] = useState(row.cust_id_primary || null);
  const decided = history || Boolean(row.loan_approval_id) || Boolean(row.approval_status_cd);
  const [section, setSection] = useState<Section>(decided || uncertain ? "decision" : "application");
  const [viewedApplication, setViewedApplication] = useState(!decided && !uncertain);
  const [draft, setDraft] = useState<SanctionTermsDraft>(() => ({
    applicationId: row.loan_application_id,
    sanctionedAmount: "",
    interestRate: "",
    loanDuration: "",
    repayScheduleCd: "",
    moratoriumDays: "",
    firstDueDate: "",
  }));
  const [preview, setPreview] = useState<LoanSanctionPreviewResult | null>(null);
  const [previewedKey, setPreviewedKey] = useState("");
  const [previewError, setPreviewError] = useState<Failure | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [options, setOptions] = useState<ApplOption[]>([]);
  const [decision, setDecision] = useState<ApprovalDecision>(1);
  const [remarks, setRemarks] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [restriction, setRestriction] = useState(false);
  const [submitError, setSubmitError] = useState<Failure | null>(null);
  const [recoveryMessage, setRecoveryMessage] = useState("");
  const writeLock = useRef(false);
  const recoveryAbort = useRef<AbortController | null>(null);
  const canDecide = !decided && !restriction && row.can_approve !== false && row.can_approve !== 0 &&
    preview?.can_approve !== false && preview?.can_approve !== 0;
  const enabled = !decided && !uncertain;
  const termsKey = buildSanctionTermsKey(draft);

  function updateDraft(field: keyof Omit<SanctionTermsDraft, "applicationId">, value: string) {
    setDraft((current) => ({ ...current, [field]: value }));
    setPreviewError(null);
    setSubmitError(null);
  }

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoadingPreview(true);
      setPreviewError(null);
      fetchSanctionPreview(previewQuery(draft), finance, controller.signal)
        .then((result) => {
          if (!controller.signal.aborted) {
            setPreview(result);
            setPreviewedKey(termsKey);
          }
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) {
            setPreviewError(failure(error, t("review.previewUnavailable")));
            setPreviewedKey("");
          }
        })
        .finally(() => { if (!controller.signal.aborted) setLoadingPreview(false); });
    }, 300);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [draft, enabled, finance, refresh, termsKey, t]);

  useEffect(() => {
    if (decided) return;
    const controller = new AbortController();
    fetchApplOptions(LOAN_REPAY_SCHEDULE_OPT_GRP_ID, false, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setOptions(data); })
      .catch(() => {});
    return () => controller.abort();
  }, [decided]);

  useEffect(() => () => recoveryAbort.current?.abort(), []);
  useEffect(() => {
    if (decided || row.cust_id_primary) return;
    const controller = new AbortController();
    fetchLoanApplicationDetail(row.loan_application_id, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setBorrowerId(result.cust_id_primary || null); }).catch(() => {});
    return () => controller.abort();
  }, [decided, row.cust_id_primary, row.loan_application_id]);

  const scheduleOptions = (["daily", "weekly", "monthly", "balloon"] as const).map((key, index) => ({
    value: String(index + 1),
    label: options.find((option) => option.optCode === index + 1)?.optDescription || t(`fields.scheduleOptions.${key}`),
  }));
  const scheduleLabel = (code: number | null | undefined) => scheduleOptions.find((option) => option.value === String(code))?.label ?? "—";
  const currentPreview = previewedKey === termsKey ? preview : null;
  const sanctionDue = currentPreview?.sanction_charges_total ?? 0;
  const feeKey = `${termsKey}:${sanctionDue}`;
  const sanctionPayment = feePaymentInput(sanctionDue, feeKey, feeChoice);
  const ready = useMemo(() => canSubmitLoanApprovalDecision({
    decisionCd: 1, remarks: "", preview: currentPreview, previewedTermsKey: previewedKey,
    currentTermsKey: termsKey, loadingPreview, submitting: false,
  }).allowed, [currentPreview, loadingPreview, previewedKey, termsKey]);
  const reviewable = enabled && canDecide && !busy && (decision === 1
    ? ready && !previewError && (!sanctionDue || Boolean(sanctionPayment)) : Boolean(remarks.trim()));
  const setFailure = (error: unknown) => setSubmitError(failure(error, t("review.saveFailed")));

  async function recordDecision() {
    if (writeLock.current || !confirming || !reviewable) return;
    writeLock.current = true;
    setBusy(true);
    setSubmitError(null);
    let attempt: PendingApprovalOutcome | null = null;
    try {
      const history = await decisionHistory(row.loan_application_id).catch(() => null);
      let reviewed = currentPreview;
      if (decision === 1) {
        const fresh = await fetchSanctionPreview(previewQuery(draft), finance);
        const ready = canSubmitLoanApprovalDecision({
          decisionCd: 1, remarks, preview: fresh, previewedTermsKey: termsKey,
          currentTermsKey: termsKey, loadingPreview: false, submitting: false,
        }).allowed;
        if (!ready || !currentPreview || sanctionReviewSnapshot(fresh) !== sanctionReviewSnapshot(currentPreview)) {
          setFeeChoice(null);
          setPreview(fresh);
          setPreviewedKey(termsKey);
          setSection("terms");
          setConfirming(false);
          setSubmitError({ message: t("review.previewChanged"), fields: {} });
          return;
        }
        reviewed = fresh;
      }
      const payload = buildApprovalSubmitPayload({ applicationId: row.loan_application_id, decisionCd: decision, preview: reviewed, remarks, sanctionPayment });
      attempt = {
        row,
        baseline: history?.map((item) => Number(item.loan_approval_id)) ?? null,
      };
      const result = await submitLoanApproval(payload, finance);
      onRecorded(row, result);
    } catch (error) {
      setConfirming(false);
      setFailure(error);
      if (isLosClientError(error) && error.status === 403) setRestriction(true);
      if (attempt && (!isLosClientError(error) || error.status === 0 || error.status >= 500 || error.status === 408)) {
        onUncertain(attempt);
        setSection("decision");
      } else if (decision === 1) {
        setRefresh((value) => value + 1);
      }
    } finally {
      writeLock.current = false;
      setBusy(false);
    }
  }

  async function recover() {
    if (!uncertain || recoveryAbort.current) return;
    const controller = new AbortController();
    recoveryAbort.current = controller;
    setRecoveryBusy(true);
    setRecoveryMessage("");
    try {
      const history = await decisionHistory(row.loan_application_id, controller.signal);
      if (controller.signal.aborted) return;
      const baseline = uncertain.baseline;
      const newer = baseline ? history.filter((item) => !baseline.includes(Number(item.loan_approval_id))) : [];
      // A single new record identifies the saved outcome even if another approver acted.
      if (newer.length === 1) {
        onRecorded(row, newer[0], true);
        return;
      }
      setRecoveryMessage(t(!baseline || newer.length > 1 ? "review.recoveryReviewHistory" : "review.recoveryNotFound"));
    } catch (error) {
      if (!controller.signal.aborted) setRecoveryMessage(failure(error, t("review.detailsUnavailable")).message);
    } finally {
      recoveryAbort.current = null;
      if (!controller.signal.aborted) setRecoveryBusy(false);
    }
  }

  function close() {
    if (writeLock.current) return;
    if (confirming) setConfirming(false);
    else onClose();
  }

  const pendingDecision = section === "decision" && enabled && canDecide;
  const currentError = submitError ?? (section === "terms" ? previewError : null);
  const fields = currentError?.fields ?? {};
  const approvedTitle = t("actions.approveSubmit");
  const actionLabel = decision === 1 ? approvedTitle : t(decision === 2 ? "actions.rejectSubmit" : "actions.revisionSubmit");
  const tabs = decided ? ["application", "fees", "decision"] as const : ["application", "terms", "fees", "decision"] as const;
  return <Modal
    open
    placement="right"
    size="lg"
    title={`${t("columns.appNo")} ${row.application_no}`}
    subtitle={[row.member_name, row.member_code, row.group_name, row.scheme_name].filter(Boolean).join(" · ")}
    confirmOnSave={false}
    confirmOnClose={false}
    onClose={close}
    footer={<div className="flex w-full flex-wrap items-center justify-between gap-2">
      <Button variant="secondary" disabled={busy} onClick={close}>{confirming ? t("review.back") : t("review.close")}</Button>
      {confirming ? <Button variant={decision === 2 ? "danger" : "primary"} loading={busy} disabled={!reviewable} onClick={() => void recordDecision()}>{actionLabel}</Button>
        : pendingDecision ? <Button disabled={!reviewable} onClick={() => { setSubmitError(null); setConfirming(true); }}>{t("review.confirmTitle")}</Button>
        : !decided && !uncertain && section !== "decision" ? <Button onClick={() => setSection(section === "application" ? "terms" : "decision")}>{t(section === "application" ? "sections.sanctionTerms" : "sections.committeeDecision")}</Button> : null}
    </div>}
  >
    <div className="space-y-4">
      {currentError ? <Alert tone="error">
        <p>{currentError.message}</p>
        {Object.keys(fields).length ? <ul className="mt-1 list-inside list-disc">{Object.entries(fields).map(([key, value]) => <li key={key}>{value}</li>)}</ul> : null}
      </Alert> : null}
      {confirming ? <section className="space-y-4">
        <h3 className="text-lg font-semibold">{actionLabel}</h3>
        <Alert tone={decision === 2 ? "warning" : "info"}>{t(decision === 1 ? "modal.footerHint" : decision === 2 ? "review.rejectEffect" : "review.revisionEffect")}</Alert>
        {decision === 1 && currentPreview ? <ApprovalFacts facts={[
          { label: t("fields.sanctionedAmount"), value: money(currentPreview.sanctioned_amount) },
          { label: t("fields.interestRate"), value: `${currentPreview.interest_rate}%` },
          { label: t("kfs.tenureSchedule"), value: `${currentPreview.loan_duration} · ${scheduleLabel(currentPreview.repay_schedule_cd)}` },
          { label: t("fields.moratoriumDays"), value: currentPreview.moratorium_days },
          { label: t("review.anchor"), value: formatDateDMY(currentPreview.schedule_anchor_date) },
          { label: t("kfs.firstDue"), value: formatDateDMY(currentPreview.first_due_date) },
          { label: t("kfs.totalRepayment"), value: money(currentPreview.total_repayable) },
          { label: t("review.outstanding"), value: money(currentPreview.total_deductions) },
          { label: t("review.estimatedNet"), value: money(currentPreview.net_disbursal_amount) },
          ...(sanctionPayment ? [{ label: tFees("sanctionPayment"), value: `${money(sanctionDue)} · ${tFees(sanctionPayment.payment_mode_cd === 4 ? "savings" : "cash")}${sanctionPayment.sb_account_id ? ` · #${sanctionPayment.sb_account_id}` : ""}` }] : []),
        ]} /> : null}
        {remarks.trim() ? <p className="whitespace-pre-wrap rounded-lg border border-border p-3 text-sm">{remarks.trim()}</p> : null}
      </section> : <>
        <nav aria-label={t("title")} className="flex flex-wrap gap-1 rounded-lg border border-border bg-surface-muted p-1">
          {tabs.map((tab) => <button key={tab} type="button" aria-current={section === tab ? "step" : undefined}
            onClick={() => {
              if (tab === "application") setViewedApplication(true);
              setSection(tab);
            }}
            className={`flex-1 rounded-md px-3 py-2 text-sm font-semibold focus-visible:outline-2 ${section === tab ? "bg-surface text-brand-ink shadow-sm" : "text-muted hover:bg-surface/70"}`}>
            {tab === "fees" ? tFees("history") : t(tab === "application" ? "columns.appNo" : tab === "terms" ? "sections.sanctionTerms" : decided ? "columns.status" : "sections.committeeDecision")}
          </button>)}
        </nav>
        {uncertain ? <Alert tone="warning">
          <p>{t("review.uncertain", { application: row.application_no, id: row.loan_application_id })}</p>
          {recoveryMessage ? <p className="mt-2" role="status">{recoveryMessage}</p> : null}
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="secondary" size="sm" loading={recoveryBusy} onClick={() => void recover()}>{t("review.checkHistory")}</Button>
            {finance ? <Link href={`/los/approval?application_id=${row.loan_application_id}`} className="rounded-lg px-3 py-2 text-sm font-semibold text-brand-ink underline">
              {t("review.openHistory")}
            </Link> : <Button variant="ghost" size="sm" onClick={() => onHistory(row.loan_application_id)}>{t("review.openHistory")}</Button>}
          </div>
        </Alert> : null}
        {viewedApplication ? <div hidden={section !== "application"}><Dossier row={row} money={money} /></div> : null}
        {section === "fees" ? <FeeHistory applicationId={row.loan_application_id} memberId={borrowerId}
          branchId={row.branch_id} collectStages={decided ? row.approval_status_cd === 1 && row.can_approve !== false && row.can_approve !== 0 ? ["sanction"] : [] : ["application"]}
          onUpdate={() => { setPreviewedKey(""); setRefresh((value) => value + 1); onQueueRefresh(); }} /> : null}
        {section === "terms" && !decided ? <div className="space-y-4">
          <section className="space-y-3 rounded-xl border border-border p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">{t("sections.sanctionTerms")}</h3>
              <Button variant="secondary" size="sm" disabled={!enabled || loadingPreview} onClick={() => { setPreviewedKey(""); setRefresh((value) => value + 1); }}>{t("review.refreshPreview")}</Button>
            </div>
            <p className="text-sm text-muted">{t("review.defaultTerms")}</p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <TextField label={t("fields.sanctionedAmount")} value={draft.sanctionedAmount} inputMode="decimal" disabled={!enabled || !canDecide} maxLength={16} placeholder={currentPreview ? String(currentPreview.sanctioned_amount) : undefined} error={fields.sanctioned_amount} onChange={(value) => updateDraft("sanctionedAmount", value)} />
              <TextField label={t("fields.interestRate")} value={draft.interestRate} inputMode="decimal" disabled={!enabled || !canDecide} maxLength={6} placeholder={currentPreview ? String(currentPreview.interest_rate) : undefined} error={fields.interest_rate} onChange={(value) => updateDraft("interestRate", value)} />
              <TextField label={t("fields.duration")} value={draft.loanDuration} inputMode="numeric" disabled={!enabled || !canDecide} maxLength={4} placeholder={currentPreview ? String(currentPreview.loan_duration) : undefined} error={fields.loan_duration} onChange={(value) => updateDraft("loanDuration", value)} />
              <SelectField label={t("fields.repaySchedule")} value={draft.repayScheduleCd} disabled={!enabled || !canDecide} placeholder={t("review.useDefault")} options={scheduleOptions} error={fields.repay_schedule_cd} onChange={(value) => updateDraft("repayScheduleCd", value)} />
              <TextField label={t("fields.moratoriumDays")} value={draft.moratoriumDays} inputMode="numeric" disabled={!enabled || !canDecide} maxLength={4} placeholder={currentPreview ? String(currentPreview.moratorium_days) : undefined} error={fields.moratorium_days} onChange={(value) => updateDraft("moratoriumDays", value)} />
              <DateField label={t("review.anchor")} value={draft.firstDueDate} disabled={!enabled || !canDecide} error={fields.first_due_date} onChange={(value) => updateDraft("firstDueDate", value)} />
            </div>
          </section>
          {enabled && !currentPreview && !previewError ? <p className="text-sm text-muted" role="status">{t("review.calculating")}</p> : null}
          {currentPreview ? <>
            {currentPreview.sanction_blockers?.length ? <Alert tone="warning"><ul className="list-inside list-disc">{currentPreview.sanction_blockers.map((blocker, index) => <li key={index}>{blocker}</li>)}</ul></Alert> : null}
            {currentPreview.sanction_blocker_details?.length ? <div className="space-y-2">{currentPreview.sanction_blocker_details.map((item, index) => {
              if (!item || typeof item !== "object" || typeof item.code !== "string") return null;
              const code = item.code;
              const known = ["application_fee_due", "project_feasibility_pending", "project_details_required", "bureau_verification_unavailable"].includes(code);
              if (!known) return null;
              const name = code === "application_fee_due" ? "applicationFeeDue" : code === "project_feasibility_pending" ? "projectFeasibility" : code === "project_details_required" ? "projectRequired" : "bureauUnavailable";
              return <div key={`${code}-${index}`} className="space-y-2 rounded-lg border border-amber-200 bg-amber-50/50 p-3 text-sm dark:border-amber-900 dark:bg-amber-950/20">
                <p className="font-semibold">{tBlockers(name)}{code === "application_fee_due" && item.amount_due != null ? ` · ${money(item.amount_due)}` : ""}</p>
                {item.message && !currentPreview.sanction_blockers?.includes(item.message) ? <p>{item.message}</p> : null}
                {code === "bureau_verification_unavailable" ? <><p>{tBlockers("bureauHelp")}</p>{isHead ? <Link href="/master/org-settings?tab=general" className="inline-block font-semibold text-brand-ink underline">{tBlockers("openGeneralSettings")}</Link> : null}</> : code === "application_fee_due" ? <><p>{tBlockers("feePermission")}</p><Button type="button" size="sm" variant="secondary" onClick={() => setSection("fees")}>{tFees("history")}</Button></> : <>
                  {Array.isArray(item.project_ids) && item.project_ids.length ? <p>{tBlockers("projectIds")} {item.project_ids.map((id) => `#${id}`).join(", ")}</p> : null}
                  <p>{tBlockers(code === "project_feasibility_pending" ? "feasibilityHelp" : "projectHelp")}</p>
                  <Link href={`/los/applications/${row.loan_application_id}/edit?section=projects`} className="inline-block font-semibold text-brand-ink underline">{tBlockers("openProject")}</Link>
                </>}
              </div>;
            })}</div> : null}
            {currentPreview.sanction_ready === true && !isSanctionPreviewConsistent(currentPreview) ? <Alert tone="error">{t("modal.financialMismatch")}</Alert> : null}
            <LoanSanctionPreviewPanel key={termsKey} preview={currentPreview} ready={ready} money={money} scheduleLabel={scheduleLabel(currentPreview.repay_schedule_cd)} />
          </> : null}
        </div> : null}
        {section === "decision" && decided ? <section className="space-y-3">
          <ApprovalFacts facts={[
            { label: t("review.decisionId"), value: row.loan_approval_id },
            { label: t("columns.status"), value: row.approval_status || t(decisionLabels[row.approval_status_cd as ApprovalDecision] ?? "columns.status") },
            { label: t("columns.approver"), value: row.approver_name },
            { label: t("review.decisionDate"), value: formatDateDMY(row.approval_date) },
            ...(row.approval_status_cd === 1 ? [
              { label: t("review.account"), value: row.loan_account_no ?? row.loan_account_id },
              { label: t("fields.sanctionedAmount"), value: money(row.sanctioned_amount) },
              { label: t("fields.interestRate"), value: row.interest_rate == null ? null : `${row.interest_rate}%` },
              { label: t("kfs.tenureSchedule"), value: row.loan_duration == null ? null : `${row.loan_duration} · ${scheduleLabel(row.repay_schedule_cd)}` },
              { label: t("kfs.firstDue"), value: formatDateDMY(row.first_due_date) },
              { label: t("kfs.lastDue"), value: formatDateDMY(row.final_due_date) },
              { label: t("review.outstanding"), value: money(row.estimated_deductions) },
              { label: t("review.estimatedNet"), value: money(row.estimated_net_disbursal_amount) },
            ] : []),
          ]} />
          {row.remarks || row.rejection_reason ? <p className="whitespace-pre-wrap rounded-lg border border-border p-3 text-sm">{row.remarks || row.rejection_reason}</p> : null}
        </section> : null}
        {section === "decision" && !canDecide && !decided ? <Alert tone="info">{t("review.readOnly")}</Alert> : null}
        {pendingDecision ? <section className="space-y-4 rounded-xl border border-border p-4">
          <h3 className="font-semibold">{t("sections.committeeDecision")}</h3>
          <fieldset className="grid gap-2 sm:grid-cols-3" aria-label={t("sections.committeeDecision")}>
            {([1, 3, 2] as const).map((code) => <label key={code} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2.5 text-sm font-medium ${decision === code ? "border-brand-ink bg-surface-muted" : "border-border"}`}>
              <input type="radio" name="loan-approval-choice" checked={decision === code} onChange={() => { setDecision(code); setSubmitError(null); }} />
              {t(code === 1 ? "review.approve" : code === 2 ? "review.reject" : "review.return")}
            </label>)}
          </fieldset>
          {decision === 1 && !ready ? <Alert tone="warning">
            <p>{previewError?.message || currentPreview?.sanction_blockers?.join(" · ") || t("review.verifyTerms")}</p>
            <Button variant="secondary" size="sm" className="mt-2" onClick={() => setSection("terms")}>{t("sections.sanctionTerms")}</Button>
          </Alert> : null}
          {decision === 1 && ready && sanctionDue > 0 ? <LoanFeePayment key={feeKey} stage="sanction" amount={sanctionDue}
            memberId={borrowerId} branchId={row.branch_id} quoteKey={feeKey} choice={feeChoice} onChange={setFeeChoice}
            disabled={busy} error={fields["sanction_charge_payment"]} /> : null}
          <TextAreaField label={t("fields.remarks")} value={remarks} onChange={setRemarks} rows={3} maxLength={500} required={decision !== 1}
            hint={decision === 1 ? undefined : t("modal.remarksRequired")} error={fields.remarks} placeholder={t("fields.remarksPlaceholder")} />
        </section> : null}
      </>}
    </div>
  </Modal>;
}
