"use client";

import { useMemo } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/Badge";
import { formatTimelineDate, latestTimelineEvent } from "../utils/loan-timeline";
import type {
  LoanApplicationDetail,
  LoanApplicationRow,
  LoanApplicationTimelineEvent,
} from "../types/los.types";

export type StageVisualStatus =
  | "completed"
  | "in_progress"
  | "upcoming"
  | "rejected"
  | "returned";

type LifecycleStageSpec = {
  id: string;
  labelKey:
    | "created"
    | "submitted"
    | "kyc"
    | "fieldVerification"
    | "creditAssessment"
    | "recommendation"
    | "approval"
    | "accountCreated"
    | "disbursement"
    | "closed";
  exactStages: string[];
  matchKeywords: string[];
};

const LIFECYCLE_STAGES: LifecycleStageSpec[] = [
  { id: "created", labelKey: "created", exactStages: ["created", "draft"], matchKeywords: ["create", "draft"] },
  { id: "submitted", labelKey: "submitted", exactStages: ["submitted"], matchKeywords: ["submit"] },
  { id: "kyc", labelKey: "kyc", exactStages: ["kyc_verification", "kyc"], matchKeywords: [] },
  {
    id: "field_verification",
    labelKey: "fieldVerification",
    exactStages: ["field_verification"],
    matchKeywords: ["inspect", "field", "visit", "verification"],
  },
  {
    id: "assessment",
    labelKey: "creditAssessment",
    exactStages: ["credit_assessment", "assessment"],
    matchKeywords: ["assess", "credit", "eligib", "foir"],
  },
  {
    id: "recommendation",
    labelKey: "recommendation",
    exactStages: ["recommendation"],
    matchKeywords: ["recommend"],
  },
  {
    id: "approval",
    labelKey: "approval",
    exactStages: ["approval_pending", "approval", "loan_approval", "approved", "sanctioned", "rejected", "revision"],
    matchKeywords: ["approv", "sanction", "reject", "revision"],
  },
  {
    id: "account",
    labelKey: "accountCreated",
    exactStages: ["account_opened"],
    matchKeywords: ["account_opened", "loan_ac"],
  },
  {
    id: "disbursement",
    labelKey: "disbursement",
    exactStages: ["disbursement_pending", "disbursed"],
    matchKeywords: ["disburs"],
  },
  {
    id: "closed",
    labelKey: "closed",
    exactStages: ["closed"],
    matchKeywords: ["closed", "closure"],
  },
];

export function classifyTimelineEventStatus(evt: LoanApplicationTimelineEvent): StageVisualStatus {
  const stage = evt.stage.trim().toLowerCase();
  if (stage === "kyc_verification" && evt.details?.status) {
    return evt.details.status === "verified" ? "completed" : "in_progress";
  }
  const res = `${evt.result ?? ""} ${evt.remarks ?? ""} ${stage}`.toLowerCase();
  if (stage === "rejected" || res.includes("reject") || res.includes("declin") || res.includes("cancel") || res.includes("negative")) {
    return "rejected";
  }
  if (
    stage === "revision" ||
    res.includes("return") ||
    res.includes("resubmi") ||
    res.includes("reinspect") ||
    res.includes("re-inspect") ||
    res.includes("revision") ||
    res.includes("hold")
  ) {
    return "returned";
  }
  if (
    stage === "approval_pending" ||
    stage === "disbursement_pending" ||
    stage.includes("pending") ||
    res.includes("pending")
  ) {
    return "in_progress";
  }
  return "completed";
}

function findMatchingEvent(
  spec: LifecycleStageSpec,
  events: LoanApplicationTimelineEvent[],
): LoanApplicationTimelineEvent | null {
  if (spec.id === "kyc") return latestTimelineEvent(events, (stage) => stage === "kyc_verification") ??
    latestTimelineEvent(events, (stage) => stage === "kyc");
  if (spec.id === "field_verification") return latestTimelineEvent(events, (stage) => stage === "field_verification") ??
    latestTimelineEvent(events, (stage) => /inspect|field|visit/.test(stage));
  if (spec.id === "assessment" || spec.id === "recommendation") {
    const assessment = latestTimelineEvent(events, (stage) => stage === "credit_assessment");
    if (assessment) return assessment;
  }
  return latestTimelineEvent(events, (stage) => spec.exactStages.includes(stage)) ??
    latestTimelineEvent(events, (stage) => !stage.startsWith("kyc") && spec.matchKeywords.some((keyword) => stage.includes(keyword)));
}

