"use client";

import { useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { apiDateToIso, formatDateDMY } from "@/lib/date-format";
import {
  fetchLoanApplicationDetail,
  fetchLoanApplicationTimeline,
  fetchLoanInspections,
  getLoanInspectionPhotoUrl,
  isLosClientError,
} from "../services/los-client";
import type { LoanApplicationDetail, LoanApplicationTimelineEvent, LoanApprovalRow, LoanInspectionRow } from "../types/los.types";

function DossierSectionLoading() {
  const t = useTranslations("loanModule.screens.approval");
  return <p role="status" className="text-sm text-muted">{t("dossier.loadingDossier")}</p>;
}

const Timeline = dynamic(() => import("./LoanLifecycleTimeline").then((module) => module.LoanLifecycleTimeline), { loading: DossierSectionLoading });
const CreditHistory = dynamic(() => import("./CreditAssessmentHistory").then((module) => module.CreditAssessmentHistory), { loading: DossierSectionLoading });

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
    <h3 className="text-sm font-semibold">{title}</h3>
    {children}
  </section>;
}

function latestVisit(detail: LoanApplicationDetail | null, row: LoanApprovalRow) {
  const inspections = detail?.inspections ?? [];
  if (row.inspection_id != null) {
    return inspections.find((inspection) => Number(inspection.inspection_id) === Number(row.inspection_id)) ?? null;
  }
  return inspections
    .filter((inspection) => inspection.inspection_id && (!inspection.customer_id ||
      !detail?.cust_id_primary || Number(inspection.customer_id) === Number(detail.cust_id_primary)))
    .sort((left, right) => {
      const byDate = (apiDateToIso(right.inspection_date) ?? "").localeCompare(apiDateToIso(left.inspection_date) ?? "");
      return byDate || Number(right.inspection_id) - Number(left.inspection_id);
    })[0] ?? null;
}

