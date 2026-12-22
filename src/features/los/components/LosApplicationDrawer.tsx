"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  CheckCircle2,
  Coins,
  FileText,
  History,
  Lock,
  Plus,
  Save,
  Scale,
  Shield,
  Trash2,
  UserCheck,
  Landmark,
  Users,
  XCircle,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SelectField, TextField } from "@/components/ui/Form";
import { Alert } from "@/components/ui/Alert";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { fetchApplOptions } from "@/features/master/appl-options";
import { fetchChargeSetups } from "@/features/master/charges-setup";
import { formatDateDMY } from "@/lib/date-format";
import { Link } from "@/i18n/navigation";
import { maskAccountNumber } from "../applications/utils/loan-calculations";
import { householdKeys } from "../applications/utils/loan-household";
import { getStoredAuthUser } from "@/features/auth/utils/auth-user-storage";
import { fetchGroups } from "@/features/onboarding/group-management/services/group-client";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import {
  APPL_STATUS_REJECTED,
  APPL_STATUS_RESUBMISSION,
  APPL_STATUS_SUBMITTED,
  OPT_RELATION,
  RELATION_SELF,
  applStatusKey,
} from "../los-application.constants";
import {
  fetchBorrowerLookup,
  fetchLoanApplicationDetail,
  fetchLoanApplicationTimeline,
  fetchLoanEligibility,
  saveCharge,
  saveGuarantor,
  saveMortgage,
} from "../services/los-client";
import type {
  LoanApplicationDetail,
  LoanApplicationTimelineEvent,
  LoanEligibilityResult,
} from "../types/los.types";

function DrawerSectionLoading() {
  const t = useTranslations("loanModule.screens.approval");
  return <p role="status" className="rounded-lg border border-border bg-surface-muted/40 p-4 text-sm text-muted">{t("dossier.loadingDossier")}</p>;
}

const LoanLifecycleTimeline = dynamic(() => import("./LoanLifecycleTimeline").then((module) => module.LoanLifecycleTimeline), { loading: DrawerSectionLoading });
const LoanDepositLiens = dynamic(() => import("../applications/components/LoanDepositLiens").then((module) => module.LoanDepositLiens), { loading: DrawerSectionLoading });
const LoanGroupApplications = dynamic(() => import("./LoanGroupApplications").then((module) => module.LoanGroupApplications), { loading: DrawerSectionLoading });
const FeeHistory = dynamic(() => import("./LoanFeeHistory").then((module) => module.LoanFeeHistory), { loading: DrawerSectionLoading });

function errorMessage(error: unknown, fallback: string): string {
  return error && typeof error === "object" && "message" in error && typeof error.message === "string" ? error.message : fallback;
}

type LosApplicationDrawerProps = {
  applicationId: number | null;
  open: boolean;
  initialTab?: DrawerTab;
  onClose: () => void;
  onViewApplication: (id: number) => void;
  onApplicationUpdated?: () => void;
};

type DrawerTab =
  | "overview"
  | "household"
  | "charges"
  | "guarantors"
  | "collateral"
  | "project"
  | "disbursement"
  | "group"
  | "freezes"
  | "timeline"
  | "eligibility";

