"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Calculator,
  CheckCircle2,
  RotateCw,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { ModulePageShell } from "@/components/shared/ModulePageShell";
import { PageHeader } from "@/components/shared/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import dynamic from "next/dynamic";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { loanModulePage } from "@/features/loan/loan-screen.data";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import { fetchMember360 } from "@/features/onboarding/member-360/services/member-360-client";
import type { Member360 } from "@/features/onboarding/member-360/types/member-360.types";
import { apiDateToIso } from "@/lib/date-format";
import { fetchLoanAccounts } from "@/features/lms/loan-accounts/services/loan-account-client";
import {
  fetchLoanApplicationDetail,
  fetchLoanApplicationBatch,
  fetchLoanApplications,
  fetchLoanApplicationTimeline,
  fetchLoanApprovals,
  fetchLoanEligibility,
  fetchSanctionPreview,
  getLoanInspectionPhotoUrl,
  isLosClientError,
  submitLoanApproval,
} from "../services/los-client";
import {
  buildDisbursementHandoffHref,
  buildSanctionHandoffSummary,
  type SanctionHandoffSummary,
} from "../utils/sanction-handoff";
import type {
  LoanApplicationDetail,
  LoanApprovalAddResult,
  LoanApprovalRow,
  LoanEligibilityResult,
  LoanSanctionPreviewResult,
} from "../types/los.types";
import {
  buildApprovalSubmitPayload,
  buildSanctionTermsKey,
  canSubmitLoanApprovalDecision,
  formatScheduleMethodDistinction,
  groupDeductionsByStage,
  isSanctionPreviewConsistent,
  type SanctionTermsDraft,
} from "../utils/sanction-preview";

const CreditAssessmentHistory = dynamic(() => import("./CreditAssessmentHistory").then((module) => module.CreditAssessmentHistory), { ssr: false });

function approvalTone(cd: number): BadgeTone {
  if (cd === 1) return "success"; // Approved
  if (cd === 2) return "danger"; // Rejected
  if (cd === 3) return "warning"; // Revision
  return "neutral";
}