export function LoanLifecycleTimeline({
  application,
  detail,
  events,
  loading,
}: {
  application?: LoanApplicationRow | null;
  detail?: LoanApplicationDetail | null;
  events: LoanApplicationTimelineEvent[];
  loading: boolean;
}) {
  const t = useTranslations("loanModule.screens.tracking.lifecycle");
  const tTimeline = useTranslations("loanTimeline");
  const kycEvent = useMemo(() => latestTimelineEvent(events, (stage) => stage === "kyc_verification"), [events]);
  const kycDetails = kycEvent?.details;
  const format = useFormatter();

  const money = (v: number | null | undefined) =>
    v == null
      ? "—"
      : format.number(v, {
          style: "currency",
          currency: "INR",
          maximumFractionDigits: 2,
        });

  const stageItems = useMemo(() => {
    const appRow = detail ?? application ?? null;
    const currentStage = (appRow?.stage ?? "").toLowerCase();
    const isRejected = appRow?.appl_status_cd === 3 || currentStage === "rejected";
    const isResubmission = appRow?.appl_status_cd === 4;

    return LIFECYCLE_STAGES.map((spec) => {
      const matchedEvent = findMatchingEvent(spec, events);
      let status: StageVisualStatus = "upcoming";
      let officer: string | null = null;
      let timestamp: string | null = null;
      let remarks: string | null = null;
      let refNo: string | null = null;
      let outcome: string | null = null;
      let amount: number | null = null;

      if (spec.id === "assessment" && (currentStage === "assessment" || currentStage === "credit_assessment")) {
        status = "in_progress";
        officer = appRow?.current_owner || null;
      } else if (spec.id === "approval" && currentStage === "approval") {
        status = "in_progress";
        officer = appRow?.current_owner || null;
      } else if (matchedEvent) {
        status = spec.id === "assessment" && matchedEvent.stage.trim().toLowerCase() === "credit_assessment"
          ? "completed" : classifyTimelineEventStatus(matchedEvent);
        officer = matchedEvent.by || null;
        timestamp = formatTimelineDate(matchedEvent.date);
        remarks = matchedEvent.remarks || null;
        refNo = matchedEvent.ref_no || null;
        outcome = matchedEvent.result || null;
        amount = matchedEvent.amount ?? null;
      } else if (spec.id === "created" && appRow) {
        status = appRow.created_at ? "completed" : "upcoming";
        officer = appRow.created_by_name || null;
        timestamp = appRow.created_at || null;
        refNo = appRow.application_no;
      } else if (spec.id === "submitted" && appRow && appRow.appl_status_cd >= 1) {
        status = isResubmission ? "returned" : "completed";
        officer = appRow.created_by_name || null;
        timestamp = appRow.application_date || null;
        refNo = appRow.application_no;
      } else if (spec.id === "assessment") {
        status = currentStage === "assessment" ? "in_progress" : "upcoming";
      } else if (spec.id === "recommendation") {
        status = "upcoming";
      } else if (
        spec.id === "account" &&
        appRow?.loan_account_id &&
        appRow.loan_account_no
      ) {
        status = "completed";
        refNo = appRow.loan_account_no;
      } else if (spec.id === "disbursement") {
        if (currentStage === "disbursement_pending") {
          status = "in_progress";
          officer = appRow?.current_owner || null;
        } else if (appRow?.disbursed_amount && (currentStage === "disbursed" || currentStage === "closed")) {
          status = "completed";
          amount = appRow.disbursed_amount;
        }
      } else if (appRow) {
        const matchesActive = spec.matchKeywords.some((kw) =>
          currentStage.includes(kw),
        );
        if (matchesActive) {
          status = isRejected
            ? "rejected"
            : isResubmission
              ? "returned"
              : "in_progress";
          officer = appRow.current_owner || null;
        }
      }
      if (spec.id === "kyc" && kycDetails?.status) {
        status = kycDetails.status === "verified" ? "completed" : "in_progress";
        outcome = null;
      }
      const visit = spec.id === "field_verification" ? matchedEvent?.details : null;
      if (visit?.fo_name) officer = visit.fo_name;
      if (visit?.recorded_at) timestamp = null;

      return {
        spec,
        status,
        officer,
        timestamp,
        remarks,
        refNo,
        outcome,
        amount,
        visit,
        pendingCommittee: spec.id === "approval" && currentStage === "approval",
      };
    });
  }, [application, detail, events, kycDetails]);

  if (loading) {
    return (
      <div className="flex h-48 items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-teal-600 border-t-transparent" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Real Document & Verification Checklist Summary */}
      <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-semibold text-foreground">
            <FileCheck2 className="h-4 w-4 text-teal-600" aria-hidden="true" />
            <span>{t("checklistTitle")}</span>
          </div>
          {kycDetails?.status ? <Badge tone={kycDetails.status === "verified" ? "success" : "warning"}>
            {tTimeline(`kyc.${kycDetails.status}`)}
          </Badge> : null}
        </div>
        {kycDetails?.document_count != null && kycDetails.verified_count != null ? <p className="mt-2 text-muted">
          {t("docsVerified", { verified: kycDetails.verified_count, total: kycDetails.document_count })}
        </p> : !kycDetails ? <p className="mt-2 text-muted">{tTimeline("checklistUnavailable")}</p> : null}
        {kycDetails?.documents?.length ? <ul className="mt-2.5 divide-y divide-border rounded-lg border border-border bg-surface px-3">
          {kycDetails.documents.map((document, index) => {
            const status = document.status?.toLowerCase();
            return <li key={`${document.doc_type}-${document.masked_number ?? ""}-${index}`} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
              <div className="min-w-0">
                <p className="break-words font-medium">{document.doc_type} {document.masked_number ? <span className="font-mono text-muted">· {document.masked_number}</span> : null}</p>
                {document.verified_by_name || document.verified_at || status === "verified" ? <p className="mt-1 text-muted">
                  {[document.verified_by_name, formatTimelineDate(document.verified_at) ?? (status === "verified" ? tTimeline("dateNotRecorded") : null)].filter(Boolean).join(" · ")}
                </p> : null}
              </div>
              <Badge tone={status === "verified" ? "success" : status === "rejected" || status === "expired" ? "danger" : "warning"}>
                {status === "verified" ? t("statusVerified") : status === "rejected" ? t("statusRejected") : status === "pending" ? t("statusPending") : status === "expired" ? tTimeline("expired") : document.status}
              </Badge>
            </li>;
          })}
        </ul> : null}
      </div>

      {/* Vertical Lifecycle Stages */}
      <ol className="relative ms-3 space-y-4 border-s-2 border-border ps-6">
        {stageItems.map((item, idx) => {
          const Icon =
            item.status === "completed"
              ? CheckCircle2
              : item.status === "rejected"
                ? XCircle
                : item.status === "returned"
                  ? RotateCcw
                  : item.status === "in_progress"
                    ? AlertTriangle
                    : Clock;

          const dotClass =
            item.status === "completed"
              ? "border-emerald-600 bg-emerald-600 text-white"
              : item.status === "in_progress"
                ? "border-amber-500 bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                : item.status === "rejected"
                  ? "border-red-600 bg-red-600 text-white"
                  : item.status === "returned"
                    ? "border-amber-600 bg-amber-600 text-white"
                    : "border-border bg-surface text-muted";

          const badgeTone =
            item.status === "completed"
              ? "success"
              : item.status === "rejected"
                ? "danger"
                : item.status === "in_progress" || item.status === "returned"
                  ? "warning"
                  : "neutral";

          return (
            <li key={item.spec.id} className="relative">
              <span
                className={`absolute -start-[35px] top-1 flex h-6 w-6 items-center justify-center rounded-full border-2 ${dotClass}`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              </span>

              <div className="rounded-xl border border-border bg-surface p-3 text-xs shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-muted">
                      {String(idx + 1).padStart(2, "0")}
                    </span>
                    <span className="font-semibold text-foreground">
                      {t(`stages.${item.spec.labelKey}`)}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    {item.timestamp ? (
                      <span className="font-mono text-[11px] text-muted">
                        {item.timestamp}
                      </span>
                    ) : item.spec.id === "kyc" && kycDetails?.status === "verified" ? <span className="text-muted">{tTimeline("dateNotRecorded")}</span> : null}
                    <Badge tone={badgeTone}>
                      {item.pendingCommittee ? tTimeline("committeePending") : item.spec.id === "kyc" && kycDetails?.status
                        ? tTimeline(`kyc.${kycDetails.status}`) : t(`stageStatus.${item.status}`)}
                    </Badge>
                  </div>
                </div>
                {item.visit ? <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                  {item.visit.inspection_date ? <span>{tTimeline("visitDate")} {formatTimelineDate(item.visit.inspection_date)}</span> : null}
                  {item.visit.recorded_at ? <span>{tTimeline("recordedAt")} {formatTimelineDate(item.visit.recorded_at)}</span> : null}
                  {item.visit.doc_photo_verified === true ? <Badge tone="success">{tTimeline("documentsAndPhotosChecked")}</Badge> : null}
                </div> : null}

                {item.officer || item.outcome || item.refNo || item.amount != null ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
                    {item.officer ? (
                      <span>
                        {t("officerLabel")}:{" "}
                        <strong className="text-foreground">{item.officer}</strong>
                      </span>
                    ) : null}
                    {item.outcome ? (
                      <span className="font-medium text-teal-700 dark:text-teal-300">
                        {item.outcome}
                      </span>
                    ) : null}
                    {item.amount != null ? (
                      <span className="font-semibold tabular-nums text-foreground">
                        {money(item.amount)}
                      </span>
                    ) : null}
                    {item.refNo ? (
                      <span className="font-mono">{item.refNo}</span>
                    ) : null}
                  </div>
                ) : null}

                {item.remarks ? (
                  <p className="mt-2 rounded-md border border-border bg-surface-muted/40 p-2 italic text-muted">
                    &ldquo;{item.remarks}&rdquo;
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>

      {/* Recorded Backend Events Audit Log */}
      {events.length > 0 ? (
        <div className="space-y-2 border-t border-border pt-3">
          <h4 className="text-xs font-semibold text-foreground">
            {t("auditEventsTitle", { count: events.length })}
          </h4>
          <div className="space-y-2">
            {events.map((evt) => {
              const evtTone = classifyTimelineEventStatus(evt);
              return (
                <div
                  key={`${evt.seq}-${evt.stage}-${evt.date}`}
                  className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border bg-surface-muted/30 p-2.5 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-bold text-muted">
                        #{evt.seq}
                      </span>
                      <span className="font-semibold uppercase text-foreground">
                        {evt.stage.replace(/_/g, " ")}
                      </span>
                      {evt.result ? (
                        <Badge
                          tone={
                            evtTone === "rejected"
                              ? "danger"
                              : evtTone === "returned"
                                ? "warning"
                                : evtTone === "in_progress"
                                  ? "warning"
                                  : "info"
                          }
                        >
                          {evt.result}
                        </Badge>
                      ) : null}
                    </div>
                    <p className="mt-0.5 text-[11px] text-muted">
                      {evt.by}
                      {evt.ref_no ? ` · ${evt.ref_no}` : ""}
                      {evt.amount != null ? ` · ${money(evt.amount)}` : ""}
                    </p>
                    {evt.remarks ? (
                      <p className="mt-1 italic text-muted">&ldquo;{evt.remarks}&rdquo;</p>
                    ) : null}
                  </div>
                  <span className="font-mono text-[11px] text-muted">{formatTimelineDate(evt.date)}</span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted">{t("unrecordedNote")}</p>
      )}
    </div>
  );
}