export function LoanApprovalDossier({ row, money }: {
  row: LoanApprovalRow;
  money: (value: number | string | null | undefined) => string;
}) {
  const t = useTranslations("loanModule.screens.approval");
  const common = useTranslations("common");
  const household = useTranslations("los.applications.workspace.householdContract");
  const lifecycle = useTranslations("loanModule.screens.tracking.lifecycle");
  const project = useTranslations("los.applications.workspace.projects");
  const [detail, setDetail] = useState<LoanApplicationDetail | null>(null);
  const [visit, setVisit] = useState<LoanInspectionRow | null>(null);
  const [visitLoading, setVisitLoading] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [visitError, setVisitError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [activityOpen, setActivityOpen] = useState(false);
  const [creditOpen, setCreditOpen] = useState(false);
  const [events, setEvents] = useState<LoanApplicationTimelineEvent[] | null>(null);
  const [activityError, setActivityError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      let saved: LoanApplicationDetail | null = null;
      try {
        saved = await fetchLoanApplicationDetail(row.loan_application_id, controller.signal);
        if (!controller.signal.aborted) setDetail(saved);
      } catch (error) {
        if (!controller.signal.aborted) setError(isLosClientError(error) ? error.message : t("review.detailsUnavailable"));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
      if (controller.signal.aborted) return;
      try {
        let latest = latestVisit(saved, row);
        if ((!latest || latest.verification_details === undefined) && row.inspection_id) {
          const response = await fetchLoanInspections({
            application_id: row.loan_application_id,
            inspection_id: Number(row.inspection_id),
            pending_only: false,
            per_page: 1,
          }, controller.signal);
          latest = response.items.find((item) => Number(item.inspection_id) === Number(row.inspection_id)) ?? latest;
        }
        if (!controller.signal.aborted) setVisit(latest);
      } catch (error) {
        if (!controller.signal.aborted) {
          setVisit(latestVisit(saved, row));
          setVisitError(isLosClientError(error) ? error.message : t("review.detailsUnavailable"));
        }
      } finally {
        if (!controller.signal.aborted) setVisitLoading(false);
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt, row, t]);

  useEffect(() => {
    if (!activityOpen || events || activityError) return;
    const controller = new AbortController();
    fetchLoanApplicationTimeline(row.loan_application_id, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setEvents(result); })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setActivityError(isLosClientError(error) ? error.message : t("review.detailsUnavailable"));
      });
    return () => controller.abort();
  }, [activityOpen, activityError, events, row.loan_application_id, t]);

  const declared = detail?.household;
  const verified = visit?.verification_details;
  const comparisons = [
    { label: household("family_member"), declared: declared?.family_member, verified: verified?.family_member },
    { label: household("earning_member"), declared: declared?.earning_member, verified: verified?.earning_member },
    { label: household("total_monthly_income"), declared: money(declared?.total_monthly_income ?? declared?.monthly_income), verified: money(verified?.monthly_income) },
    { label: household("monthly_expenses"), declared: money(declared?.monthly_expenses), verified: money(verified?.monthly_expenses) },
    { label: household("existing_loan_emi"), declared: money(declared?.existing_loan_emi), verified: money(verified?.existing_loan_emi) },
  ];
  const verificationChecks = visit ? [
    visit.applicant_verified, visit.residence_verified, visit.income_verified, visit.business_verified, visit.doc_photo_verified,
  ] : [];
  const consent = visit?.gps_consent === true || visit?.gps_consent === 1;

  return <div className="space-y-4">
    {loading ? <p role="status" className="text-sm text-muted">{t("dossier.loadingDossier")}</p> : null}
    {error || visitError ? <Alert tone="warning">
      <p>{[error, visitError].filter(Boolean).join(" · ")}</p>
      <Button variant="secondary" size="sm" className="mt-2" onClick={() => {
        setError("");
        setVisitError("");
        setLoading(true);
        setVisitLoading(true);
        setAttempt((value) => value + 1);
      }}>{common("retry")}</Button>
    </Alert> : null}
    <Section title={t("sections.borrowerTerms")}>
      <p className="text-sm font-semibold">{row.member_name} <span className="font-normal text-muted">{detail?.member_ref_code ?? row.member_code}</span></p>
      <p className="text-sm text-muted">{[row.group_name, row.scheme_name, row.branch_name].filter(Boolean).join(" · ")}</p>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <span>{t("columns.appliedAmount")} <strong>{money(detail?.appl_amount ?? row.application_amount)}</strong></span>
        <span>{t("columns.foRecommended")} <strong>{money(visit?.recommended_amount ?? row.recommended_amount)}</strong></span>
        {detail?.appl_tenure != null ? <span>{t("fields.duration")} <strong>{detail.appl_tenure} {detail.repay_duration}</strong></span> : null}
      </div>
      {detail?.joint1_name || detail?.joint2_name ? <p className="text-sm text-muted">{t("dossier.jointHolders")} · {[detail.joint1_name, detail.joint2_name].filter(Boolean).join(", ")}</p> : null}
    </Section>

    <Section title={t("sections.verificationEvidence")}>
      {visit ? <>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge tone={visit.inspection_result_cd === 1 ? "success" : "warning"}>{visit.inspection_result || t("dossier.visitResult")}</Badge>
          <span>{formatDateDMY(visit.inspection_date)}</span><span className="text-muted">{visit.fo_name}</span>
          {verificationChecks.some((value) => value != null) || visit.all_verified ?
            <span className="text-muted">{t("dossier.checklistVerified", { count: visit.all_verified ? 5 : verificationChecks.filter(Boolean).length })}</span> : null}
        </div>
        {visit.inspection_notes ? <p className="whitespace-pre-wrap text-sm">{visit.inspection_notes}</p> : null}
        {verified ? <p className="text-sm text-muted">{[verified.residence_address, verified.residence_status, verified.income_sources, verified.business_activity, verified.financial_condition].filter(Boolean).join(" · ")}</p> : null}
        {consent && visit.latitude != null && visit.longitude != null ?
          <p className="text-sm text-muted">{t("review.consentedLocation")} <span className="font-mono">{visit.latitude}, {visit.longitude}</span></p> : null}
        {visit.inspection_id && (visit.photo_path || visit.photo_url || visit.evidence_files?.length) ? <div className="flex flex-wrap items-start gap-3">
          {visit.photo_path || visit.photo_url ? <a href={getLoanInspectionPhotoUrl(visit.inspection_id)} target="_blank" rel="noreferrer" className="rounded-lg focus-visible:outline-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={getLoanInspectionPhotoUrl(visit.inspection_id)} alt={t("review.inspectionPhoto")} loading="lazy" className="h-24 w-32 rounded-lg border border-border object-cover" />
          </a> : null}
          <ul className="space-y-2 text-sm">
            {visit.evidence_files?.map((file, index) => <li key={index}>
              <a href={getLoanInspectionPhotoUrl(Number(visit.inspection_id), index)} target="_blank" rel="noreferrer" className="break-all text-brand-ink underline">{file.name}</a>
            </li>)}
          </ul>
        </div> : <p className="text-sm text-muted">{t("dossier.noPhoto")}</p>}
      </> : <p className="text-sm text-muted">{visitLoading ? t("dossier.loadingDossier") : t("dossier.noInspection")}</p>}
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-start text-sm">
          <thead className="bg-surface-muted text-muted"><tr>
            <th scope="col" className="px-3 py-2 text-start">{household("title")}</th>
            <th scope="col" className="px-3 py-2 text-end">{t("review.declared")}</th>
            <th scope="col" className="px-3 py-2 text-end">{t("review.verified")}</th>
          </tr></thead>
          <tbody className="divide-y divide-border">{comparisons.map((item) => <tr key={item.label}>
            <th scope="row" className="px-3 py-2 text-start font-medium">{item.label}</th>
            <td className="px-3 py-2 text-end tabular-nums">{item.declared ?? "—"}</td>
            <td className="px-3 py-2 text-end font-medium tabular-nums">{item.verified ?? "—"}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </Section>

    {detail ? <div className="grid gap-3 sm:grid-cols-2">
      <Section title={t("dossier.guarantors")}>
        {(detail.guarantors ?? []).length ? <ul className="space-y-2 text-sm">{detail.guarantors.map((item) => <li key={item.loan_guarantor_id}>
          {item.guarantor_name} · {money(item.guarantee_amount)}
          {item.release_date ? <span className="block text-muted">{t("review.releasedOn")} {formatDateDMY(item.release_date)}</span> : null}
        </li>)}</ul> : <p className="text-sm text-muted">{t("dossier.none")}</p>}
      </Section>
      <Section title={t("dossier.mortgages")}>
        {(detail.mortgages ?? []).length ? <ul className="space-y-2 text-sm">{detail.mortgages.map((item) => <li key={item.mortgage_id}>
          {item.mortgage_description || item.collateral_type} · {money(item.market_value)}
          {item.release_date ? <span className="block text-muted">{t("review.releasedOn")} {formatDateDMY(item.release_date)}</span> : null}
        </li>)}</ul> : <p className="text-sm text-muted">{t("dossier.none")}</p>}
      </Section>
      <Section title={t("dossier.freezes")}>
        {(detail.deposit_freezes ?? []).length ? <ul className="space-y-2 text-sm">{detail.deposit_freezes.map((item) => <li key={item.freeze_id}>
          {item.freeze_reference_no || item.deposit_account_no} · {money(item.freeze_amount)} <span className="text-muted">{item.freeze_status}</span>
        </li>)}</ul> : <p className="text-sm text-muted">{t("dossier.none")}</p>}
      </Section>
      <Section title={t("dossier.project")}>
        {detail.project ? <div className="space-y-1 text-sm">
          <p className="font-medium">{detail.project.project_name}</p>
          <p>{detail.project.feasibility_approved_by && detail.project.feasibility_approved_at
            ? project("approvalApproved", { id: detail.project.feasibility_approved_by, date: formatDateDMY(detail.project.feasibility_approved_at) })
            : project(detail.project.feasibility_approved_by === undefined ? "approvalUnknown" : "approvalPending")}</p>
          {detail.project.feasibility_approval_remarks ? <p className="text-muted">{detail.project.feasibility_approval_remarks}</p> : null}
        </div> : <p className="text-sm text-muted">{t("dossier.none")}</p>}
      </Section>
    </div> : null}
    <details className="rounded-xl border border-border p-4" onToggle={(event) => { if (event.target === event.currentTarget) setActivityOpen(event.currentTarget.open); }}>
      <summary className="cursor-pointer text-sm font-semibold">{t("review.activity")} · {lifecycle("stages.kyc")}</summary>
      <div className="mt-3">{activityError ? <Alert tone="warning">{activityError} <Button size="sm" variant="secondary" onClick={() => setActivityError("")}>{common("retry")}</Button></Alert>
        : activityOpen ? <Timeline detail={detail} events={events ?? []} loading={events == null} /> : null}</div>
    </details>
    <details className="rounded-xl border border-border p-4" onToggle={(event) => { if (event.target === event.currentTarget) setCreditOpen(event.currentTarget.open); }}>
      <summary className="cursor-pointer text-sm font-semibold">{t("sections.creditEligibility")}</summary>
      {creditOpen ? <div className="mt-3"><CreditHistory applicationId={row.loan_application_id} /></div> : null}
    </details>
  </div>;
}