export function LosApprovalView({
  approvalQueue = false,
  isHead = true,
}: {
  approvalQueue?: boolean;
  isHead?: boolean;
}) {
  const t = useTranslations("loanModule.screens.approval");
  const tModule = useTranslations("loanModule");
  const tCommon = useTranslations("common");
  const tApproval = useTranslations("financeApproval");
  const tProject = useTranslations("los.applications.workspace.projects");
  const format = useFormatter();

  const [activeTab, setActiveTab] = useState<"pending" | "decided">("pending");
  const [rows, setRows] = useState<LoanApprovalRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [branchFilter, setBranchFilter] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Committee Sanction & Decision Modal
  const [sanctionModalOpen, setSanctionModalOpen] = useState(false);
  const [activeApp, setActiveApp] = useState<LoanApprovalRow | null>(null);
  const [chargeResult, setChargeResult] = useState<LoanApprovalAddResult | null>(null);
  const [sanctionHandoff, setSanctionHandoff] = useState<SanctionHandoffSummary | null>(null);
  const [selectedHandoffAppId, setSelectedHandoffAppId] = useState<string>("");

  // Read-only Appraisal Dossier
  const [dossierDetail, setDossierDetail] = useState<LoanApplicationDetail | null>(null);
  const [dossierEligibility, setDossierEligibility] = useState<LoanEligibilityResult | null>(null);
  const [dossierMember360, setDossierMember360] = useState<Member360 | null>(null);
  const [loadingDossier, setLoadingDossier] = useState(false);
  const dossierAbortRef = useRef<AbortController | null>(null);

  // Editable sanction parameters
  const [sanctionedAmount, setSanctionedAmount] = useState("");
  const [interestRate, setInterestRate] = useState("");
  const [loanDuration, setLoanDuration] = useState("");
  const [repayScheduleCd, setRepayScheduleCd] = useState("");
  const [moratoriumDays, setMoratoriumDays] = useState("");
  const [firstDueDate, setFirstDueDate] = useState("");

  // Committee decision state
  const [decisionCd, setDecisionCd] = useState<1 | 2 | 3>(1);
  const [decisionRemarks, setDecisionRemarks] = useState("");

  // Authoritative KFS preview state
  const [preview, setPreview] = useState<LoanSanctionPreviewResult | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewedTerms, setPreviewedTerms] = useState("");

  const [branchOptions, setBranchOptions] = useState<{ value: string; label: string }[]>([]);
  const [submittingDecision, setSubmittingDecision] = useState(false);
  const [decisionError, setDecisionError] = useToastText();
  const [toastMessage, setToastMessage] = useToastText();

  const requestVersion = useRef(0);
  const decisionPending = useRef(false);

  const termsDraft: SanctionTermsDraft = useMemo(
    () => ({
      applicationId: activeApp?.loan_application_id ?? 0,
      sanctionedAmount,
      interestRate,
      loanDuration,
      repayScheduleCd,
      moratoriumDays,
      firstDueDate,
    }),
    [
      activeApp?.loan_application_id,
      firstDueDate,
      interestRate,
      loanDuration,
      moratoriumDays,
      repayScheduleCd,
      sanctionedAmount,
    ],
  );
  const termsKey = useMemo(() => buildSanctionTermsKey(termsDraft), [termsDraft]);

  const submitGate = useMemo(
    () =>
      canSubmitLoanApprovalDecision({
        decisionCd,
        remarks: decisionRemarks,
        preview,
        previewedTermsKey: previewedTerms,
        currentTermsKey: termsKey,
        loadingPreview,
        submitting: submittingDecision,
        cibilBlocked: dossierEligibility?.sanction_blocked_by_cibil === true,
      }),
    [
      decisionCd,
      decisionRemarks,
      loadingPreview,
      preview,
      previewedTerms,
      submittingDecision,
      dossierEligibility,
      termsKey,
    ],
  );

  const pageMeta = useMemo(
    () =>
      approvalQueue
        ? loanModulePage("/approval/loan", "financeApproval.loanPage")
        : loanModulePage("/los/approval", "loanModule.screens.approval"),
    [approvalQueue],
  );

  useEffect(() => {
    if (!isHead) return;
    fetchBranchList({ page: 1, perPage: 100, isActive: 1 })
      .then((res) =>
        setBranchOptions(
          res.items.map((b) => ({ value: String(b.branchId), label: b.branchName })),
        ),
      )
      .catch(() => {});
  }, [isHead]);

  useEffect(() => {
    return () => dossierAbortRef.current?.abort();
  }, []);

  const load = useCallback(async () => {
    const version = ++requestVersion.current;
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchLoanApprovals(
        {
          page,
          per_page: pageSize,
          pending_only: activeTab === "pending",
          branch_id: branchFilter ? Number(branchFilter) : undefined,
          keyword: appliedSearch || undefined,
        },
        approvalQueue,
      );
      if (version !== requestVersion.current) return;
      const items = Array.isArray(result?.items) ? result.items : [];
      const lastPage = Math.max(
        1,
        Math.ceil((result?.total ?? items.length) / pageSize),
      );
      if (page > lastPage) {
        setPage(lastPage);
        return;
      }
      setRows(items);
      setTotal(result?.total ?? items.length);
    } catch (err: unknown) {
      if (version !== requestVersion.current) return;
      setLoadError(
        isLosClientError(err)
          ? err.message
          : err instanceof Error
            ? err.message
            : tModule("loadError"),
      );
      setRows([]);
    } finally {
      if (version === requestVersion.current) setLoading(false);
    }
  }, [
    activeTab,
    approvalQueue,
    appliedSearch,
    branchFilter,
    page,
    pageSize,
    tModule,
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setAppliedSearch(search.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => {
      clearTimeout(timer);
      requestVersion.current += 1;
    };
  }, [load]);

  const money = useCallback(
    (val: number | null | undefined) => {
      if (val == null) return "—";
      return format.number(val, { style: "currency", currency: "INR" });
    },
    [format],
  );

  const openDecisionModal = (row: LoanApprovalRow) => {
    dossierAbortRef.current?.abort();
    const controller = new AbortController();
    dossierAbortRef.current = controller;

    setActiveApp(row);
    setSanctionedAmount(
      String(row.sanctioned_amount ?? row.recommended_amount ?? row.application_amount ?? ""),
    );
    setInterestRate(row.interest_rate != null ? String(row.interest_rate) : "");
    setLoanDuration(String(row.loan_duration ?? row.appl_tenure ?? ""));
    setRepayScheduleCd(
      row.repay_schedule_cd != null ? String(row.repay_schedule_cd) : "",
    );
    setMoratoriumDays(
      row.moratorium_days != null ? String(row.moratorium_days) : "",
    );
    setFirstDueDate(
      row.first_due_date
        ? (apiDateToIso(row.first_due_date)?.slice(0, 10) ?? "")
        : "",
    );
    setDecisionCd(1);
    setDecisionRemarks("");
    setDecisionError(null);
    setPreview(null);
    setPreviewedTerms("");
    setPreviewError(null);
    setDossierDetail(null);
    setDossierEligibility(null);
    setDossierMember360(null);
    setSanctionModalOpen(true);

    if (row.loan_application_id > 0) {
      setLoadingDossier(true);
      Promise.all([
        fetchLoanApplicationDetail(row.loan_application_id, controller.signal).catch(() => null),
        fetchLoanEligibility(row.loan_application_id, controller.signal).catch(() => null),
      ])
        .then(([detail, elig]) => {
          if (controller.signal.aborted) return;
          setDossierDetail(detail);
          setDossierEligibility(elig);
          if (detail?.member_ref_code) {
            fetchMember360(detail.member_ref_code, 0, controller.signal)
              .then((m360) => {
                if (!controller.signal.aborted) setDossierMember360(m360);
              })
              .catch(() => {});
          }
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoadingDossier(false);
        });
    }
  };

  // Live KFS Preview synchronized to current terms & aborted on change
  const triggerPreview = useCallback(
    async (signal: AbortSignal, keySnapshot: string) => {
      if (!activeApp) return;
      setLoadingPreview(true);
      setPreviewError(null);
      try {
        const res = await fetchSanctionPreview(
          {
            application_id: activeApp.loan_application_id,
            sanctioned_amount: sanctionedAmount ? Number(sanctionedAmount) : undefined,
            interest_rate: interestRate ? Number(interestRate) : undefined,
            loan_duration: loanDuration ? Number(loanDuration) : undefined,
            repay_schedule_cd: repayScheduleCd ? Number(repayScheduleCd) : undefined,
            moratorium_days: moratoriumDays ? Number(moratoriumDays) : undefined,
            first_due_date: firstDueDate || undefined,
          },
          approvalQueue,
          signal,
        );
        if (!signal.aborted) {
          setPreview(res);
          setPreviewedTerms(keySnapshot);
        }
      } catch (err: unknown) {
        if (signal.aborted) return;
        setPreviewError(
          isLosClientError(err)
            ? err.message
            : err instanceof Error
              ? err.message
              : "Could not generate KFS preview",
        );
      } finally {
        if (!signal.aborted) setLoadingPreview(false);
      }
    },
    [
      activeApp,
      approvalQueue,
      firstDueDate,
      interestRate,
      loanDuration,
      moratoriumDays,
      repayScheduleCd,
      sanctionedAmount,
    ],
  );

  useEffect(() => {
    if (!sanctionModalOpen || !activeApp || decisionCd !== 1) return;
    const controller = new AbortController();
    const keySnapshot = termsKey;
    const timer = setTimeout(() => {
      setPreview(null);
      setPreviewError(null);
      void triggerPreview(controller.signal, keySnapshot);
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [sanctionModalOpen, activeApp, decisionCd, termsKey, triggerPreview]);

  const handleDecisionSubmit = async () => {
    if (!activeApp || decisionPending.current) return;
    setDecisionError(null);

    if ((decisionCd === 2 || decisionCd === 3) && !decisionRemarks.trim()) {
      setDecisionError(t("modal.remarksRequired"));
      return;
    }
    if (!submitGate.allowed) return;

    decisionPending.current = true;
    setSubmittingDecision(true);
    try {
      let currentPreview = preview;

      // Revalidate preview right before final Approval commit
      if (decisionCd === 1) {
        const freshPreview = await fetchSanctionPreview(
          {
            application_id: activeApp.loan_application_id,
            sanctioned_amount: sanctionedAmount ? Number(sanctionedAmount) : undefined,
            interest_rate: interestRate ? Number(interestRate) : undefined,
            loan_duration: loanDuration ? Number(loanDuration) : undefined,
            repay_schedule_cd: repayScheduleCd ? Number(repayScheduleCd) : undefined,
            moratorium_days: moratoriumDays ? Number(moratoriumDays) : undefined,
            first_due_date: firstDueDate || undefined,
          },
          approvalQueue,
        );
        setPreview(freshPreview);
        setPreviewedTerms(termsKey);
        if (freshPreview.sanction_ready !== true || dossierEligibility?.sanction_blocked_by_cibil === true || (freshPreview.sanction_blockers?.length ?? 0) > 0 || !isSanctionPreviewConsistent(freshPreview)) {
          setDecisionError(
            t("modal.sanctionBlocked", {
              reasons:
                freshPreview.sanction_blockers?.join("; ") ||
                t("modal.sanctionNotReadyFallback"),
            }),
          );
          return;
        }
        currentPreview = freshPreview;
      }

      const payload = buildApprovalSubmitPayload({
        applicationId: activeApp.loan_application_id,
        decisionCd,
        draft: termsDraft,
        preview: currentPreview,
        remarks: decisionRemarks,
      });

      const res = await submitLoanApproval(payload, approvalQueue);

      setSanctionModalOpen(false);
      if (Array.isArray(res?.slab_charges) && res.total_slab_charges != null) {
        setChargeResult(res);
      }

      if (decisionCd === 1) {
        const handoff = await buildSanctionHandoffSummary({
          row: activeApp,
          approvalResult: res,
          sanctionedAmount: payload.sanctioned_amount ?? res.sanctioned_amount ?? activeApp.application_amount,
          fetchDetail: (appId) => fetchLoanApplicationDetail(appId),
          fetchBatch: (batchId) => fetchLoanApplicationBatch({ batch_id: batchId }),
          fetchAccountsByApp: async (appId) => {
            const items = [];
            let page = 1;
            while (true) {
              const list = await fetchLoanAccounts({ applicationId: appId, perPage: 50, page });
              items.push(...list.items);
              if (!list.meta) { if (list.items.length === 50) throw new Error("Account pagination unavailable"); break; }
              if (page >= list.meta.lastPage) break;
              page++;
            }
            return items;
          },
          fetchGroupApplications: async (groupId) => {
            const list = await fetchLoanApplications({ group_id: groupId, per_page: 50 });
            return list.items;
          },
          fetchAccountsByGroup: async (groupId) => {
            const list = await fetchLoanAccounts({ groupId, perPage: 50 });
            return list.items;
          },
        });
        setSanctionHandoff(handoff);
        setSelectedHandoffAppId(String(handoff.primaryApplicationId));
        setToastMessage(
          handoff.loanAccountNo
            ? t("toast.sanctionedWithAc", { accountNo: handoff.loanAccountNo })
            : t("toast.sanctioned"),
        );
      } else {
        setToastMessage(t("toast.decisionSaved"));
      }

      // Refresh queue and timeline after verified decision
      await Promise.all([
        load(),
        fetchLoanApplicationTimeline(activeApp.loan_application_id).catch(() => []),
      ]);
    } catch (err: unknown) {
      setDecisionError(
        isLosClientError(err)
          ? err.message
          : err instanceof Error
            ? err.message
            : "Failed to submit decision",
      );
    } finally {
      decisionPending.current = false;
      setSubmittingDecision(false);
    }
  };

  const columns = useMemo<DataTableColumn<LoanApprovalRow>[]>(
    () => [
      {
        id: "application_no",
        header: t("columns.appNo"),
        cell: (row) => (
          <div>
            <span className="block font-bold text-foreground">
              {row.application_no}
            </span>
            <span className="text-[11px] text-muted">
              {row.application_date}
            </span>
          </div>
        ),
      },
      {
        id: "borrower",
        header: t("columns.borrower"),
        cell: (row) => (
          <div>
            <span className="block font-semibold text-foreground">
              {row.member_name}
            </span>
            <span className="text-[11px] text-muted">
              {row.scheme_name} · {row.branch_name}
            </span>
          </div>
        ),
      },
      {
        id: "application_amount",
        header: t("columns.appliedAmount"),
        align: "end",
        cell: (row) => (
          <div className="text-right">
            <span className="block font-bold text-foreground">
              {money(row.application_amount)}
            </span>
            <span className="text-[11px] text-muted">
              {row.appl_tenure} {row.repay_schedule || ""}
            </span>
          </div>
        ),
      },
      {
        id: "recommended_amount",
        header: t("columns.foRecommended"),
        align: "end",
        cell: (row) => (
          <div className="text-right">
            <span className="block font-bold text-indigo-700 dark:text-indigo-300">
              {money(row.recommended_amount)}
            </span>
            <span className="text-[11px] text-muted">{t("columns.fieldVisit")}</span>
          </div>
        ),
      },
      {
        id: "sanctioned_amount",
        header: t("columns.sanctionAmount"),
        align: "end",
        cell: (row) => (
          <div className="text-right">
            <span className="block font-bold text-teal-700 dark:text-teal-300">
              {money(row.sanctioned_amount)}
            </span>
            {row.interest_rate != null ? (
              <span className="text-[11px] text-muted">
                {row.interest_rate}% · {row.loan_duration}
              </span>
            ) : null}
          </div>
        ),
      },
      {
        id: "status",
        header: t("columns.status"),
        cell: (row) => (
          <div>
            {row.approval_status_cd ? (
              <Badge tone={approvalTone(row.approval_status_cd)} caps>
                {row.approval_status}
              </Badge>
            ) : (
              <Badge tone="warning">{t("columns.pendingCommittee")}</Badge>
            )}
            {row.loan_account_no ? (
              <span className="mt-0.5 block font-mono text-[11px] font-bold text-teal-800 dark:text-teal-300">
                {row.loan_account_no}
              </span>
            ) : null}
          </div>
        ),
      },
    ],
    [money, t],
  );

  const activeHandoffMember = useMemo(() => {
    if (!sanctionHandoff) return null;
    if (sanctionHandoff.batchMembers.length === 0) return null;
    return (
      sanctionHandoff.batchMembers.find(
        (m) => String(m.applicationId) === selectedHandoffAppId,
      ) ?? sanctionHandoff.batchMembers[0]
    );
  }, [sanctionHandoff, selectedHandoffAppId]);

  const handoffDisbursementHref = useMemo(() => {
    if (!sanctionHandoff) return null;
    if (activeHandoffMember) {
      return buildDisbursementHandoffHref(activeHandoffMember.loanAccountId);
    }
    return buildDisbursementHandoffHref(sanctionHandoff.loanAccountId);
  }, [activeHandoffMember, sanctionHandoff]);

  const latestInspection =
    dossierDetail?.inspections && dossierDetail.inspections.length > 0
      ? dossierDetail.inspections[dossierDetail.inspections.length - 1]
      : null;

  const scheduleMeta = preview
    ? formatScheduleMethodDistinction(preview.repay_schedule_cd, preview.repay_schedule)
    : null;
  const stageDeductions = useMemo(
    () => (preview?.upfront_deductions ? groupDeductionsByStage(preview.upfront_deductions) : null),
    [preview],
  );

  const checklistVerifiedCount = latestInspection
    ? [
        latestInspection.applicant_verified,
        latestInspection.residence_verified,
        latestInspection.income_verified,
        latestInspection.business_verified,
        latestInspection.doc_photo_verified,
      ].filter(Boolean).length
    : 0;

  return (
    <ModulePageShell page={pageMeta}>
      {approvalQueue ? (
        <PageHeader
          title={tApproval("pages.loan")}
          description={tApproval("loanPage.description")}
        />
      ) : null}
      <PageToast message={toastMessage} />

      {sanctionHandoff ? (
        <div className="mb-3 rounded-xl border border-teal-300 bg-teal-50/70 p-4 shadow-sm dark:border-teal-800/60 dark:bg-teal-950/30">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-teal-600 dark:text-teal-400" />
                <span className="text-sm font-bold text-foreground">
                  {t("handoff.title", { number: sanctionHandoff.applicationNo })}
                </span>
                <Badge tone={sanctionHandoff.accountCreated ? "success" : "warning"}>
                  {sanctionHandoff.accountCreated
                    ? t("handoff.accountReady")
                    : t("handoff.accountPending")}
                </Badge>
              </div>
              <p className="text-muted">
                {t("handoff.summary", {
                  borrower: activeHandoffMember?.memberName ?? sanctionHandoff.memberName,
                  amount: money(
                    activeHandoffMember ? activeHandoffMember.sanctionedAmount : sanctionHandoff.sanctionedAmount,
                  ),
                  accountNo: activeHandoffMember ? (activeHandoffMember.loanAccountNo ?? t("handoff.accountUnassigned")) : (sanctionHandoff.loanAccountNo ?? t("handoff.accountUnassigned")),
                })}
              </p>
              {sanctionHandoff.batchMappingIncomplete ? <Alert tone="warning">{t("handoff.batchMappingIncomplete")}</Alert> : null}
              {sanctionHandoff.batchId != null ? (
                <p className="font-mono text-[11px] text-muted">
                  {t("handoff.batchContext", {
                    group: sanctionHandoff.groupName ?? `#${sanctionHandoff.groupId ?? ""}`,
                    batchId: sanctionHandoff.batchId,
                  })}
                </p>
              ) : null}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {sanctionHandoff.batchMembers.length > 0 ? (
                <div className="min-w-[14rem]">
                  <SelectField
                    label={t("handoff.selectBatchMember")}
                    value={selectedHandoffAppId}
                    options={sanctionHandoff.batchMembers.map((m) => ({
                      value: String(m.applicationId),
                      label: `${m.memberName} (${m.applicationNo})${
                        m.loanAccountNo ? ` · #${m.loanAccountNo}` : ""
                      }`,
                    }))}
                    onChange={setSelectedHandoffAppId}
                  />
                </div>
              ) : null}
              {handoffDisbursementHref ? (
                <Link
                  href={handoffDisbursementHref}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-teal-700"
                >
                  <span>{t("handoff.goToDisbursement")}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              ) : (
                <span className="text-xs text-amber-700 dark:text-amber-300">
                  {t("handoff.noVerifiedAccountId")}
                </span>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setSanctionHandoff(null)}
              >
                {t("handoff.dismiss")}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <Modal
        open={chargeResult !== null}
        onClose={() => setChargeResult(null)}
        title={t("toast.slabChargesTitle")}
      >
        {chargeResult ? (
          <div className="space-y-3">
            <p className="text-sm font-semibold text-foreground">
              {t("toast.slabChargesTotal", {
                amount: money(chargeResult.total_slab_charges),
              })}
            </p>
            <div className="divide-y divide-border">
              {chargeResult.slab_charges?.map((row, index) => (
                <div
                  key={`${row.member_id}-${row.slab_id}-${row.charge_id}-${index}`}
                  className="flex justify-between gap-3 py-2 text-sm"
                >
                  <span>
                    {row.charge_name}
                    {row.member_id != null ? ` · #${row.member_id}` : ""} · Slab #
                    {row.slab_id}
                  </span>
                  <span className="font-semibold">{money(row.net_amount)}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </Modal>

      {!approvalQueue ? (
        <div className="mb-2 flex rounded-t-xl border-b border-border bg-surface px-2">
          <button
            type="button"
            onClick={() => {
              setActiveTab("pending");
              setPage(1);
            }}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold transition-colors ${
              activeTab === "pending"
                ? "border-teal-600 text-teal-700 dark:text-teal-300"
                : "border-transparent text-muted hover:text-foreground"
            }`}
          >
            <ShieldCheck className="h-4 w-4" />
            {t("tabs.pending")}
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab("decided");
              setPage(1);
            }}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-xs font-bold transition-colors ${
              activeTab === "decided"
                ? "border-teal-600 text-teal-700 dark:text-teal-300"
                : "border-transparent text-muted hover:text-foreground"
            }`}
          >
            <CheckCircle2 className="h-4 w-4" />
            {t("tabs.decided")}
          </button>
        </div>
      ) : null}

      <FilterPanel
        onReset={() => {
          setSearch("");
          setBranchFilter("");
          setAppliedSearch("");
          setPage(1);
        }}
      >
        <div className="min-w-[12rem] sm:max-w-[18rem]">
          <TextField
            label={tModule("search")}
            value={search}
            maxLength={100}
            placeholder={tModule("searchPlaceholder")}
            onChange={setSearch}
          />
        </div>
        {isHead ? (
          <div className="min-w-[10rem] sm:max-w-[14rem]">
            <SelectField
              label={tApproval("branch")}
              value={branchFilter}
              options={branchOptions}
              placeholder={tApproval("allBranches")}
              onChange={(value) => {
                setBranchFilter(value);
                setPage(1);
              }}
            />
          </div>
        ) : null}
      </FilterPanel>

      <DataTable
        title={t("title")}
        description={t("description")}
        actions={
          <Button
            type="button"
            variant="secondary"
            icon={RotateCw}
            onClick={() => void load()}
          >
            {tCommon("retry")}
          </Button>
        }
        data={rows}
        columns={columns}
        getRowKey={(row) => String(row.loan_approval_id || row.loan_application_id)}
        loading={loading}
        error={loadError != null}
        errorMessage={loadError ?? undefined}
        onRetry={() => void load()}
        emptyTitle={approvalQueue ? tApproval("emptyTitle") : tModule("emptyTitle")}
        emptyMessage={approvalQueue ? undefined : tModule("emptyMessage")}
        minWidth="840px"
        pagination={{
          page,
          pageSize,
          total,
          pageSizeOptions: [20, 50, 100],
          onPageChange: setPage,
          onPageSizeChange: (size) => {
            setPageSize(size);
            setPage(1);
          },
        }}
        rowActions={{
          header: tModule("actions"),
          render: (row) => {
            const disburseHref =
              row.approval_status_cd === 1
                ? buildDisbursementHandoffHref(row.loan_account_id)
                : null;
            return (
              <div className="flex flex-wrap items-center justify-end gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  icon={Calculator}
                  disabled={loading || (approvalQueue && !(row.loan_application_id > 0))}
                  onClick={() => openDecisionModal(row)}
                >
                  {row.approval_status_cd === 1
                    ? t("actions.viewKfs")
                    : t("actions.sanctionDecide")}
                </Button>
                {disburseHref ? (
                  <Link
                    href={disburseHref}
                    className="inline-flex items-center gap-1 rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-1.5 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300"
                  >
                    <span>{t("handoff.disburseAction")}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                ) : null}
              </div>
            );
          },
        }}
      />

      {/* SANCTION APPRAISAL & KFS MODAL */}
      <Modal
        open={sanctionModalOpen}
        title={t("modal.title", { number: activeApp?.application_no ?? "" })}
        subtitle={t("modal.subtitle", {
          borrower: activeApp?.member_name ?? "",
          scheme: activeApp?.scheme_name ?? "",
          applied: money(activeApp?.application_amount),
          recommended: money(activeApp?.recommended_amount),
        })}
        size="xl"
        onClose={() => {
          if (!decisionPending.current) {
            dossierAbortRef.current?.abort();
            setSanctionModalOpen(false);
          }
        }}
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-muted">{t("modal.footerHint")}</span>
            <div className="flex gap-2">
              <Button
                variant="secondary"
                disabled={submittingDecision}
                onClick={() => {
                  dossierAbortRef.current?.abort();
                  setSanctionModalOpen(false);
                }}
              >
                {t("actions.cancel")}
              </Button>
              {activeApp?.approval_status_cd !== 1 ? (
                <Button
                  variant={
                    decisionCd === 1
                      ? "primary"
                      : decisionCd === 2
                        ? "danger"
                        : "secondary"
                  }
                  icon={
                    decisionCd === 1
                      ? CheckCircle2
                      : decisionCd === 2
                        ? XCircle
                        : RotateCw
                  }
                  onClick={handleDecisionSubmit}
                  disabled={!submitGate.allowed}
                >
                  {submittingDecision
                    ? t("actions.processing")
                    : decisionCd === 1
                      ? t("actions.approveSubmit")
                      : decisionCd === 2
                        ? t("actions.rejectSubmit")
                        : t("actions.revisionSubmit")}
                </Button>
              ) : null}
            </div>
          </div>
        }
      >
        <div className="space-y-5 text-xs">
          {decisionError ? <Alert tone="error">{decisionError}</Alert> : null}

          <Alert tone="info">{t("modal.makerCheckerNote")}</Alert>

          {activeApp ? <CreditAssessmentHistory key={activeApp.loan_application_id} applicationId={activeApp.loan_application_id} /> : null}

          {/* READ-ONLY APPLICATION & APPRAISAL DOSSIER */}
          <section className="rounded-xl border border-border bg-surface p-4 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
              {t("sections.dossier")}
            </h3>
            {loadingDossier ? (
              <p className="text-xs text-muted">{t("dossier.loadingDossier")}</p>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {/* Borrower & Applied Terms */}
                <div className="rounded-lg border border-border bg-surface-muted/30 p-3 space-y-2">
                  <h4 className="font-bold text-foreground">
                    {t("sections.borrowerTerms")}
                  </h4>
                  <dl className="grid grid-cols-2 gap-2">
                    <div>
                      <dt className="text-muted">{t("columns.borrower")}</dt>
                      <dd className="font-semibold text-foreground">
                        {dossierDetail?.member_name ?? activeApp?.member_name}{" "}
                        {dossierDetail?.member_ref_code ? (
                          <span className="font-mono text-muted">
                            ({dossierDetail.member_ref_code})
                          </span>
                        ) : null}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("columns.appliedAmount")}</dt>
                      <dd className="font-bold text-foreground">
                        {money(dossierDetail?.appl_amount ?? activeApp?.application_amount)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("kfs.tenureSchedule")}</dt>
                      <dd className="text-foreground">
                        {dossierDetail?.appl_tenure ?? activeApp?.appl_tenure ?? "—"}{" "}
                        {dossierDetail?.repay_duration ?? activeApp?.repay_schedule ?? ""}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("dossier.jointHolders")}</dt>
                      <dd className="text-foreground">
                        {[dossierDetail?.joint1_name, dossierDetail?.joint2_name]
                          .filter(Boolean)
                          .join(", ") || t("dossier.noJointHolders")}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Field Verification & Photo */}
                <div className="rounded-lg border border-border bg-surface-muted/30 p-3 space-y-2">
                  <h4 className="font-bold text-foreground">
                    {t("sections.verificationEvidence")}
                  </h4>
                  {latestInspection ? (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <dl className="grid grid-cols-2 gap-2 flex-1">
                        <div>
                          <dt className="text-muted">{t("dossier.visitResult")}</dt>
                          <dd className="font-semibold text-foreground">
                            {latestInspection.inspection_result} · {latestInspection.fo_name}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted">{t("columns.foRecommended")}</dt>
                          <dd className="font-bold text-foreground">
                            {money(latestInspection.recommended_amount)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted">{t("dossier.checklistVerified", { count: checklistVerifiedCount })}</dt>
                          <dd className="font-mono text-muted">
                            {latestInspection.latitude != null && latestInspection.longitude != null
                              ? `${latestInspection.latitude}, ${latestInspection.longitude}`
                              : "—"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted">{t("fields.remarks")}</dt>
                          <dd className="text-muted">
                            {latestInspection.inspection_notes || "—"}
                          </dd>
                        </div>
                      </dl>
                      {latestInspection.inspection_id &&
                      (latestInspection.photo_url || latestInspection.photo_path) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={getLoanInspectionPhotoUrl(latestInspection.inspection_id)}
                          alt={t("sections.verificationEvidence")}
                          className="h-20 w-24 shrink-0 rounded-md border border-border object-cover"
                        />
                      ) : (
                        <span className="text-[11px] text-muted">{t("dossier.noPhoto")}</span>
                      )}
                    </div>
                  ) : (
                    <p className="text-muted">{t("dossier.noInspection")}</p>
                  )}
                </div>

                {/* Credit & Eligibility Summary */}
                <div className="rounded-lg border border-border bg-surface-muted/30 p-3 space-y-2">
                  <h4 className="font-bold text-foreground">
                    {t("sections.creditEligibility")}
                  </h4>
                  <dl className="grid grid-cols-3 gap-2">
                    <div>
                      <dt className="text-muted">{t("dossier.foir")}</dt>
                      <dd className="font-bold text-foreground">
                        {dossierEligibility?.foir_percent != null
                          ? `${dossierEligibility.foir_percent.toFixed(2)}%`
                          : t("kfs.aprUnavailable")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("dossier.mandatoryChecks")}</dt>
                      <dd>
                        {dossierEligibility ? (
                          <Badge tone={dossierEligibility.all_mandatory_passed ? "success" : "danger"}>
                            {dossierEligibility.all_mandatory_passed ? "Passed" : "Failed"}
                          </Badge>
                        ) : (
                          "—"
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("dossier.bureauStatus")}</dt>
                      <dd className="font-medium text-foreground">
                        {dossierEligibility?.bureau_verification_status ?? t("kfs.aprUnavailable")}
                      </dd>
                    </div>
                  </dl>
                </div>

                {/* Children & Previous Loans Summary */}
                <div className="rounded-lg border border-border bg-surface-muted/30 p-3 space-y-2">
                  <h4 className="font-bold text-foreground">
                    {t("sections.childrenSummary")}
                  </h4>
                  <dl className="grid grid-cols-2 gap-2">
                    <div>
                      <dt className="text-muted">{t("dossier.guarantors")}</dt>
                      <dd className="font-semibold text-foreground">
                        {dossierDetail?.guarantors?.length ?? activeApp?.loan_approval_id ?? 0}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("dossier.mortgages")}</dt>
                      <dd className="font-semibold text-foreground">
                        {dossierDetail?.mortgages?.length ?? 0}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("dossier.project")}</dt>
                      <dd className="text-foreground">
                        {dossierDetail?.project?.project_name ?? t("dossier.none")}
                        {dossierDetail?.project ? <p className="mt-1 text-xs text-muted">{dossierDetail.project.feasibility_approved_by === undefined || dossierDetail.project.feasibility_approved_at === undefined ? tProject("approvalUnknown") : dossierDetail.project.feasibility_approved_by && dossierDetail.project.feasibility_approved_at ? tProject("approvalApproved", { id: dossierDetail.project.feasibility_approved_by, date: dossierDetail.project.feasibility_approved_at }) : tProject("approvalPending")}</p> : null}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("dossier.charges")} / {t("dossier.freezes")}</dt>
                      <dd className="text-foreground">
                        {dossierDetail?.charges?.length ?? 0} / {dossierDetail?.deposit_freezes?.length ?? 0}
                      </dd>
                    </div>
                    {dossierMember360?.loans ? (
                      <div className="col-span-2">
                        <dt className="text-muted">{t("sections.previousLoans")}</dt>
                        <dd className="text-foreground">
                          {dossierMember360.loans.length}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                </div>
              </div>
            )}
          </section>

          {/* Editable Sanction Parameters (hidden when already sanctioned) */}
          {activeApp?.approval_status_cd !== 1 && (!approvalQueue || decisionCd === 1) ? (
            <section className="rounded-xl border border-border bg-surface-muted/40 p-4 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                {t("sections.sanctionTerms")}
              </h4>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <TextField
                  label={t("fields.sanctionedAmount")}
                  value={sanctionedAmount}
                  placeholder={preview ? String(preview.sanctioned_amount) : undefined}
                  restrict="decimal"
                  onChange={setSanctionedAmount}
                />
                <TextField
                  label={t("fields.interestRate")}
                  value={interestRate}
                  placeholder={preview ? String(preview.interest_rate) : undefined}
                  restrict="decimal"
                  onChange={setInterestRate}
                />
                <TextField
                  label={t("fields.duration")}
                  value={loanDuration}
                  placeholder={preview ? String(preview.loan_duration) : undefined}
                  restrict="digits"
                  onChange={setLoanDuration}
                />
                <SelectField
                  label={t("fields.repaySchedule")}
                  value={repayScheduleCd}
                  placeholder={preview?.repay_schedule || undefined}
                  options={[
                    { value: "1", label: t("fields.scheduleOptions.daily") },
                    { value: "2", label: t("fields.scheduleOptions.weekly") },
                    { value: "3", label: t("fields.scheduleOptions.monthly") },
                    { value: "4", label: t("fields.scheduleOptions.balloon") },
                  ]}
                  onChange={setRepayScheduleCd}
                />
                <TextField
                  label={t("fields.moratoriumDays")}
                  value={moratoriumDays}
                  placeholder={preview ? String(preview.moratorium_days) : "0"}
                  restrict="digits"
                  onChange={setMoratoriumDays}
                />
                <TextField
                  label={t("fields.firstDueDate")}
                  type="date"
                  value={firstDueDate}
                  onChange={setFirstDueDate}
                />
              </div>
            </section>
          ) : null}

          {/* Repricing & Sanction Readiness Alerts */}
          {decisionCd === 1 && preview?.repricing_changed ? (
            <Alert tone="warning">
              {t("modal.repricingAlert", {
                appRate: preview.app_interest_rate ?? "—",
                sanctionRate: preview.interest_rate,
              })}
            </Alert>
          ) : null}

          {decisionCd === 1 && preview && (preview.sanction_ready !== true || (preview.sanction_blockers?.length ?? 0) > 0) ? (
            <Alert tone="warning">
              {t("modal.sanctionBlocked", {
                reasons:
                  preview.sanction_blockers?.join("; ") ||
                  t("modal.sanctionNotReadyFallback"),
              })}
            </Alert>
          ) : null}

          {decisionCd === 1 && submitGate.reason === "preview_stale" && !loadingPreview ? (
            <Alert tone="info">{t("modal.stalePreviewHint")}</Alert>
          ) : null}
          {decisionCd === 1 && preview?.sanction_ready === true && !isSanctionPreviewConsistent(preview) ? <Alert tone="error">{t("modal.financialMismatch")}</Alert> : null}

          {/* AUTHORITATIVE KEY FACTS STATEMENT (KFS) PREVIEW */}
          {approvalQueue && decisionCd !== 1 ? null : previewError ? (
            <Alert tone="error">{previewError}</Alert>
          ) : loadingPreview ? (
            <div className="flex h-36 items-center justify-center">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-teal-600 border-t-transparent" />
            </div>
          ) : preview ? (
            <section className="space-y-4 rounded-xl border border-border bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t("sections.kfsSummary")}
                </h4>
                <Badge tone={preview.sanction_ready === true ? "success" : "warning"}>
                  {preview.sanction_ready === true ? "Ready" : "Blocked"}
                </Badge>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg border border-teal-200 bg-teal-50/60 p-3 dark:border-teal-900 dark:bg-teal-950/30">
                  <span className="text-[11px] font-semibold uppercase text-teal-800 dark:text-teal-200">
                    {t("kfs.installmentAmount")}
                  </span>
                  <p className="mt-1 text-xl font-black text-teal-900 dark:text-teal-100">
                    {money(preview.installment_amount)}
                  </p>
                  <span className="text-[11px] text-teal-700 dark:text-teal-300">
                    {scheduleMeta?.durationGroupNote
                      ? t("kfs.scheduleDurationGroup4", { method: scheduleMeta.label })
                      : scheduleMeta?.label}
                  </span>
                </div>
                <div className="rounded-lg border border-border bg-surface-muted/30 p-3">
                  <span className="text-[11px] uppercase text-muted">
                    {t("kfs.sanctionedPrincipal")}
                  </span>
                  <p className="mt-1 text-lg font-bold text-foreground">
                    {money(preview.sanctioned_amount)}
                  </p>
                  <span className="text-[11px] text-muted">
                    {preview.interest_rate}% · {preview.intt_type}
                  </span>
                </div>
                <div className="rounded-lg border border-border bg-surface-muted/30 p-3">
                  <span className="text-[11px] uppercase text-muted">
                    {t("kfs.totalInterest")}
                  </span>
                  <p className="mt-1 text-lg font-bold text-foreground">
                    {money(preview.total_interest)}
                  </p>
                  <span className="text-[11px] text-muted">
                    {t("kfs.totalRepayment")}: {money(preview.total_repayable)}
                  </span>
                </div>
                <div className="rounded-lg border border-border bg-surface-muted/30 p-3">
                  <span className="text-[11px] uppercase text-muted">
                    {t("kfs.netDisbursement")}
                  </span>
                  <p className="mt-1 text-lg font-bold text-indigo-700 dark:text-indigo-300">
                    {money(preview.net_disbursal_amount)}
                  </p>
                  <span className="text-[11px] text-muted">
                    {t("kfs.apr")}:{" "}
                    {preview.apr_percent != null
                      ? `${preview.apr_percent.toFixed(2)}%`
                      : t("kfs.aprUnavailable")}
                  </span>
                </div>
              </div>

              {stageDeductions ? (
                <div className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-surface-muted/30 p-3 sm:grid-cols-3">
                  <div>
                    <span className="text-muted">{t("kfs.applicationCharges")}</span>
                    <p className="font-semibold text-foreground">
                      {money(stageDeductions.applicationTotal)}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted">{t("kfs.sanctionCharges")}</span>
                    <p className="font-semibold text-foreground">
                      {money(stageDeductions.sanctionTotal)}
                    </p>
                  </div>
                  <div>
                    <span className="text-muted">{t("kfs.disbursementCharges")}</span>
                    <p className="font-semibold text-foreground">
                      {money(stageDeductions.disbursementTotal)}
                    </p>
                  </div>
                </div>
              ) : null}

              {/* Upfront Deductions Breakdown */}
              {preview.upfront_deductions?.length > 0 ? (
                <div className="rounded-lg border border-border p-3">
                  <h5 className="mb-2 font-bold text-foreground">
                    {t("sections.deductionsByStage")}
                  </h5>
                  <div className="divide-y divide-border">
                    {preview.upfront_deductions.map((d, i) => (
                      <div key={i} className="flex justify-between py-1.5">
                        <span className="text-muted">
                          {d.charge_name}{" "}
                          <span className="text-[11px]">
                            ({d.deduct_during || `Stage ${d.deduct_during_cd}`})
                          </span>
                          {d.source === "slab" && d.member_id != null ? (
                            <span className="text-[11px]"> · #{d.member_id}</span>
                          ) : null}
                        </span>
                        <span className="font-semibold text-foreground">
                          {money(d.net_amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {/* Repayment Schedule Preview */}
              {preview.schedule_preview?.length > 0 ? (
                <div className="overflow-hidden rounded-lg border border-border">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-muted px-3 py-2">
                    <span className="font-bold text-foreground">
                      {t("sections.schedulePreview")}
                    </span>
                    <span className="text-[11px] text-muted">
                      {t("kfs.firstDue")}: {preview.first_due_date} · {t("kfs.lastDue")}:{" "}
                      {preview.last_due_date}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs">
                      <thead className="bg-surface-muted/60 text-[11px] text-muted">
                        <tr>
                          <th className="p-2 text-start">#</th>
                          <th className="p-2 text-start">Due Date</th>
                          <th className="p-2 text-end">Principal</th>
                          <th className="p-2 text-end">Interest</th>
                          <th className="p-2 text-end">Total Due</th>
                          <th className="p-2 text-end">Balance</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {preview.schedule_preview.slice(0, 6).map((s) => (
                          <tr key={s.installment_no}>
                            <td className="p-2 font-mono">{s.installment_no}</td>
                            <td className="p-2">{s.due_date}</td>
                            <td className="p-2 text-end">{money(s.principal_due)}</td>
                            <td className="p-2 text-end text-muted">
                              {money(s.interest_due)}
                            </td>
                            <td className="p-2 text-end font-semibold text-foreground">
                              {money(s.total_due)}
                            </td>
                            <td className="p-2 text-end text-muted">
                              {money(s.outs_principal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {preview.schedule_preview.length < preview.loan_duration ||
                  preview.schedule_preview.length > 6 ? (
                    <p className="border-t border-border bg-surface-muted/40 px-3 py-1.5 text-[11px] text-muted">
                      {t("kfs.schedulePartialNote", {
                        shown: Math.min(6, preview.schedule_preview.length),
                        total: preview.loan_duration,
                      })}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}

          {/* Committee Decision Action Choice */}
          {activeApp?.approval_status_cd !== 1 ? (
            <section className="space-y-3 rounded-xl border border-border bg-surface-muted/40 p-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                {t("sections.committeeDecision")}
              </h4>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setDecisionCd(1)}
                  className={`rounded-lg border p-2.5 text-center text-xs font-bold transition-all ${
                    decisionCd === 1
                      ? "border-teal-600 bg-teal-600 text-white shadow-sm"
                      : "border-border bg-surface text-foreground hover:bg-surface-muted"
                  }`}
                >
                  {t("decisions.approve")}
                </button>
                <button
                  type="button"
                  onClick={() => setDecisionCd(3)}
                  className={`rounded-lg border p-2.5 text-center text-xs font-bold transition-all ${
                    decisionCd === 3
                      ? "border-amber-600 bg-amber-600 text-white shadow-sm"
                      : "border-border bg-surface text-foreground hover:bg-surface-muted"
                  }`}
                >
                  {t("decisions.revision")}
                </button>
                <button
                  type="button"
                  onClick={() => setDecisionCd(2)}
                  className={`rounded-lg border p-2.5 text-center text-xs font-bold transition-all ${
                    decisionCd === 2
                      ? "border-red-600 bg-red-600 text-white shadow-sm"
                      : "border-border bg-surface text-foreground hover:bg-surface-muted"
                  }`}
                >
                  {t("decisions.reject")}
                </button>
              </div>
              <TextField
                label={t("fields.remarks")}
                value={decisionRemarks}
                required={decisionCd !== 1}
                placeholder={t("fields.remarksPlaceholder")}
                onChange={setDecisionRemarks}
              />
            </section>
          ) : null}
        </div>
      </Modal>
    </ModulePageShell>
  );
}