export function LosApplicationDrawer({
  applicationId,
  open,
  initialTab = "overview",
  onClose,
  onViewApplication,
  onApplicationUpdated,
}: LosApplicationDrawerProps) {
  const format = useFormatter();
  const t = useTranslations("los.applications");
  const tHousehold = useTranslations("los.applications.workspace.householdContract");
  const tProject = useTranslations("los.applications.workspace.projects");
  const tVisit = useTranslations("loanVisitPreferences");
  const [tab, setTab] = useState<DrawerTab>(initialTab);
  const [detail, setDetail] = useState<LoanApplicationDetail | null>(null);
  const [group, setGroup] = useState<Group | null>(null);
  const [timeline, setTimeline] = useState<LoanApplicationTimelineEvent[] | null>(null);
  const [eligibility, setEligibility] = useState<LoanEligibilityResult | null>(null);
  const [tabError, setTabError] = useState<DrawerTab | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useToastText();
  const [actionError, setActionError] = useToastText();

  // Child record modals
  const [chargeModalOpen, setChargeModalOpen] = useState(false);
  const [feeVersion, setFeeVersion] = useState(0);
  const [chargeForm, setChargeForm] = useState({
    chargeId: "",
    chargeAmount: "",
    waivedAmount: "",
    waiverReason: "",
  });
  const [chargeOptions, setChargeOptions] = useState<
    { value: string; label: string }[]
  >([]);
  const [chargeOptionsLoading, setChargeOptionsLoading] = useState(false);
  const [chargeOptionsError, setChargeOptionsError] = useState<string | null>(
    null,
  );

  const [guarantorModalOpen, setGuarantorModalOpen] = useState(false);
  const [guarantorForm, setGuarantorForm] = useState({
    guarantorId: "",
    relationship: "",
    guaranteeAmount: "",
    consentDate: "",
    docPath: "",
  });
  const [guarantorMemberOptions, setGuarantorMemberOptions] = useState<
    { value: string; label: string }[]
  >([]);
  const [relationshipOptions, setRelationshipOptions] = useState<
    { value: string; label: string }[]
  >([]);
  const [guarantorOptionsLoading, setGuarantorOptionsLoading] = useState(false);
  const [guarantorOptionsError, setGuarantorOptionsError] = useState<
    string | null
  >(null);

  const [mortgageModalOpen, setMortgageModalOpen] = useState(false);
  const [mortgageForm, setMortgageForm] = useState({ collateralTypeCd: "4", description: "", marketValue: "", ownershipTypeCd: "1", executionDate: "" });

  const [submittingChild, setSubmittingChild] = useState(false);
  const [childError, setChildError] = useToastText();

  const money = (val: number | null | undefined) => {
    if (val == null) return "—";
    return format.number(val, { style: "currency", currency: "INR" });
  };

  const loadData = useCallback(async (id: number, signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLoanApplicationDetail(id, signal);
      if (signal?.aborted) return;
      if (data.application_id !== id) throw new Error(t("drawer.loadError"));
      setDetail(data);
    } catch (err: unknown) {
      if (!signal?.aborted) setError(errorMessage(err, t("drawer.loadError")));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (!open || !applicationId) return;
    const controller = new AbortController();
    void loadData(applicationId, controller.signal);
    return () => controller.abort();
  }, [open, applicationId, loadData]);

  const groupId = detail?.group_id;
  const branchId = detail?.branch_id;
  const needsGroup = Boolean(groupId && (!detail?.group_name || !detail?.group_code));
  useEffect(() => {
    if (!needsGroup || !groupId) return;
    const controller = new AbortController();
    fetchGroups({ groupId, branchId, perPage: 1 }, controller.signal)
      .then(({ items }) => {
        if (!controller.signal.aborted) setGroup(items.find((item) => item.groupId === groupId) ?? null);
      }).catch(() => {});
    return () => controller.abort();
  }, [branchId, groupId, needsGroup]);

  useEffect(() => {
    if (!open || !applicationId || (tab !== "timeline" && tab !== "eligibility")) return;
    const controller = new AbortController();
    const onError = () => { if (!controller.signal.aborted) setTabError(tab); };
    if (tab === "timeline") {
      fetchLoanApplicationTimeline(applicationId, controller.signal)
        .then((data) => { if (!controller.signal.aborted) { setTimeline(data); setTabError(null); } }).catch(onError);
    } else {
      fetchLoanEligibility(applicationId, controller.signal)
        .then((data) => { if (!controller.signal.aborted) { setEligibility(data); setTabError(null); } }).catch(onError);
    }
    return () => controller.abort();
  }, [open, applicationId, tab]);

  useEffect(() => {
    if (!chargeModalOpen) return;
    let cancelled = false;
    const timer = setTimeout(() => {
    setChargeOptionsLoading(true);
    setChargeOptionsError(null);
    void fetchChargeSetups("loan", { page: 1, perPage: 200, isActive: 1 })
      .then((result) => {
        if (cancelled) return;
        setChargeOptions(
          result.items.map((charge) => ({
            value: String(charge.chargeId),
            label: charge.figureDesc
              ? `${charge.chargeName} · ${charge.figureDesc}`
              : charge.chargeName,
          })),
        );
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setChargeOptions([]);
        setChargeOptionsError(
          err instanceof Error ? err.message : t("chargeModal.loadError"),
        );
      })
      .finally(() => {
        if (!cancelled) setChargeOptionsLoading(false);
      });
    }, 0);
    return () => {
      cancelled = true; clearTimeout(timer);
    };
  }, [chargeModalOpen, t]);

  useEffect(() => {
    if (!guarantorModalOpen || !detail) return;
    let cancelled = false;
    const timer = setTimeout(() => {
    setGuarantorOptionsLoading(true);
    setGuarantorOptionsError(null);

    const excludedMemberIds = new Set<number>();
    excludedMemberIds.add(detail.cust_id_primary);
    if (detail.cust_id_joint1) excludedMemberIds.add(detail.cust_id_joint1);
    if (detail.cust_id_joint2) excludedMemberIds.add(detail.cust_id_joint2);
    for (const member of detail.members ?? []) {
      excludedMemberIds.add(member.customer_id);
    }
    for (const guarantor of detail.guarantors ?? []) {
      if (!guarantor.release_date) {
        excludedMemberIds.add(guarantor.guarantor_id);
      }
    }

    void Promise.all([
      fetchBorrowerLookup({
        branch_id: detail.branch_id || undefined,
        cust_type_cd: 2,
        eligible_only: false,
        page: 1,
        per_page: 200,
      }),
      fetchApplOptions(OPT_RELATION),
    ])
      .then(([members, relations]) => {
        if (cancelled) return;
        setGuarantorMemberOptions(
          members.items
            .filter((member) => !excludedMemberIds.has(member.member_id))
            .map((member) => ({
              value: String(member.member_id),
              label: member.ref_code
                ? `${member.member_name} · ${member.ref_code}`
                : member.member_name,
            })),
        );
        setRelationshipOptions(
          relations
            .filter((option) => option.optCode !== RELATION_SELF)
            .map((option) => ({
              value: option.optDescription,
              label: option.optDescription,
            })),
        );
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setGuarantorMemberOptions([]);
        setRelationshipOptions([]);
        setGuarantorOptionsError(
          err instanceof Error ? err.message : t("guarantorModal.loadError"),
        );
      })
      .finally(() => {
        if (!cancelled) setGuarantorOptionsLoading(false);
      });
    }, 0);

    return () => {
      cancelled = true; clearTimeout(timer);
    };
  }, [detail, guarantorModalOpen, t]);

  if (!open || !applicationId) return null;

  const getStageTone = (stage: string | null | undefined): BadgeTone => {
    if (stage === "disbursed") return "success";
    if (stage === "sanctioned") return "info";
    if (stage === "approval" || stage === "assessment") return "warning";
    if (stage === "field_verification") return "violet";
    if (stage === "rejected") return "danger";
    return "neutral";
  };

  const currentUser = getStoredAuthUser();
  const recoveryScope = currentUser ? `${currentUser.orgId}:${currentUser.userId}` : null;
  const groupMember = Boolean(detail?.cust_type_cd === 2 && (detail.group_id || detail.batch_id));
  const canEditMember = groupMember && detail && !detail.loan_account_id &&
    (detail.appl_status_cd === APPL_STATUS_SUBMITTED || detail.appl_status_cd === APPL_STATUS_RESUBMISSION);
  const isReadOnly =
    groupMember || detail?.appl_status_cd === APPL_STATUS_REJECTED || detail?.stage === "rejected";

  const applStatusLabel = (() => {
    if (!detail) return t("dash");
    const key = applStatusKey(detail.appl_status_cd);
    return (
      detail.appl_status?.trim() ||
      (key ? t(`applStatus.${key}`) : t("dash"))
    );
  })();

  const handleAddCharge = async () => {
    if (!detail) return;
    setSubmittingChild(true);
    setChildError(null);
    try {
      await saveCharge({
        application_id: detail.application_id,
        charge_id: Number(chargeForm.chargeId),
        charge_amount: chargeForm.chargeAmount ? Number(chargeForm.chargeAmount) : undefined,
        waived_amount: chargeForm.waivedAmount ? Number(chargeForm.waivedAmount) : undefined,
        waiver_reason: chargeForm.waiverReason || undefined,
      });
      setChargeModalOpen(false);
      setActionSuccess("Charge saved successfully");
      setFeeVersion((value) => value + 1);
      void loadData(detail.application_id);
      onApplicationUpdated?.();
    } catch (err: unknown) {
      setChildError(errorMessage(err, "Failed to add charge"));
    } finally {
      setSubmittingChild(false);
    }
  };

  const handleDeleteCharge = async (chargeId: number) => {
    if (!detail || !window.confirm("Are you sure you want to remove this charge?")) return;
    try {
      await saveCharge({ loan_charge_id: chargeId, tr_status_cd: 5 }, "status");
      setActionSuccess("Charge removed");
      void loadData(detail.application_id);
      onApplicationUpdated?.();
    } catch (err: unknown) {
      setActionError(errorMessage(err, "Failed to remove charge"));
    }
  };

  const handleAddGuarantor = async () => {
    if (!detail) return;
    setSubmittingChild(true);
    setChildError(null);
    try {
      await saveGuarantor({
        application_id: detail.application_id,
        guarantor_id: Number(guarantorForm.guarantorId),
        relationship_with_borrower: guarantorForm.relationship || undefined,
        guarantee_amount: guarantorForm.guaranteeAmount ? Number(guarantorForm.guaranteeAmount) : 0,
        consent_date: guarantorForm.consentDate || undefined,
        consent_document_path: guarantorForm.docPath || undefined,
      });
      setGuarantorModalOpen(false);
      setActionSuccess("Guarantor attached successfully");
      void loadData(detail.application_id);
      onApplicationUpdated?.();
    } catch (err: unknown) {
      setChildError(errorMessage(err, "Failed to attach guarantor"));
    } finally {
      setSubmittingChild(false);
    }
  };

  const handleReleaseGuarantor = async (guarantorId: number) => {
    if (!detail) return;
    const remarks = window.prompt("Enter remarks for releasing this guarantor:");
    if (!remarks) return;
    try {
      await saveGuarantor({ loan_guarantor_id: guarantorId, remarks }, "status");
      setActionSuccess("Guarantor released");
      void loadData(detail.application_id);
      onApplicationUpdated?.();
    } catch (err: unknown) {
      setActionError(errorMessage(err, "Failed to release guarantor"));
    }
  };

  const handleAddMortgage = async () => {
    if (!detail) return;
    setSubmittingChild(true);
    setChildError(null);
    try {
      await saveMortgage({
        application_id: detail.application_id,
        collateral_type_cd: Number(mortgageForm.collateralTypeCd),
        mortgage_description: mortgageForm.description,
        ownership_type_cd: Number(mortgageForm.ownershipTypeCd),
        market_value: mortgageForm.marketValue ? Number(mortgageForm.marketValue) : undefined,
        mortgage_execution_date: mortgageForm.executionDate || undefined,
      });
      setMortgageModalOpen(false);
      setActionSuccess("Collateral asset recorded");
      void loadData(detail.application_id);
      onApplicationUpdated?.();
    } catch (err: unknown) {
      setChildError(errorMessage(err, "Failed to record mortgage"));
    } finally {
      setSubmittingChild(false);
    }
  };

  const handleReleaseMortgage = async (mortgageId: number) => {
    if (!detail) return;
    const reason = window.prompt("Enter release reason:");
    if (!reason) return;
    try {
      await saveMortgage({ mortgage_id: mortgageId, release_reason: reason }, "status");
      setActionSuccess("Collateral released");
      void loadData(detail.application_id);
      onApplicationUpdated?.();
    } catch (err: unknown) {
      setActionError(errorMessage(err, "Failed to release collateral"));
    }
  };

  return (
    <Modal
      open={open}
      placement="right"
      size="xl"
      title={detail?.application_no || t("drawer.application", { id: applicationId })}
      subtitle={detail ? [detail.member_name, detail.member_ref_code, detail.branch_name].filter(Boolean).join(" · ") : undefined}
      onClose={() => { if (!chargeModalOpen && !guarantorModalOpen && !mortgageModalOpen) onClose(); }}
      confirmOnClose={false}
      confirmOnSave={false}
      footer={canEditMember ? <Link className="btn btn-primary" href={`/los/applications/${applicationId}/edit`}>{t("workspace.memberBatch.editMember")}</Link> : undefined}
    >
      {detail ? (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Badge tone={getStageTone(detail.stage)}>{applStatusLabel}</Badge>
          {groupMember ? <Badge tone="info">{t("drawer.groupMember")}</Badge> : null}
          {detail.batch_id ? <Badge tone="neutral">{t("workspace.memberBatch.batchId")} #{detail.batch_id}</Badge> : null}
          {detail.group_id ? <span className="text-xs text-muted">
            {[detail.group_name || group?.groupName || t("drawer.groupId", { id: detail.group_id }), detail.group_code || group?.groupCode].filter(Boolean).join(" · ")}
          </span> : null}
        </div>
      ) : null}

      {/* Tabs navigation */}
      {detail ? <nav aria-label={t("drawer.sections")} className="sticky top-0 z-10 mb-5 flex flex-wrap gap-1 rounded-xl border border-border bg-surface p-1.5 shadow-[var(--shadow-card)]">
        {([
          { id: "overview", label: t("drawer.overview"), icon: FileText },
          ...(detail.cust_type_cd === 2 ? [{ id: "household", label: tHousehold("title"), icon: Users }] : []),
          { id: "guarantors", label: `${t("drawer.guarantors")} (${detail.guarantors?.length ?? 0})`, icon: UserCheck },
          { id: "freezes", label: `${t("drawer.liens")} (${detail.deposit_freezes?.length ?? 0})`, icon: Lock },
          { id: "collateral", label: `${t("drawer.mortgage")} (${detail.mortgages?.length ?? 0})`, icon: Shield },
          { id: "project", label: t("drawer.project"), icon: Scale },
          { id: "disbursement", label: t("workspace.liens.destinationTitle"), icon: Landmark },
          { id: "charges", label: `${t("drawer.charges")} (${detail.charges?.length ?? 0})`, icon: Coins },
          ...(detail.group_id ? [{ id: "group", label: t("drawer.related"), icon: Users }] : []),
          { id: "timeline", label: t("drawer.timeline"), icon: History },
          { id: "eligibility", label: t("drawer.eligibility"), icon: CheckCircle2 },
        ] as { id: DrawerTab; label: string; icon: typeof FileText }[]).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-pressed={active}
              className={`flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-2 text-start text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                active
                  ? "bg-brand-soft text-brand-ink"
                  : "text-muted hover:bg-surface-muted hover:text-foreground"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              {t.label}
            </button>
          );
        })}
      </nav> : null}

      {/* Body Content */}
      <div className="min-w-0">
        <PageToast message={actionSuccess} />
        <PageToast message={actionError} tone="error" />
        <PageToast message={childError} tone="error" />
        {error && (
          <Alert tone="error" className="mb-4">
            {error}
          </Alert>
        )}
        {tabError === tab ? <Alert tone="error" className="mb-4">{t("drawer.loadError")}</Alert> : null}

        {loading ? (
          <div className="flex h-64 items-center justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-600 border-t-transparent" />
          </div>
        ) : !detail ? (
          <div className="py-6">
            <Button size="sm" variant="secondary" onClick={() => void loadData(applicationId)}>{t("workspace.groupRoster.retry")}</Button>
          </div>
        ) : (
          <>
            {/* OVERVIEW TAB */}
            {tab === "overview" && (
              <div className="space-y-6">
                {/* Financial Summary KPI Cards */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-border bg-slate-50/70 p-3">
                    <span className="text-[11px] font-medium text-muted uppercase tracking-wider">Applied Amount</span>
                    <p className="mt-1 text-base font-bold text-foreground">{money(detail.appl_amount)}</p>
                    <span className="text-[11px] text-muted">{detail.appl_tenure} · {detail.repay_duration}</span>
                  </div>
                  <div className="rounded-xl border border-border bg-slate-50/70 p-3">
                    <span className="text-[11px] font-medium text-muted uppercase tracking-wider">Sanctioned</span>
                    <p className="mt-1 text-base font-bold text-brand-ink">{money(detail.sanctioned_amount)}</p>
                    <span className="text-[11px] text-muted">
                      {t("columns.status")}: {applStatusLabel}
                    </span>
                  </div>
                  <div className="rounded-xl border border-border bg-slate-50/70 p-3">
                    <span className="text-[11px] font-medium text-muted uppercase tracking-wider">Disbursed</span>
                    <p className="mt-1 text-base font-bold text-foreground">{money(detail.disbursed_amount)}</p>
                    <span className="text-[11px] text-muted">Outstanding: {money(detail.principal_outstanding)}</span>
                  </div>
                  <div className="rounded-xl border border-border bg-slate-50/70 p-3">
                    <span className="text-[11px] font-medium text-muted uppercase tracking-wider">Charges Total</span>
                    <p className="mt-1 text-base font-bold text-foreground">{money(detail.charges_total)}</p>
                    <span className="text-[11px] text-muted">Pending: {money(detail.charges_pending)}</span>
                  </div>
                </div>

                {/* Core Attributes */}
                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <div className="rounded-xl border border-border p-4">
                    <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted">Borrower Information</h3>
                    <dl className="space-y-2.5 text-xs">
                      <div className="flex justify-between border-b border-border pb-1.5">
                        <dt className="text-muted">Borrower Name</dt>
                        <dd className="font-semibold text-foreground">{detail.member_name}</dd>
                      </div>
                      <div className="flex justify-between border-b border-border pb-1.5">
                        <dt className="text-muted">Ref Code</dt>
                        <dd className="font-semibold text-foreground">{detail.member_ref_code}</dd>
                      </div>
                      <div className="flex justify-between border-b border-border pb-1.5">
                        <dt className="text-muted">Mobile No</dt>
                        <dd className="font-semibold text-foreground">{detail.mobile_no || "—"}</dd>
                      </div>
                      <div className="flex justify-between border-b border-border pb-1.5">
                        <dt className="text-muted">Customer Type</dt>
                        <dd className="font-semibold text-foreground">{detail.cust_type}</dd>
                      </div>
                      {detail.joint1_name && (
                        <div className="flex justify-between border-b border-border pb-1.5">
                          <dt className="text-muted">Joint Applicant 1</dt>
                          <dd className="font-semibold text-foreground">{detail.joint1_name}</dd>
                        </div>
                      )}
                      {detail.joint2_name && (
                        <div className="flex justify-between border-b border-border pb-1.5">
                          <dt className="text-muted">Joint Applicant 2</dt>
                          <dd className="font-semibold text-foreground">{detail.joint2_name}</dd>
                        </div>
                      )}
                      <div className="flex justify-between">
                        <dt className="text-muted">Loan Cycle</dt>
                        <dd className="font-semibold text-foreground">{detail.loan_cycle}</dd>
                      </div>
                    </dl>
                  </div>

                  <div className="rounded-xl border border-border p-4">
                    <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-muted">Loan Scheme & Operational</h3>
                    <dl className="space-y-2.5 text-xs">
                      <div className="flex justify-between border-b border-border pb-1.5">
                        <dt className="text-muted">Scheme</dt>
                        <dd className="font-semibold text-foreground">{detail.scheme_name} ({detail.scheme_code})</dd>
                      </div>
                      <div className="flex justify-between gap-2 border-b border-border pb-1.5">
                        <dt className="text-muted">{t("workspace.requirement.purpose")}</dt>
                        <dd className="break-words text-end font-semibold">{detail.purpose || t("dash")}</dd>
                      </div>
                      <div className="flex justify-between border-b border-border pb-1.5">
                        <dt className="text-muted">Branch</dt>
                        <dd className="font-semibold text-foreground">{detail.branch_name} ({detail.branch_code})</dd>
                      </div>
                      <div className="flex justify-between border-b border-border pb-1.5">
                        <dt className="text-muted">Field Officer</dt>
                        <dd className="font-semibold text-foreground">{detail.fo_name || "Unassigned"}</dd>
                      </div>
                      <div className="flex justify-between border-b border-border pb-1.5">
                        <dt className="text-muted">Application Date</dt>
                        <dd className="font-semibold text-foreground">{formatDateDMY(detail.application_date)}</dd>
                      </div>
                      {detail.ecs_mode != null ? <div className="flex justify-between gap-2 border-b border-border pb-1.5"><dt className="text-muted">{tVisit("ecs")}</dt><dd className="font-semibold">{tVisit(detail.ecs_mode === true || detail.ecs_mode === 1 || detail.ecs_mode === "1" ? "on" : "off")}</dd></div> : null}
                      {detail.tentative_visit_date ? <div className="flex justify-between gap-2 border-b border-border pb-1.5"><dt className="text-muted">{tVisit("date")}</dt><dd className="font-semibold">{formatDateDMY(detail.tentative_visit_date)}</dd></div> : null}
                      <div className="flex justify-between border-b border-border pb-1.5">
                        <dt className="text-muted">Current Owner</dt>
                        <dd className="font-semibold text-foreground">{detail.current_owner}</dd>
                      </div>
                      {detail.loan_account_no && (
                        <div className="flex justify-between">
                          <dt className="text-muted">Loan Account No</dt>
                          <dd className="font-semibold text-brand-ink">{detail.loan_account_no}</dd>
                        </div>
                      )}
                    </dl>
                  </div>
                </div>
                {detail.remarks ? <section className="rounded-xl border border-border bg-surface p-4">
                  <h3 className="mb-2 text-sm font-semibold">{t("workspace.requirement.remarks")}</h3>
                  <p className="whitespace-pre-wrap break-words text-sm text-muted">{detail.remarks}</p>
                </section> : null}

                {/* Group Members (if JLG / Group) */}
                {detail.cust_type_cd === 1 && detail.members && detail.members.length > 0 && (
                  <div className="rounded-xl border border-border p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                        JLG Group Members ({detail.members.length})
                      </h3>
                      <span className="text-xs text-muted">
                        Total Sum: {money(detail.members.reduce((s, m) => s + m.requested_amount, 0))}
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-muted">
                          <tr>
                            <th className="p-2">Member</th>
                            <th className="p-2">Role</th>
                            <th className="p-2">Purpose</th>
                            <th className="p-2 text-right">Requested</th>
                            <th className="p-2 text-right">Income</th>
                            <th className="p-2 text-right">Obligation</th>
                            <th className="p-2 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {detail.members.map((m) => (
                            <tr key={m.customer_id} className="hover:bg-slate-50">
                              <td className="p-2 font-medium text-foreground">
                                {m.member_name} <span className="text-muted">({m.ref_code})</span>
                              </td>
                              <td className="p-2 text-muted">{m.member_role || "Member"}</td>
                              <td className="p-2 text-muted">{m.loan_purpose || "—"}</td>
                              <td className="p-2 text-right font-semibold text-foreground">{money(m.requested_amount)}</td>
                              <td className="p-2 text-right text-muted">{money(m.monthly_income)}</td>
                              <td className="p-2 text-right text-muted">{money(m.existing_loan_obligation)}</td>
                              <td className="p-2 text-center">
                                <Badge tone="info">{m.appl_status || "Active"}</Badge>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === "household" && detail.cust_type_cd === 2 ? (
              <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
                <h3 className="mb-4 text-sm font-semibold">{tHousehold("title")}</h3>
                {detail.household ? (
                  <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    {["total_monthly_income", ...householdKeys].map((key) => {
                      const field = key as "total_monthly_income" | (typeof householdKeys)[number];
                      const value = detail.household?.[field];
                      const count = field === "family_member" || field === "earning_member";
                      return (
                        <div key={field} className="min-w-0 rounded-lg bg-surface-muted p-3">
                          <dt className="text-xs text-muted">{tHousehold(field)}</dt>
                          <dd className="mt-1 break-words text-sm font-semibold tabular-nums">
                            {value == null ? t("dash") : count ? format.number(value) : money(value)}
                          </dd>
                        </div>
                      );
                    })}
                  </dl>
                ) : <p className="text-sm text-muted">{tHousehold("notSaved")}</p>}
              </section>
            ) : null}

            {/* CHARGES TAB */}
            {tab === "charges" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Application Stage Charges</h3>
                    <p className="text-xs text-muted">Attached scheme fees and upfront deductions</p>
                  </div>
                  {!isReadOnly && (
                    <Button
                      type="button"
                      size="sm"
                      icon={Plus}
                      onClick={() => {
                        setChargeForm({ chargeId: "", chargeAmount: "", waivedAmount: "", waiverReason: "" });
                        setChildError(null);
                        setChargeModalOpen(true);
                      }}
                    >
                      Add Extra Charge
                    </Button>
                  )}
                </div>

                <FeeHistory key={detail.application_id} applicationId={detail.application_id}
                  memberId={detail.cust_id_primary} branchId={detail.branch_id} collectStages={["application"]}
                  version={feeVersion} onDelete={isReadOnly ? undefined : handleDeleteCharge}
                  onUpdate={() => { void loadData(detail.application_id); onApplicationUpdated?.(); }} />
              </div>
            )}

            {/* GUARANTORS TAB */}
            {tab === "guarantors" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Loan Guarantors</h3>
                    <p className="text-xs text-muted">Active member guarantees backing this application</p>
                  </div>
                  {!isReadOnly && (
                    <Button
                      type="button"
                      size="sm"
                      icon={Plus}
                      onClick={() => {
                        setGuarantorForm({ guarantorId: "", relationship: "", guaranteeAmount: "", consentDate: "", docPath: "" });
                        setChildError(null);
                        setGuarantorModalOpen(true);
                      }}
                    >
                      Attach Guarantor
                    </Button>
                  )}
                </div>

                {detail.guarantors.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border-strong p-8 text-center text-xs text-muted">
                    No guarantors attached yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {detail.guarantors.map((g) => (
                      <div key={g.loan_guarantor_id} className="rounded-xl border border-border p-4 shadow-sm bg-surface">
                        <div className="flex items-start justify-between">
                          <div>
                            <h4 className="font-bold text-sm text-foreground">{g.guarantor_name}</h4>
                            <p className="text-xs text-muted">{g.ref_code} · {g.relationship_with_borrower || "Guarantor"}</p>
                          </div>
                          <Badge tone={g.release_date ? "neutral" : "success"}>
                            {g.release_date ? "Released" : "Active"}
                          </Badge>
                        </div>
                        <div className="mt-3 space-y-1 text-xs">
                          <p><span className="text-muted">Guarantee Amount:</span> <span className="font-semibold text-foreground">{money(g.guarantee_amount)}</span></p>
                          <p><span className="text-muted">Mobile:</span> {g.mobile_no || "—"}</p>
                          <p><span className="text-muted">Consent Date:</span> {g.consent_date ? g.consent_date.slice(0, 10) : "—"}</p>
                          {g.consent_document_url && (
                            <p className="mt-2">
                              <a
                                href={g.consent_document_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-teal-600 hover:underline"
                              >
                                View Consent Document
                              </a>
                            </p>
                          )}
                        </div>
                        {!isReadOnly && !g.release_date && (
                          <div className="mt-3 border-t border-border pt-3 text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => handleReleaseGuarantor(g.loan_guarantor_id)}
                            >
                              Release Guarantor
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* COLLATERAL & MORTGAGES TAB */}
            {tab === "collateral" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Mortgage & Collateral Assets</h3>
                    <p className="text-xs text-muted">Jewellery, property, certificates, or assets pledged</p>
                  </div>
                  {!isReadOnly && (
                    <Button
                      type="button"
                      size="sm"
                      icon={Plus}
                      onClick={() => {
                        setMortgageForm({ collateralTypeCd: "4", description: "", marketValue: "", ownershipTypeCd: "1", executionDate: "" });
                        setChildError(null);
                        setMortgageModalOpen(true);
                      }}
                    >
                      Add Collateral
                    </Button>
                  )}
                </div>

                {detail.mortgages.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border-strong p-8 text-center text-xs text-muted">
                    No collateral or mortgages registered.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    {detail.mortgages.map((m) => (
                      <div key={m.mortgage_id} className="rounded-xl border border-border p-4 shadow-sm bg-surface">
                        <div className="flex items-start justify-between">
                          <div>
                            <span className="text-[10px] font-bold text-teal-600 tracking-wider uppercase">{m.mortgage_no}</span>
                            <h4 className="font-bold text-sm text-foreground">{m.mortgage_description}</h4>
                          </div>
                          <Badge tone={m.release_date ? "neutral" : "info"}>
                            {m.release_date ? "Released" : m.collateral_type}
                          </Badge>
                        </div>
                        <div className="mt-3 space-y-1 text-xs">
                          <p><span className="text-muted">Market Value:</span> <span className="font-semibold text-foreground">{money(m.market_value)}</span></p>
                          <p><span className="text-muted">Ownership:</span> {m.ownership_type || "Self"}</p>
                          <p><span className="text-muted">Execution Date:</span> {m.mortgage_execution_date || "—"}</p>
                          {m.release_reason && (
                            <p className="text-muted italic">Reason: {m.release_reason}</p>
                          )}
                        </div>
                        {!isReadOnly && !m.release_date && (
                          <div className="mt-3 border-t border-border pt-3 text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              onClick={() => handleReleaseMortgage(m.mortgage_id)}
                            >
                              Release Asset
                            </Button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* PROJECT TAB */}
            {tab === "project" && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-foreground">Project / Business Activity</h3>
                    <p className="text-xs text-muted">Details of the enterprise funded by this loan</p>
                  </div>
                </div>

                {!detail.project ? (
                  <div className="rounded-xl border border-dashed border-border-strong p-8 text-center text-xs text-muted">
                    No enterprise or project profile recorded for this application.
                  </div>
                ) : (
                  <div className="rounded-xl border border-border p-5 bg-surface space-y-4">
                    <div className="border-b border-border pb-3">
                      <h4 className="text-base font-bold text-foreground">{detail.project.project_name}</h4>
                      <p className="text-xs text-muted">
                        Category: {detail.project.project_category || "General"} · Activity: {detail.project.business_activity || "—"}
                      </p>
                    </div>
                    <div className="grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
                      <div className="rounded-lg bg-slate-50 p-3">
                        <span className="text-muted text-[11px]">Total Project Cost</span>
                        <p className="font-bold text-foreground text-sm mt-1">{money(detail.project.total_project_cost)}</p>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-3">
                        <span className="text-muted text-[11px]">Applicant Contribution</span>
                        <p className="font-bold text-foreground text-sm mt-1">{money(detail.project.applicant_contribution)}</p>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-3">
                        <span className="text-muted text-[11px]">Proposed Loan</span>
                        <p className="font-bold text-brand-ink text-sm mt-1">{money(detail.project.proposed_loan_amount)}</p>
                      </div>
                      <div className="rounded-lg bg-slate-50 p-3">
                        <span className="text-muted text-[11px]">Expected Monthly Net Income</span>
                        <p className="font-bold text-foreground text-sm mt-1">{money(detail.project.expected_monthly_net_income)}</p>
                      </div>
                    </div>
                    <div className="text-xs text-muted">
                      <p><span className="font-medium text-foreground">Address:</span> {detail.project.project_address || "—"}</p>
                      {detail.project.latitude != null && detail.project.longitude != null && (
                        <p className="mt-1"><span className="font-medium text-foreground">Coordinates:</span> {detail.project.latitude}, {detail.project.longitude}</p>
                      )}
                    </div>
                    <dl className="grid gap-3 text-xs sm:grid-cols-3">
                      {([
                        [tProject("otherFunding"), detail.project.other_funding],
                        [tProject("expectedRevenue"), detail.project.expected_monthly_revenue],
                        [tProject("expectedExpenditure"), detail.project.expected_monthly_expenditure],
                      ] as const).map(([label, value]) => <div key={label}><dt className="text-muted">{label}</dt><dd className="mt-1 font-semibold tabular-nums">{money(value)}</dd></div>)}
                    </dl>
                    <div className="border-t border-border pt-3 text-sm">
                      <h4 className="font-semibold">{tProject("feasibilityTitle")}</h4>
                      <p className="text-xs text-muted">
                        {detail.project.feasibility_approved_by && detail.project.feasibility_approved_at
                          ? tProject("approvalApproved", { id: detail.project.feasibility_approved_by, date: formatDateDMY(detail.project.feasibility_approved_at) })
                          : tProject(detail.project.feasibility_approved_by === undefined ? "approvalUnknown" : "approvalPending")}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* The shared workflow enforces scoped recovery and never forces a release. */}
            {tab === "freezes" && <LoanDepositLiens applicationId={detail.application_id} detail={detail} recoveryScope={recoveryScope} readOnly={isReadOnly} />}

            {tab === "group" && detail.group_id ? (
              <LoanGroupApplications groupId={detail.group_id} applicationId={detail.application_id} onOpen={onViewApplication} />
            ) : null}

            {tab === "disbursement" ? (
              <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
                <h3 className="mb-4 text-sm font-semibold">{t("workspace.liens.destinationTitle")}</h3>
                <dl className="grid gap-4 text-sm sm:grid-cols-2">
                  {[
                    [t("disbursement.beneficiaryName"), detail.beneficiary_name],
                    [t("disbursement.accountNo"), detail.bank_account_no ? maskAccountNumber(detail.bank_account_no) : null],
                    [t("disbursement.ifsc"), detail.ifsc_code],
                    [t("disbursement.sbAccount"), detail.sb_account_no || (detail.sb_account_id ? `#${detail.sb_account_id}` : null)],
                    [t("workspace.groupMemberDrawer.previousOutstanding"), money(detail.prev_outs_amt ?? detail.prev_outsamt)],
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0 rounded-lg bg-surface-muted p-3">
                      <dt className="text-xs text-muted">{label}</dt>
                      <dd className="mt-1 break-words font-medium text-foreground">{value || t("dash")}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ) : null}

            {/* TIMELINE TAB */}
            {tab === "timeline" && (
              <LoanLifecycleTimeline
                detail={detail}
                events={timeline ?? []}
                loading={timeline === null && tabError !== tab}
              />
            )}

            {/* ELIGIBILITY & FOIR TAB */}
            {tab === "eligibility" && (
              <div className="space-y-6">
                <div>
                  <h3 className="text-sm font-bold text-foreground">Credit Assessment & Eligibility</h3>
                  <p className="text-xs text-muted">System evaluation of mandatory credit rules and FOIR</p>
                </div>

                {!eligibility && tabError === tab ? null : !eligibility ? (
                  <div className="rounded-xl border border-dashed border-border-strong p-8 text-center text-xs text-muted">
                    Evaluating eligibility parameters...
                  </div>
                ) : (
                  <>
                    {/* FOIR & Metrics Grid */}
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                      <div className="rounded-xl border border-border bg-slate-50 p-3">
                        <span className="text-[11px] font-medium text-muted uppercase tracking-wider">FOIR Percentage</span>
                        <p
                          className={`mt-1 text-xl font-black ${
                            eligibility.foir_percent != null &&
                            eligibility.foir_percent > 50
                              ? "text-red-600"
                              : "text-teal-700"
                          }`}
                        >
                          {eligibility.foir_percent != null
                            ? `${eligibility.foir_percent.toFixed(2)}%`
                            : t("dash")}
                        </p>
                        <span className="text-[10px] text-muted">Threshold: ≤ 50%</span>
                      </div>
                      <div className="rounded-xl border border-border bg-slate-50 p-3">
                        <span className="text-[11px] font-medium text-muted uppercase tracking-wider">Max Eligible Amount</span>
                        <p className="mt-1 text-lg font-bold text-foreground">{money(eligibility.max_eligible_amount)}</p>
                        <span className="text-[10px] text-muted">At applied duration</span>
                      </div>
                      <div className="rounded-xl border border-border bg-slate-50 p-3">
                        <span className="text-[11px] font-medium text-muted uppercase tracking-wider">Monthly Income</span>
                        <p className="mt-1 text-base font-bold text-foreground">{money(eligibility.monthly_income)}</p>
                        <span className="text-[10px] text-muted">Obligations: {money(eligibility.existing_obligation)}</span>
                      </div>
                      <div className="rounded-xl border border-border bg-slate-50 p-3">
                        <span className="text-[11px] font-medium text-muted uppercase tracking-wider">Proposed Installment</span>
                        <p className="mt-1 text-base font-bold text-foreground">{money(eligibility.proposed_monthly_installment)}</p>
                        <span className="text-[10px] text-muted">
                          RoI:{" "}
                          {eligibility.interest_rate != null
                            ? `${eligibility.interest_rate}%`
                            : t("dash")}
                        </span>
                      </div>
                    </div>

                    {/* Overall status banner */}
                    <div
                      className={`flex items-center gap-3 rounded-xl border p-4 ${
                        eligibility.all_mandatory_passed
                          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                          : "border-red-200 bg-red-50 text-red-900"
                      }`}
                    >
                      {eligibility.all_mandatory_passed ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                      ) : (
                        <XCircle className="h-5 w-5 text-red-600" />
                      )}
                      <div>
                        <h4 className="font-bold text-xs">
                          {eligibility.all_mandatory_passed
                            ? "All Mandatory Eligibility Rules Passed"
                            : "Mandatory Eligibility Rule Failed"}
                        </h4>
                        <p className="text-xs text-muted">
                          {eligibility.not_evaluated_count > 0
                            ? `${eligibility.not_evaluated_count} non-mandatory rules could not be evaluated due to missing applicant data.`
                            : "All parameters successfully verified against active scheme criteria."}
                        </p>
                      </div>
                    </div>

                    {/* Rules Table */}
                    <div className="overflow-x-auto rounded-xl border border-border">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-muted">
                          <tr>
                            <th className="p-3">Applicant / Member</th>
                            <th className="p-3">Parameter</th>
                            <th className="p-3">Rule Definition</th>
                            <th className="p-3">Actual Value</th>
                            <th className="p-3 text-center">Type</th>
                            <th className="p-3 text-center">Result</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {eligibility.checks.map((chk, idx) => (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="p-3 font-medium text-foreground">{chk.member_name}</td>
                              <td className="p-3 font-semibold text-foreground">{chk.parameter_name}</td>
                              <td className="p-3 text-muted">{chk.rule}</td>
                              <td className="p-3 font-mono text-foreground">{chk.actual_value}</td>
                              <td className="p-3 text-center">
                                <Badge tone={chk.is_mandatory ? "warning" : "neutral"}>
                                  {chk.is_mandatory ? "Mandatory" : "Optional"}
                                </Badge>
                              </td>
                              <td className="p-3 text-center">
                                {chk.passed === true ? (
                                  <Badge tone="success">Passed</Badge>
                                ) : chk.passed === false ? (
                                  <Badge tone="danger">Failed</Badge>
                                ) : (
                                  <Badge tone="neutral">Not Evaluated</Badge>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* MODAL: ADD EXTRA CHARGE */}
      <Modal
        open={chargeModalOpen}
        title={t("chargeModal.title")}
        size="md"
        onClose={() => setChargeModalOpen(false)}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setChargeModalOpen(false)}>
              {t("chargeModal.cancel")}
            </Button>
            <Button
              onClick={handleAddCharge}
              icon={Save}
              disabled={submittingChild || !chargeForm.chargeId}
            >
              {submittingChild
                ? t("chargeModal.saving")
                : t("chargeModal.save")}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <SelectField
            label={t("chargeModal.charge")}
            value={chargeForm.chargeId}
            required
            placeholder={
              chargeOptionsLoading
                ? t("chargeModal.loading")
                : t("chargeModal.chargePlaceholder")
            }
            options={[
              {
                value: "",
                label: chargeOptionsLoading
                  ? t("chargeModal.loading")
                  : t("chargeModal.chargePlaceholder"),
              },
              ...chargeOptions,
            ]}
            disabled={chargeOptionsLoading || chargeOptions.length === 0}
            onChange={(v) => setChargeForm((f) => ({ ...f, chargeId: v }))}
          />
          {chargeOptionsError ? (
            <Alert tone="error">{chargeOptionsError}</Alert>
          ) : null}
          {!chargeOptionsLoading &&
          !chargeOptionsError &&
          chargeOptions.length === 0 ? (
            <Alert tone="warning">{t("chargeModal.empty")}</Alert>
          ) : null}
          <TextField
            label={t("chargeModal.customAmount")}
            value={chargeForm.chargeAmount}
            placeholder={t("chargeModal.customAmountPlaceholder")}
            restrict="decimal"
            onChange={(v) => setChargeForm((f) => ({ ...f, chargeAmount: v }))}
          />
          <TextField
            label={t("chargeModal.waivedAmount")}
            value={chargeForm.waivedAmount}
            placeholder={t("chargeModal.waivedAmountPlaceholder")}
            restrict="decimal"
            onChange={(v) => setChargeForm((f) => ({ ...f, waivedAmount: v }))}
          />
          <TextField
            label={t("chargeModal.waiverReason")}
            value={chargeForm.waiverReason}
            placeholder={t("chargeModal.waiverReasonPlaceholder")}
            onChange={(v) => setChargeForm((f) => ({ ...f, waiverReason: v }))}
          />
        </div>
      </Modal>

      {/* MODAL: ATTACH GUARANTOR */}
      <Modal
        open={guarantorModalOpen}
        title={t("guarantorModal.title")}
        size="md"
        onClose={() => setGuarantorModalOpen(false)}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => setGuarantorModalOpen(false)}
            >
              {t("guarantorModal.cancel")}
            </Button>
            <Button
              onClick={handleAddGuarantor}
              icon={UserCheck}
              disabled={submittingChild || !guarantorForm.guarantorId}
            >
              {submittingChild
                ? t("guarantorModal.attaching")
                : t("guarantorModal.attach")}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <SelectField
            label={t("guarantorModal.member")}
            value={guarantorForm.guarantorId}
            required
            placeholder={
              guarantorOptionsLoading
                ? t("guarantorModal.loadingMembers")
                : t("guarantorModal.memberPlaceholder")
            }
            options={[
              {
                value: "",
                label: guarantorOptionsLoading
                  ? t("guarantorModal.loadingMembers")
                  : t("guarantorModal.memberPlaceholder"),
              },
              ...guarantorMemberOptions,
            ]}
            disabled={
              guarantorOptionsLoading || guarantorMemberOptions.length === 0
            }
            onChange={(v) =>
              setGuarantorForm((f) => ({ ...f, guarantorId: v }))
            }
          />
          <SelectField
            label={t("guarantorModal.relationship")}
            value={guarantorForm.relationship}
            placeholder={
              guarantorOptionsLoading
                ? t("guarantorModal.loadingRelationships")
                : t("guarantorModal.relationshipPlaceholder")
            }
            options={[
              {
                value: "",
                label: guarantorOptionsLoading
                  ? t("guarantorModal.loadingRelationships")
                  : t("guarantorModal.relationshipPlaceholder"),
              },
              ...relationshipOptions,
            ]}
            disabled={
              guarantorOptionsLoading || relationshipOptions.length === 0
            }
            onChange={(v) =>
              setGuarantorForm((f) => ({ ...f, relationship: v }))
            }
          />
          {guarantorOptionsError ? (
            <Alert tone="error">{guarantorOptionsError}</Alert>
          ) : null}
          {!guarantorOptionsLoading &&
          !guarantorOptionsError &&
          guarantorMemberOptions.length === 0 ? (
            <Alert tone="warning">{t("guarantorModal.emptyMembers")}</Alert>
          ) : null}
          <TextField
            label={t("guarantorModal.guaranteeAmount")}
            value={guarantorForm.guaranteeAmount}
            placeholder={t("guarantorModal.guaranteeAmountPlaceholder")}
            restrict="decimal"
            onChange={(v) =>
              setGuarantorForm((f) => ({ ...f, guaranteeAmount: v }))
            }
          />
          <TextField
            label={t("guarantorModal.consentDate")}
            type="date"
            value={guarantorForm.consentDate}
            onChange={(v) =>
              setGuarantorForm((f) => ({ ...f, consentDate: v }))
            }
          />
          <TextField
            label={t("guarantorModal.docPath")}
            value={guarantorForm.docPath}
            placeholder={t("guarantorModal.docPathPlaceholder")}
            onChange={(v) => setGuarantorForm((f) => ({ ...f, docPath: v }))}
          />
        </div>
      </Modal>

      {/* MODAL: ADD MORTGAGE / COLLATERAL */}
      <Modal
        open={mortgageModalOpen}
        title="Add Collateral Asset"
        size="md"
        onClose={() => setMortgageModalOpen(false)}
        footer={
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setMortgageModalOpen(false)}>Cancel</Button>
            <Button onClick={handleAddMortgage} icon={Save} disabled={submittingChild || !mortgageForm.description}>
              {submittingChild ? "Saving..." : "Save Asset"}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <SelectField
            label="Collateral Type"
            value={mortgageForm.collateralTypeCd}
            options={[
              { value: "1", label: "Property / Land" },
              { value: "2", label: "Vehicle" },
              { value: "3", label: "Fixed Deposit" },
              { value: "4", label: "Jewellery / Gold" },
              { value: "5", label: "Livestock / Cattle" },
              { value: "6", label: "Other Assets" },
            ]}
            onChange={(v) => setMortgageForm((f) => ({ ...f, collateralTypeCd: v }))}
          />
          <TextField
            label="Asset Description"
            value={mortgageForm.description}
            required
            placeholder="e.g. Gold chain 20g 22K"
            onChange={(v) => setMortgageForm((f) => ({ ...f, description: v }))}
          />
          <TextField
            label="Assessed Market Value"
            value={mortgageForm.marketValue}
            restrict="decimal"
            placeholder="Current valuation in INR"
            onChange={(v) => setMortgageForm((f) => ({ ...f, marketValue: v }))}
          />
          <TextField
            label="Execution Date"
            type="date"
            value={mortgageForm.executionDate}
            onChange={(v) => setMortgageForm((f) => ({ ...f, executionDate: v }))}
          />
        </div>
      </Modal>

    </Modal>
  );
}
