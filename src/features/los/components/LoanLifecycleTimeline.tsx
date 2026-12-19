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
import type { Member360KycDocument } from "@/features/onboarding/member-360/types/member-360.types";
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
  { id: "kyc", labelKey: "kyc", exactStages: ["kyc"], matchKeywords: ["kyc", "document"] },
  {
    id: "field_verification",
    labelKey: "fieldVerification",
    exactStages: ["field_verification"],
    matchKeywords: ["inspect", "field", "visit", "verification"],
  },
  {
    id: "assessment",
    labelKey: "creditAssessment",
    exactStages: ["assessment", "credit_assessment"],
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
    exactStages: ["approval_pending", "sanctioned", "rejected", "revision"],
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
  const exact = events.filter((e) => spec.exactStages.includes(e.stage.trim().toLowerCase()));
  if (exact.length > 0) return exact[exact.length - 1]!;
  const matches = events.filter((e) => {
    const s = e.stage.toLowerCase();
    return spec.matchKeywords.some((kw) => s.includes(kw));
  });
  return matches.length > 0 ? matches[matches.length - 1]! : null;
}

export function LoanLifecycleTimeline({
  application,
  detail,
  events,
  kycDocs,
  loading,
}: {
  application?: LoanApplicationRow | null;
  detail?: LoanApplicationDetail | null;
  events: LoanApplicationTimelineEvent[];
  kycDocs?: Member360KycDocument[];
  loading: boolean;
}) {
  const t = useTranslations("loanModule.screens.tracking.lifecycle");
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

      if (matchedEvent) {
        status = classifyTimelineEventStatus(matchedEvent);
        officer = matchedEvent.by || null;
        timestamp = matchedEvent.date || null;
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
      } else if (spec.id === "kyc" && kycDocs && kycDocs.length > 0) {
        const allVerified = kycDocs.every((k) => k.verifyStatus === 1);
        const anyRejected = kycDocs.some((k) => k.verifyStatus === 2);
        status = anyRejected ? "rejected" : allVerified ? "completed" : "in_progress";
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

      return {
        spec,
        status,
        officer,
        timestamp,
        remarks,
        refNo,
        outcome,
        amount,
      };
    });
  }, [application, detail, events, kycDocs]);

  const docStats = useMemo(() => {
    const docs = kycDocs ?? [];
    const verified = docs.filter((d) => d.verifyStatus === 1).length;
    const rejected = docs.filter((d) => d.verifyStatus === 2).length;
    const pending = docs.filter((d) => d.verifyStatus === 0).length;
    return { total: docs.length, verified, rejected, pending };
  }, [kycDocs]);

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
          {docStats.total > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone="success">
                {t("docsVerified", {
                  verified: docStats.verified,
                  total: docStats.total,
                })}
              </Badge>
              {docStats.pending > 0 ? (
                <Badge tone="warning">
                  {t("docsPending", { count: docStats.pending })}
                </Badge>
              ) : null}
              {docStats.rejected > 0 ? (
                <Badge tone="danger">
                  {t("docsRejected", { count: docStats.rejected })}
                </Badge>
              ) : null}
            </div>
          ) : (
            <span className="text-[11px] text-muted">{t("docsUnavailable")}</span>
          )}
        </div>

        {kycDocs && kycDocs.length > 0 ? (
          <div className="mt-2.5 flex flex-wrap gap-2">
            {kycDocs.map((d) => (
              <div
                key={d.kycId}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2.5 py-1 text-[11px]"
              >
                <span className="font-medium text-foreground">{d.docTypeDesc}</span>
                <span className="font-mono text-muted">{d.kycNoMasked}</span>
                <Badge
                  tone={
                    d.verifyStatus === 1
                      ? "success"
                      : d.verifyStatus === 2
                        ? "danger"
                        : "warning"
                  }
                >
                  {d.verifyStatus === 1
                    ? t("statusVerified")
                    : d.verifyStatus === 2
                      ? t("statusRejected")
                      : t("statusPending")}
                </Badge>
              </div>
            ))}
          </div>
        ) : null}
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
                    ) : null}
                    <Badge tone={badgeTone}>
                      {t(`stageStatus.${item.status}`)}
                    </Badge>
                  </div>
                </div>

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
                  <span className="font-mono text-[11px] text-muted">{evt.date}</span>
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
