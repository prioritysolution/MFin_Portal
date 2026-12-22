"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import type { ApplOption } from "@/features/master/appl-options";
import type { LoanSchemeCharge, LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";
import { fetchLoanApplicationDetail, saveCharge, saveGuarantor, saveMortgage, saveProject } from "../../services/los-client";
import type { LoanApplicationDetail } from "../../types/los.types";
import { useLoanApplicableSlab } from "../hooks/useLoanApplicableSlab";
import { useLoanQuotation } from "../hooks/useLoanQuotation";
import { apiDateToIso } from "@/lib/date-format";
import { LoanChargesSection } from "./LoanChargesSection";
import { LoanDepositLiens } from "./LoanDepositLiens";
import { LoanGuarantorSection } from "./LoanGuarantorSection";
import { LoanMortgageSection } from "./LoanMortgageSection";
import { emptyProjectDraft, LoanProjectsSection, projectExtraFields, projectIncomePayload } from "./LoanProjectsSection";

type Section = "charges" | "guarantor" | "mortgage" | "projects" | "liens";
const sections: Section[] = ["charges", "guarantor", "mortgage", "projects", "liens"];

/** Mounted with a key equal to the reconciled application ID. No unsaved
 * group-level child data is copied into a member application. */
export function LoanBatchChildren({ applicationId, memberId, batchId, scheme, schemeCharges, schemeChargesLoading, relationshipOptions, onBusyChange, recoveryScope = null, canApproveProject = false }: {
  applicationId: number;
  memberId: number;
  batchId: number;
  recoveryScope?: string | null;
  canApproveProject?: boolean;
  scheme: LoanSchemeSetup | null;
  schemeCharges: LoanSchemeCharge[];
  schemeChargesLoading: boolean;
  relationshipOptions: ApplOption[];
  onBusyChange: (busy: boolean) => void;
}) {
  const t = useTranslations("los.applications.workspace");
  const [section, setSection] = useState<Section>("charges");
  const [detail, setDetail] = useState<LoanApplicationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [blocked, setBlocked] = useState(false);
  const [approvalBusy, setApprovalBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState(() => emptyProjectDraft());
  const [generation, setGeneration] = useState(0);
  const applicationDate = (apiDateToIso(detail?.application_date) ?? "").slice(0, 10);
  const { resolution } = useLoanApplicableSlab({ schemeId: detail?.scheme_id ?? null, amount: detail?.appl_amount ?? 0, applicationDate });
  const { quotation, previewLoading } = useLoanQuotation({ applicationId, principal: detail?.appl_amount ?? 0, tenure: detail?.appl_tenure ?? 0, scheme, slab: resolution.slab, applicationDate, memberId: detail?.cust_id_primary, purposeId: detail?.purpose_id, scope: `${detail?.branch_id ?? ""}:${memberId}` });
  const lock = useRef(false);
  const read = useCallback(async (signal?: AbortSignal) => {
    const record = await fetchLoanApplicationDetail(applicationId, signal);
    if (record.application_id !== applicationId || record.cust_id_primary !== memberId || record.batch_id !== batchId || record.cust_type_cd !== 2) throw new Error("Identity mismatch");
    return record;
  }, [applicationId, memberId, batchId]);
  useEffect(() => {
    const controller = new AbortController();
    read(controller.signal).then((record) => {
      if (!controller.signal.aborted) { setDetail(record); setDraft(emptyProjectDraft(String(record.appl_amount))); }
    }).catch(() => { if (!controller.signal.aborted) setError(t("memberBatch.reconcile")); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [read, t]);

  const refresh = async () => {
    if (lock.current) return;
    lock.current = true; setLoading(true); onBusyChange(true);
    try {
      const record = await read();
      setDetail(record); setBlocked(false); setDraft(emptyProjectDraft(String(record.appl_amount))); setGeneration((v) => v + 1); setError(null);
    } catch { setError(t("memberBatch.reconcile")); }
    finally { lock.current = false; setLoading(false); onBusyChange(false); }
  };
  const mutate = async (action: () => Promise<unknown>) => {
    if (lock.current || blocked || !detail) throw new Error(t("memberBatch.refreshChildren"));
    lock.current = true; setLoading(true); onBusyChange(true); setError(null);
    try {
      await action();
      setDetail(await read());
    } catch {
      // The operation may have committed. Never resend automatically. Require
      // a fresh verified read and explicit review of saved records first.
      setBlocked(true); setError(t("memberBatch.childUncertain"));
      throw new Error(t("memberBatch.childUncertain"));
    } finally { lock.current = false; setLoading(false); onBusyChange(false); }
  };
  const disabled = loading || blocked;
  return <div className="space-y-3">
    <h2 className="font-semibold">{t("memberBatch.memberApplication", { id: applicationId })}</h2>
    {error ? <Alert tone="error">{error}</Alert> : null}
    {loading ? <p role="status" className="text-sm text-muted">{t("memberBatch.loading")}</p> : null}
    {blocked || (!loading && !detail) ? <Button disabled={loading} onClick={refresh}>{t("memberBatch.refreshChildren")}</Button> : null}
    {detail ? <>
      <nav className="flex flex-wrap gap-2" aria-label={t("sections.navAria")}>
        {sections.map((key) => <Button key={key} size="sm" variant="secondary" disabled={loading || approvalBusy} aria-pressed={section === key} onClick={() => setSection(key)}>{t(`sections.${key}`)}</Button>)}
      </nav>
      {section === "charges" ? <LoanChargesSection key={`charges-${generation}`} applicationId={applicationId} quotations={quotation?.serverDetails ? [{ quote: quotation.serverDetails }] : []} quoteLoading={previewLoading || resolution.status === "loading"} schemeCharges={schemeCharges} schemeChargesLoading={schemeChargesLoading} persistedCharges={detail.charges ?? []} pendingCharges={[]} principalAmount={detail.appl_amount} savingChild={disabled} onAddPendingCharge={() => undefined} onRemovePendingCharge={() => undefined} onAddPersistedCharge={(input) => mutate(() => saveCharge({ ...input, application_id: applicationId }, "add"))} onDeletePersistedCharge={(id) => mutate(() => saveCharge({ loan_charge_id: id, tr_status_cd: 5 }, "status"))} /> : null}
      {section === "liens" ? <LoanDepositLiens applicationId={applicationId} detail={detail} recoveryScope={recoveryScope} /> : null}
      {section === "guarantor" ? <LoanGuarantorSection key={`guarantor-${generation}`} applicationId={applicationId} branchId={detail.branch_id} primaryMemberId={memberId} joint1Id={detail.cust_id_joint1} joint2Id={detail.cust_id_joint2} principalAmount={detail.appl_amount} otherBorrowerIds={(detail.members ?? []).map((member) => member.customer_id)} isGuarantorRequired={scheme?.isGuarantorReqd ?? null} relationshipOptions={relationshipOptions} persistedGuarantors={detail.guarantors ?? []} pendingGuarantors={[]} savingChild={disabled} onAddPendingGuarantor={() => undefined} onRemovePendingGuarantor={() => undefined} onAddPersistedGuarantor={(input) => mutate(() => saveGuarantor({ ...input, application_id: applicationId }, "add"))} onReleasePersistedGuarantor={(id) => mutate(() => saveGuarantor({ loan_guarantor_id: id }, "status"))} /> : null}
      {section === "mortgage" ? <LoanMortgageSection key={`mortgage-${generation}`} applicationId={applicationId} isMortgageRequired={scheme?.isMortgageReqd ?? null} principalAmount={detail.appl_amount} persistedMortgages={detail.mortgages ?? []} pendingMortgages={[]} savingChild={disabled} onAddPendingMortgage={() => undefined} onRemovePendingMortgage={() => undefined} onAddPersistedMortgage={(input) => mutate(() => saveMortgage({ ...input, application_id: applicationId }, "add"))} onReleasePersistedMortgage={(id) => mutate(() => saveMortgage({ mortgage_id: id }, "status"))} /> : null}
      {section === "projects" ? <LoanProjectsSection key={`projects-${generation}`} memberId={memberId} applicationId={applicationId} persistedProject={detail.project} canApproveProject={canApproveProject} onApprovalBusyChange={(busy) => { setApprovalBusy(busy); onBusyChange(busy); }} onProjectRefreshed={(project) => setDetail((current) => current ? { ...current, project } : current)} draft={draft} onChangeDraft={setDraft} savingChild={disabled} onSavePersistedProject={(d) => mutate(() => saveProject({ ...(detail.project ? { project_id: detail.project.project_id } : { application_id: applicationId }), project_name: d.projectName.trim(), project_category: d.projectCategory.trim() || undefined, business_activity: d.businessActivity.trim() || undefined, project_address: d.memberLocId ? undefined : d.projectAddress.trim() || undefined, ...projectExtraFields(d), total_project_cost: d.totalProjectCost ? Number(d.totalProjectCost) : undefined, applicant_contribution: d.applicantContribution ? Number(d.applicantContribution) : undefined, other_funding: d.otherFunding ? Number(d.otherFunding) : undefined, proposed_loan_amount: d.proposedLoanAmount ? Number(d.proposedLoanAmount) : undefined, ...projectIncomePayload(d, detail.project), existing_monthly_income: d.existingMonthlyIncome ? Number(d.existingMonthlyIncome) : undefined }, detail.project ? "edit" : "add"))} /> : null}
    </> : null}
  </div>;
}
