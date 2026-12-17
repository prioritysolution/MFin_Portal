"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, Save } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import { fetchApplOptions, type ApplOption } from "@/features/master/appl-options";
import { fetchLoanPurposes, type LoanPurpose } from "@/features/master/loan-purposes";
import { useLoanSchemeOptions } from "@/features/lookups";
import { fetchLoanSchemeCharges } from "@/features/master/loan-schemes/services/loan-schemes-client";
import type { LoanSchemeCharge } from "@/features/master/loan-schemes/types/loan-schemes.types";
import { fetchGroups } from "@/features/onboarding/group-management/services/group-client";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import { fetchMemberById } from "@/features/onboarding/member-registration/services/member-client";
import type { Member } from "@/features/onboarding/member-registration/types/member.types";
import { fetchMember360 } from "@/features/onboarding/member-360/services/member-360-client";
import type { Member360 } from "@/features/onboarding/member-360/types/member-360.types";
import { OPT_RELATION } from "../../los-application.constants";
import {
  fetchBorrowerLookup,
  fetchLoanApplicationDetail,
  isLosClientError,
  saveCharge,
  saveGuarantor,
  saveMortgage,
  saveProject,
  submitLoanApplication,
  submitLoanApplicationBulk,
  updateLoanApplication,
} from "../../services/los-client";
import type {
  LoanApplicationCharge,
  LoanApplicationDetail,
  LoanApplicationGuarantor,
  LoanApplicationMortgage,
  LoanApplicationProject,
  LoanBorrowerLookupItem,
} from "../../types/los.types";
import { useLoanApplicableSlab } from "../hooks/useLoanApplicableSlab";
import {
  useLoanDisbursement,
  type MemberRegisteredBankDetails,
} from "../hooks/useLoanDisbursement";
import { useLoanQuotation } from "../hooks/useLoanQuotation";
import {
  emptyDisbursementDraft,
  emptyHouseholdDraft,
  validateDisbursementDraft,
  validateJointHolderSet,
  type DisbursementDraft,
  type GroupMemberDraft,
  type HouseholdDraft,
  type LoanApplicationMode,
  type LoanApplicationSectionKey,
} from "../schemas/loan-application.schema";
import {
  buildGroupBulkAddPayload,
  buildGroupEditPayload,
  buildIndividualAddPayload,
  buildIndividualEditPayload,
  computeGroupAggregateTotals,
} from "../utils/loan-application-payload";
import {
  calculateLoanQuotation,
  computeMemberLoanHistorySummary,
  paiseToRupees,
  parseRupeesToPaise,
  resolveApplicableSlab,
} from "../utils/loan-calculations";
import { LoanApplicationHeader } from "./LoanApplicationHeader";
import {
  LoanApplicationSteps,
  type LoanSectionStepItem,
} from "./LoanApplicationSteps";
import { LoanBorrowerSection } from "./LoanBorrowerSection";
import { LoanDisbursementSection } from "./LoanDisbursementSection";
import { LoanGroupMembersTable } from "./LoanGroupMembersTable";
import { LoanGroupSetup } from "./LoanGroupSetup";
import { LoanHouseholdAssessment } from "./LoanHouseholdAssessment";
import { LoanJointHolderSection } from "./LoanJointHolderSection";
import { LoanPreviousHistory } from "./LoanPreviousHistory";
import { LoanRepaymentSummary } from "./LoanRepaymentSummary";
import { LoanRequirementSection } from "./LoanRequirementSection";
import type { PendingChargeDraft } from "./LoanChargesSection";
import type { PendingGuarantorDraft } from "./LoanGuarantorSection";
import type { PendingMortgageDraft } from "./LoanMortgageSection";
import {
  emptyProjectDraft,
  type ProjectFormDraft,
} from "./LoanProjectsSection";

const LoanGroupMemberDrawer = dynamic(
  () =>
    import("./LoanGroupMemberDrawer").then((m) => m.LoanGroupMemberDrawer),
  { ssr: false },
);
const LoanChargesSection = dynamic(
  () => import("./LoanChargesSection").then((m) => m.LoanChargesSection),
  { ssr: false },
);
const LoanGuarantorSection = dynamic(
  () => import("./LoanGuarantorSection").then((m) => m.LoanGuarantorSection),
  { ssr: false },
);
const LoanMortgageSection = dynamic(
  () => import("./LoanMortgageSection").then((m) => m.LoanMortgageSection),
  { ssr: false },
);
const LoanProjectsSection = dynamic(
  () => import("./LoanProjectsSection").then((m) => m.LoanProjectsSection),
  { ssr: false },
);
const LoanApplicationReview = dynamic(
  () =>
    import("./LoanApplicationReview").then((m) => m.LoanApplicationReview),
  { ssr: false },
);
const ConfirmDialog = dynamic(
  () => import("@/components/shared/ConfirmDialog").then((m) => m.ConfirmDialog),
  { ssr: false },
);

const SECTION_ORDER: LoanApplicationSectionKey[] = [
  "basic",
  "charges",
  "guarantor",
  "mortgage",
  "projects",
];

function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export type LoanApplicationWorkspaceProps = {
  mode: "create" | "edit";
  applicationId?: number | null;
  isHead: boolean;
  defaultBranchId: number | null;
  defaultBranchName: string;
};

export function LoanApplicationWorkspace({
  mode,
  applicationId = null,
  isHead,
  defaultBranchId,
  defaultBranchName,
}: LoanApplicationWorkspaceProps) {
  const t = useTranslations("los.applications.workspace");
  const format = useFormatter();
  const router = useRouter();

  const money = useCallback(
    (v: number) =>
      format.number(v, {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
      }),
    [format],
  );

  const { schemes, loading: schemesLoading } = useLoanSchemeOptions();

  // Persistent entity state (preserved cleanly on child retry)
  const [persistedAppId, setPersistedAppId] = useState<number | null>(
    mode === "edit" && applicationId ? applicationId : null,
  );
  const [loadedDetail, setLoadedDetail] = useState<LoanApplicationDetail | null>(
    null,
  );
  const [editLoading, setEditLoading] = useState(mode === "edit");
  const [editLoadError, setEditLoadError] = useState<string | null>(null);

  // Core navigation & mode
  const [appMode, setAppMode] = useState<LoanApplicationMode>("individual");
  const [activeSection, setActiveSection] =
    useState<LoanApplicationSectionKey>("basic");
  const [dirty, setDirty] = useState(false);

  // Header & terms state
  const [applicationDate, setApplicationDate] = useState(todayIsoDate);
  const [branchId, setBranchId] = useState(
    defaultBranchId ? String(defaultBranchId) : "",
  );
  const [branchName, setBranchName] = useState(defaultBranchName);
  const [centerName, setCenterName] = useState("");
  const [foId, setFoId] = useState("");
  const [schemeId, setSchemeId] = useState("");
  const [purposeId, setPurposeId] = useState("");
  const [purposeDisplayLabel, setPurposeDisplayLabel] = useState<string | null>(
    null,
  );
  const [requestedAmount, setRequestedAmount] = useState("");
  const [tenure, setTenure] = useState("");
  const [tenureTouched, setTenureTouched] = useState(false);
  const [remarks, setRemarks] = useState("");

  // Individual borrower + joint holders + history
  const [primaryMember, setPrimaryMember] = useState<Member | null>(null);
  const [jointHolders, setJointHolders] = useState<(Member | null)[]>([]);
  const [memberFetchState, setMemberFetchState] = useState<{
    memberId: number;
    m360: Member360 | null;
    lookupInfo: LoanBorrowerLookupItem | null;
    error: string | null;
  } | null>(null);

  // Group setup + roster members
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);
  const [groupMembers, setGroupMembers] = useState<GroupMemberDraft[]>([]);
  const [memberDrawerState, setMemberDrawerState] = useState<{
    open: boolean;
    mode: "add" | "edit" | "view";
    targetCustomerId: number | null;
  }>({ open: false, mode: "add", targetCustomerId: null });

  // Confirmation dialogs
  const [pendingGroupResetAction, setPendingGroupResetAction] = useState<{
    title: string;
    description: string;
    apply: () => void;
  } | null>(null);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);

  // Household & Disbursement
  const [household, setHousehold] =
    useState<HouseholdDraft>(emptyHouseholdDraft);
  const [disbursement, setDisbursement] = useState<DisbursementDraft>(
    emptyDisbursementDraft,
  );

  // Child sections: Charges, Guarantors, Mortgages, Projects
  const [schemeChargesState, setSchemeChargesState] = useState<{
    schemeId: number;
    items: LoanSchemeCharge[];
  } | null>(null);
  const [relationshipOptions, setRelationshipOptions] = useState<ApplOption[]>(
    [],
  );
  const [purposesState, setPurposesState] = useState<{
    loaded: boolean;
    items: LoanPurpose[];
  }>({ loaded: false, items: [] });
  const [persistedCharges, setPersistedCharges] = useState<
    LoanApplicationCharge[]
  >([]);
  const [pendingCharges, setPendingCharges] = useState<PendingChargeDraft[]>(
    [],
  );
  const [persistedGuarantors, setPersistedGuarantors] = useState<
    LoanApplicationGuarantor[]
  >([]);
  const [pendingGuarantors, setPendingGuarantors] = useState<
    PendingGuarantorDraft[]
  >([]);
  const [persistedMortgages, setPersistedMortgages] = useState<
    LoanApplicationMortgage[]
  >([]);
  const [pendingMortgages, setPendingMortgages] = useState<
    PendingMortgageDraft[]
  >([]);
  const [persistedProject, setPersistedProject] =
    useState<LoanApplicationProject | null>(null);
  const [projectDraft, setProjectDraft] = useState<ProjectFormDraft>(() =>
    emptyProjectDraft(""),
  );

  // Submission & validation feedback
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingChild, setSavingChild] = useState(false);
  const savingLockRef = useRef(false);

  const selectedScheme = useMemo(
    () => schemes.find((s) => String(s.id) === schemeId) ?? null,
    [schemes, schemeId],
  );

  // Load Edit Application Record when editing
  useEffect(() => {
    if (mode !== "edit" || !applicationId) return;

    const controller = new AbortController();

    fetchLoanApplicationDetail(applicationId, controller.signal)
      .then(async (detail) => {
        if (controller.signal.aborted) return;
        setLoadedDetail(detail);
        setPersistedAppId(detail.application_id);
        setAppMode(detail.cust_type_cd === 1 ? "group" : "individual");
        setApplicationDate(
          detail.application_date?.slice(0, 10) || todayIsoDate(),
        );
        setBranchId(detail.branch_id ? String(detail.branch_id) : "");
        setBranchName(detail.branch_name || defaultBranchName);
        setFoId(detail.fo_id ? String(detail.fo_id) : "");
        setSchemeId(detail.scheme_id ? String(detail.scheme_id) : "");
        setPurposeId(detail.purpose_id ? String(detail.purpose_id) : "");
        setPurposeDisplayLabel(detail.purpose || null);
        setRequestedAmount(detail.appl_amount ? String(detail.appl_amount) : "");
        setTenure(detail.appl_tenure ? String(detail.appl_tenure) : "");
        setTenureTouched(Boolean(detail.appl_tenure));
        setRemarks(detail.remarks || "");

        setDisbursement({
          paymentModeCd: String(detail.payment_mode_cd ?? 1),
          receiverName:
            detail.payment_mode_cd === 1 ? detail.beneficiary_name || "" : "",
          payeeName:
            detail.payment_mode_cd === 2 ? detail.beneficiary_name || "" : "",
          beneficiaryName:
            detail.payment_mode_cd === 3 ? detail.beneficiary_name || "" : "",
          bankName: detail.bank_name || "",
          bankBranch: "",
          bankAccountNo: detail.bank_account_no || "",
          confirmAccountNo: detail.bank_account_no || "",
          ifscCode: detail.ifsc_code || "",
          sbAccountId: detail.sb_account_id ? String(detail.sb_account_id) : "",
          adjustmentRef: detail.adjustment_ref || "",
          autofilledFromMember: false,
        });

        setPersistedCharges(detail.charges ?? []);
        setPersistedGuarantors(detail.guarantors ?? []);
        setPersistedMortgages(detail.mortgages ?? []);
        setPersistedProject(detail.project ?? null);

        // Hydrate member / joint / group objects cleanly
        if (detail.cust_type_cd === 2 && detail.cust_id_primary) {
          const [primaryRes, j1Res, j2Res] = await Promise.all([
            fetchMemberById(detail.cust_id_primary, controller.signal).catch(
              () => null,
            ),
            detail.cust_id_joint1
              ? fetchMemberById(detail.cust_id_joint1, controller.signal).catch(
                  () => null,
                )
              : Promise.resolve(null),
            detail.cust_id_joint2
              ? fetchMemberById(detail.cust_id_joint2, controller.signal).catch(
                  () => null,
                )
              : Promise.resolve(null),
          ]);
          if (controller.signal.aborted) return;
          if (primaryRes) setPrimaryMember(primaryRes);
          const nextJoints: (Member | null)[] = [];
          if (j1Res) nextJoints.push(j1Res);
          if (j2Res) nextJoints.push(j2Res);
          setJointHolders(nextJoints);
        } else if (detail.cust_type_cd === 1) {
          if (detail.group_id) {
            const grpRes = await fetchGroups(
              { groupId: detail.group_id, perPage: 1 },
              controller.signal,
            ).catch(() => null);
            if (!controller.signal.aborted && grpRes?.items[0]) {
              setSelectedGroup(grpRes.items[0]);
              setCenterName(grpRes.items[0].centerName || "");
            }
          }
          setGroupMembers(
            (detail.members ?? []).map((m) => ({
              customerId: m.customer_id,
              memberCode: m.ref_code || `#${m.customer_id}`,
              memberName: m.member_name,
              mobileNo: m.mobile_no,
              branchId: detail.branch_id,
              branchName: detail.branch_name,
              centerId: null,
              centerName: null,
              kycVerifiedCount: 1,
              kycCount: 1,
              loanPurpose: m.loan_purpose || "",
              requestedAmount: String(m.requested_amount ?? ""),
              household: {
                ...emptyHouseholdDraft(),
                fallbackMonthlyIncome:
                  m.monthly_income != null ? String(m.monthly_income) : "",
                fallbackMonthlyExpense:
                  m.monthly_expense != null ? String(m.monthly_expense) : "",
                externalMonthlyObligation:
                  m.existing_loan_obligation != null
                    ? String(m.existing_loan_obligation)
                    : "",
              },
            })),
          );
        }
      })
      .catch((err: unknown) => {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setEditLoadError(
          isLosClientError(err) || err instanceof Error
            ? err.message
            : t("errors.loadEditFailed"),
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setEditLoading(false);
      });

    return () => controller.abort();
  }, [mode, applicationId, defaultBranchName, t]);

  // Warn user on browser close/reload when dirty
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  // Load relationship options & active Loan Purposes master once
  useEffect(() => {
    const controller = new AbortController();
    fetchApplOptions(OPT_RELATION)
      .then((opts) => {
        if (!controller.signal.aborted) setRelationshipOptions(opts);
      })
      .catch(() => undefined);
    fetchLoanPurposes({ isActive: 1, perPage: 200 }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setPurposesState({ loaded: true, items: res.items });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setPurposesState({ loaded: true, items: [] });
        }
      });
    return () => controller.abort();
  }, []);

  // Load scheme charges whenever selected scheme changes (preview only; never posts accounting entries)
  useEffect(() => {
    const id = Number(schemeId);
    if (!id) return;
    const controller = new AbortController();
    fetchLoanSchemeCharges({ schemeId: id, isActive: 1, perPage: 100 }, controller.signal)
      .then((res) => {
        if (!controller.signal.aborted) {
          setSchemeChargesState({ schemeId: id, items: res.items });
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setSchemeChargesState({ schemeId: id, items: [] });
        }
      });
    return () => controller.abort();
  }, [schemeId]);

  const activeSchemeIdNum = Number(schemeId) || 0;
  const schemeChargesLoading = Boolean(
    activeSchemeIdNum && schemeChargesState?.schemeId !== activeSchemeIdNum,
  );
  const schemeCharges = useMemo(
    () =>
      activeSchemeIdNum && schemeChargesState?.schemeId === activeSchemeIdNum
        ? schemeChargesState.items
        : [],
    [activeSchemeIdNum, schemeChargesState],
  );

  // Individual Primary Member Hydration (`fetchMemberById`, `fetchMember360`, `fetchBorrowerLookup`)
  const activePrimaryMemberId =
    appMode === "individual" ? (primaryMember?.memberId ?? null) : null;
  const activePrimaryMemberCode =
    appMode === "individual" && primaryMember?.memberCode != null
      ? String(primaryMember.memberCode)
      : "";

  useEffect(() => {
    if (!activePrimaryMemberId || !activePrimaryMemberCode) return;

    const controller = new AbortController();

    Promise.all([
      fetchMemberById(activePrimaryMemberId, controller.signal).catch(
        () => null,
      ),
      fetchMember360(activePrimaryMemberCode, 0, controller.signal).catch(
        () => null,
      ),
      fetchBorrowerLookup(
        {
          keyword: activePrimaryMemberCode,
          cust_type_cd: 1,
          per_page: 10,
        },
        controller.signal,
      ).catch(() => null),
    ]).then(([fullMember, m360, lookup]) => {
      if (controller.signal.aborted) return;
      if (fullMember) {
        setPrimaryMember((prev) =>
          prev && prev.memberId === fullMember.memberId ? fullMember : prev,
        );
        if (fullMember.branchId && !branchId) {
          setBranchId(String(fullMember.branchId));
          setBranchName(fullMember.branchName || defaultBranchName);
        }
        if (fullMember.foId && !foId) {
          setFoId(String(fullMember.foId));
        }
        if (
          fullMember.monthlyIncome != null ||
          fullMember.monthlyExpense != null
        ) {
          setHousehold((prev) => {
            const touched =
              prev.applicantIncome ||
              prev.spouseIncome ||
              prev.fallbackMonthlyIncome ||
              prev.foodExpense ||
              prev.fallbackMonthlyExpense;
            if (touched) return prev;
            return {
              ...prev,
              fallbackMonthlyIncome:
                fullMember.monthlyIncome != null
                  ? String(fullMember.monthlyIncome)
                  : "",
              fallbackMonthlyExpense:
                fullMember.monthlyExpense != null
                  ? String(fullMember.monthlyExpense)
                  : "",
            };
          });
        }
      }
      const match =
        lookup?.items.find((i) => i.member_id === activePrimaryMemberId) ?? null;
      setMemberFetchState({
        memberId: activePrimaryMemberId,
        m360,
        lookupInfo: match,
        error: m360 ? null : t("history.loadUnavailable"),
      });
    });

    return () => controller.abort();
  }, [
    activePrimaryMemberId,
    activePrimaryMemberCode,
    branchId,
    foId,
    defaultBranchName,
    t,
  ]);

  const memberDetailLoading = Boolean(
    activePrimaryMemberId && memberFetchState?.memberId !== activePrimaryMemberId,
  );
  const historyLoading = memberDetailLoading;
  const member360 =
    activePrimaryMemberId && memberFetchState?.memberId === activePrimaryMemberId
      ? memberFetchState.m360
      : null;
  const borrowerLookupInfo =
    activePrimaryMemberId && memberFetchState?.memberId === activePrimaryMemberId
      ? memberFetchState.lookupInfo
      : null;
  const historyError =
    activePrimaryMemberId && memberFetchState?.memberId === activePrimaryMemberId
      ? memberFetchState.error
      : null;

  // Registered Bank Details for Primary Member (recomputed safely)
  const registeredBank = useMemo<MemberRegisteredBankDetails | null>(() => {
    if (!primaryMember || appMode !== "individual") return null;
    return {
      beneficiaryName: primaryMember.memberName || "",
      bankName: primaryMember.bankName || "",
      bankBranch: primaryMember.bankBranch || "",
      bankAccountNo: primaryMember.bankAccountNo || "",
      ifscCode: primaryMember.ifscCode || "",
    };
  }, [primaryMember, appMode]);

  // Disbursement management hook
  const {
    paymentModes,
    sbAccounts,
    sbLoading,
    sbError,
    applyRegisteredBankDetails,
    handleModeChange,
  } = useLoanDisbursement({
    memberId:
      appMode === "individual" ? (primaryMember?.memberId ?? null) : null,
    isGroupMode: appMode === "group",
    registeredBank,
    draft: disbursement,
    onChangeDraft: useCallback((updater) => {
      setDisbursement((prev) => updater(prev));
      setDirty(true);
    }, []),
  });

  // Auto-select Individual primary member registered bank details when Bank Transfer active and member changes
  const lastAutofilledMemberRef = useRef<number | null>(null);
  useEffect(() => {
    if (
      appMode !== "individual" ||
      mode === "edit" ||
      !primaryMember?.memberId ||
      Number(disbursement.paymentModeCd) !== 3
    ) {
      return;
    }
    if (lastAutofilledMemberRef.current === primaryMember.memberId) return;
    lastAutofilledMemberRef.current = primaryMember.memberId;
    applyRegisteredBankDetails();
  }, [
    appMode,
    mode,
    primaryMember?.memberId,
    disbursement.paymentModeCd,
    applyRegisteredBankDetails,
  ]);

  const numericRequestedAmount = useMemo(() => {
    if (appMode === "individual") {
      return Number(requestedAmount) || 0;
    }
    return paiseToRupees(
      groupMembers.reduce(
        (sum, m) => sum + parseRupeesToPaise(m.requestedAmount),
        BigInt(0),
      ),
    );
  }, [appMode, requestedAmount, groupMembers]);

  // Applicable ROI slab hook
  const { slabs: schemeSlabs, resolution: slabResolution } =
    useLoanApplicableSlab({
      schemeId: selectedScheme?.id ?? null,
      amount: appMode === "individual" ? numericRequestedAmount : 0,
      applicationDate,
    });

  // For group setup, pick highest-duration / representative active slab on scheme if available
  const defaultGroupSlab = useMemo(() => {
    if (!selectedScheme) return null;
    const active = schemeSlabs.filter((s) => s.isActive);
    return active[0] ?? null;
  }, [selectedScheme, schemeSlabs]);

  const targetSlabForTenure =
    appMode === "individual" ? slabResolution.slab : defaultGroupSlab;
  const effectiveTenure =
    !tenureTouched && !tenure.trim() && targetSlabForTenure?.maxDuration
      ? String(targetSlabForTenure.maxDuration)
      : tenure;

  // Group quotation aggregation with full resolved slabs
  const groupSummaryTotals = useMemo(() => {
    if (appMode !== "group" || !selectedScheme) return null;
    const tNum = Number(effectiveTenure) || 0;
    return computeGroupAggregateTotals(
      groupMembers.map((gm) => {
        const amt = Number(gm.requestedAmount) || 0;
        const res = resolveApplicableSlab(
          schemeSlabs,
          selectedScheme.id,
          amt,
          applicationDate,
        );
        const quotation =
          res.slab && amt > 0 && tNum > 0
            ? calculateLoanQuotation({
                principal: amt,
                roiPercent: res.slab.roi,
                tenure: tNum,
                scheme: selectedScheme,
                slab: res.slab,
                applicationDate,
              })
            : null;
        return { requestedAmount: amt, quotation };
      }),
    );
  }, [appMode, selectedScheme, schemeSlabs, groupMembers, effectiveTenure, applicationDate]);

  // Applicable upfront & total charges from scheme preview or persisted charges
  const totalChargesSummary = useMemo(() => {
    if (persistedAppId && persistedCharges.length > 0) {
      const total = paiseToRupees(
        persistedCharges.reduce(
          (s, c) => s + parseRupeesToPaise(c.net_amount),
          BigInt(0),
        ),
      );
      return { total, upfront: total };
    }
    return { total: 0, upfront: 0 };
  }, [persistedAppId, persistedCharges]);

  // Live Individual Quotation Hook
  const numericTenure = Number(effectiveTenure) || 0;
  const { quotation: individualQuotation, previewLoading } = useLoanQuotation({
    applicationId: appMode === "individual" ? persistedAppId : null,
    principal: appMode === "individual" ? numericRequestedAmount : 0,
    tenure: numericTenure,
    scheme: selectedScheme,
    slab: slabResolution.slab,
    applicationDate,
    applicableChargesTotal: totalChargesSummary.total,
    upfrontDeductionsTotal: totalChargesSummary.upfront,
  });

  // Member loan history & automatic cycle
  const historySummary = useMemo(() => {
    if (!member360 && !loadedDetail) return null;
    return computeMemberLoanHistorySummary(member360, {
      editingApplicationId: persistedAppId,
      backendLoanCycle: loadedDetail?.loan_cycle ?? null,
    });
  }, [member360, loadedDetail, persistedAppId]);

  const headerComplete = useMemo(() => {
    if (appMode !== "group") return true;
    return Boolean(
      applicationDate &&
        branchId &&
        selectedGroup?.groupId &&
        selectedScheme?.id &&
        foId &&
        numericTenure > 0,
    );
  }, [
    appMode,
    applicationDate,
    branchId,
    selectedGroup?.groupId,
    selectedScheme?.id,
    foId,
    numericTenure,
  ]);

  // Navigation step status badges
  const steps: LoanSectionStepItem[] = useMemo(() => {
    const basicDone =
      appMode === "individual"
        ? Boolean(
            primaryMember &&
              selectedScheme &&
              slabResolution.status === "resolved" &&
              numericRequestedAmount > 0 &&
              numericTenure > 0,
          )
        : Boolean(headerComplete && groupMembers.length > 0);

    const guarantorCount =
      persistedGuarantors.filter((g) => !g.release_date).length +
      pendingGuarantors.length;
    const mortgageCount =
      persistedMortgages.filter((m) => !m.release_date).length +
      pendingMortgages.length;
    const chargeCount = persistedCharges.length + pendingCharges.length;

    const guarantorNA =
      selectedScheme != null &&
      !selectedScheme.isGuarantorReqd &&
      guarantorCount === 0;
    const mortgageNA =
      selectedScheme != null &&
      !selectedScheme.isMortgageReqd &&
      mortgageCount === 0;

    return [
      {
        key: "basic",
        number: "01",
        labelKey: "basic",
        status: basicDone ? "completed" : "pending",
      },
      {
        key: "charges",
        number: "02",
        labelKey: "charges",
        status: chargeCount > 0 ? "completed" : "pending",
        countBadge: chargeCount,
      },
      {
        key: "guarantor",
        number: "03",
        labelKey: "guarantor",
        status: guarantorCount > 0 ? "completed" : guarantorNA ? "not_applicable" : "pending",
        countBadge: guarantorCount,
      },
      {
        key: "mortgage",
        number: "04",
        labelKey: "mortgage",
        status: mortgageCount > 0 ? "completed" : mortgageNA ? "not_applicable" : "pending",
        countBadge: mortgageCount,
      },
      {
        key: "projects",
        number: "05",
        labelKey: "projects",
        status:
          persistedProject || projectDraft.projectName.trim()
            ? "completed"
            : "pending",
      },
    ];
  }, [
    appMode,
    primaryMember,
    selectedScheme,
    slabResolution.status,
    numericRequestedAmount,
    numericTenure,
    headerComplete,
    groupMembers.length,
    persistedGuarantors,
    pendingGuarantors.length,
    persistedMortgages,
    pendingMortgages.length,
    persistedCharges.length,
    pendingCharges.length,
    persistedProject,
    projectDraft.projectName,
  ]);

  const paymentModeLabel =
    paymentModes.find((m) => String(m.code) === disbursement.paymentModeCd)
      ?.label ?? "";

  // Confirmation helper when changing Group / Scheme / FO with active members
  const guardGroupDependencyChange = (
    title: string,
    description: string,
    apply: () => void,
  ) => {
    if (appMode === "group" && groupMembers.length > 0) {
      setPendingGroupResetAction({ title, description, apply });
      return;
    }
    apply();
  };

  // Validate before persistence
  const validateBasicAndPayment = useCallback((): boolean => {
    const nextErrors: Record<string, string> = {};

    if (!applicationDate) nextErrors.applicationDate = t("errors.dateRequired");
    if (!branchId) nextErrors.branchId = t("errors.branchRequired");
    if (!selectedScheme) nextErrors.schemeId = t("errors.schemeRequired");
    if (!numericTenure || numericTenure <= 0) {
      nextErrors.tenure = t("errors.tenureRequired");
    }

    if (appMode === "individual") {
      if (!primaryMember) {
        nextErrors.primaryMember = t("errors.borrowerRequired");
      }
      const jointErrs = validateJointHolderSet(
        primaryMember?.memberId ?? null,
        jointHolders[0]?.memberId ?? null,
        jointHolders[1]?.memberId ?? null,
      );
      if (jointErrs.joint1 || jointErrs.joint2) {
        nextErrors.joint = t("errors.jointInvalid");
      }
      if (!numericRequestedAmount || numericRequestedAmount <= 0) {
        nextErrors.requestedAmount = t("errors.amountRequired");
      }
      if (slabResolution.status !== "resolved" || !slabResolution.slab) {
        nextErrors.requestedAmount = t("errors.validSlabRequired");
      } else if (
        slabResolution.slab.maxDuration != null &&
        numericTenure > slabResolution.slab.maxDuration
      ) {
        nextErrors.tenure = t("tenure.exceedsMaxError", {
          max: slabResolution.slab.maxDuration,
          unit:
            selectedScheme?.repayScheduleDesc ||
            t("tenure.units.installments"),
        });
      }
    } else {
      if (!selectedGroup) nextErrors.groupId = t("errors.groupRequired");
      if (!foId) nextErrors.foId = t("errors.fieldOfficerRequired");
      if (groupMembers.length === 0) {
        nextErrors.groupMembers = t("errors.groupMembersRequired");
      } else {
        for (const gm of groupMembers) {
          const amt = Number(gm.requestedAmount) || 0;
          const res = selectedScheme
            ? resolveApplicableSlab(
                schemeSlabs,
                selectedScheme.id,
                amt,
                applicationDate,
              )
            : { status: "missing" as const, slab: null };
          if (
            !gm.loanPurpose.trim() ||
            amt <= 0 ||
            res.status !== "resolved" ||
            !res.slab ||
            (res.slab.maxDuration != null && numericTenure > res.slab.maxDuration)
          ) {
            nextErrors.groupMembers = t("errors.invalidGroupMemberRow", {
              name: gm.memberName,
            });
            break;
          }
        }
      }
    }

    // Payment mode validation
    const payErrs = validateDisbursementDraft(disbursement, {
      isGroupHeader: appMode === "group",
      requireSbAccountSelection: appMode === "individual",
    });
    for (const [k, v] of Object.entries(payErrs)) {
      nextErrors[k] = v;
    }

    // Scheme guarantor / mortgage requirement check on Final Submit
    if (
      selectedScheme?.isGuarantorReqd &&
      persistedGuarantors.filter((g) => !g.release_date).length +
        pendingGuarantors.length ===
        0
    ) {
      nextErrors.guarantor = t("errors.guarantorRequiredByScheme");
    }
    if (
      selectedScheme?.isMortgageReqd &&
      persistedMortgages.filter((m) => !m.release_date).length +
        pendingMortgages.length ===
        0
    ) {
      nextErrors.mortgage = t("errors.mortgageRequiredByScheme");
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      if (
        nextErrors.primaryMember ||
        nextErrors.groupId ||
        nextErrors.schemeId ||
        nextErrors.requestedAmount ||
        nextErrors.tenure ||
        nextErrors.groupMembers
      ) {
        setActiveSection("basic");
      }
      return false;
    }
    return true;
  }, [
    applicationDate,
    branchId,
    selectedScheme,
    numericTenure,
    appMode,
    primaryMember,
    jointHolders,
    numericRequestedAmount,
    slabResolution,
    selectedGroup,
    foId,
    groupMembers,
    schemeSlabs,
    disbursement,
    persistedGuarantors,
    pendingGuarantors.length,
    persistedMortgages,
    pendingMortgages.length,
    t,
  ]);

  // Persist pending child items sequentially after we have a real `applicationId`
  const persistQueuedChildren = async (appId: number) => {
    const remainingCharges = [...pendingCharges];
    while (remainingCharges.length > 0) {
      const next = remainingCharges[0]!;
      const saved = await saveCharge(
        {
          application_id: appId,
          charge_id: next.chargeId,
          charge_amount: next.chargeAmount,
          waived_amount: next.waivedAmount > 0 ? next.waivedAmount : undefined,
          waiver_reason: next.waiverReason || undefined,
        },
        "add",
      );
      setPersistedCharges((prev) => [...prev, saved]);
      remainingCharges.shift();
      setPendingCharges([...remainingCharges]);
    }

    const remainingGuarantors = [...pendingGuarantors];
    while (remainingGuarantors.length > 0) {
      const next = remainingGuarantors[0]!;
      const saved = await saveGuarantor(
        {
          application_id: appId,
          guarantor_id: next.guarantorId,
          relationship_with_borrower: next.relationship,
          guarantee_amount: next.guaranteeAmount || undefined,
          consent_date: next.consentDate || undefined,
          consent_document_path: next.docPath || undefined,
        },
        "add",
      );
      setPersistedGuarantors((prev) => [...prev, saved]);
      remainingGuarantors.shift();
      setPendingGuarantors([...remainingGuarantors]);
    }

    const remainingMortgages = [...pendingMortgages];
    while (remainingMortgages.length > 0) {
      const next = remainingMortgages[0]!;
      const saved = await saveMortgage(
        {
          application_id: appId,
          collateral_type_cd: next.collateralTypeCd,
          mortgage_description: next.description,
          ownership_type_cd: next.ownershipTypeCd,
          market_value: next.marketValue || undefined,
          mortgage_execution_date: next.executionDate || undefined,
        },
        "add",
      );
      setPersistedMortgages((prev) => [...prev, saved]);
      remainingMortgages.shift();
      setPendingMortgages([...remainingMortgages]);
    }

    if (projectDraft.projectName.trim() && !persistedProject) {
      const savedProj = await saveProject(
        {
          application_id: appId,
          project_name: projectDraft.projectName.trim(),
          project_category: projectDraft.projectCategory.trim() || undefined,
          business_activity: projectDraft.businessActivity.trim() || undefined,
          project_address: projectDraft.projectAddress.trim() || undefined,
          total_project_cost: projectDraft.totalProjectCost
            ? Number(projectDraft.totalProjectCost)
            : undefined,
          applicant_contribution: projectDraft.applicantContribution
            ? Number(projectDraft.applicantContribution)
            : undefined,
          proposed_loan_amount: projectDraft.proposedLoanAmount
            ? Number(projectDraft.proposedLoanAmount)
            : undefined,
          expected_monthly_net_income: projectDraft.expectedMonthlyNetIncome
            ? Number(projectDraft.expectedMonthlyNetIncome)
            : undefined,
          existing_monthly_income: projectDraft.existingMonthlyIncome
            ? Number(projectDraft.existingMonthlyIncome)
            : undefined,
        },
        "add",
      );
      setPersistedProject(savedProj);
    }
  };

  // Unified save/submit with idempotent child-retry safety
  const handlePersist = async () => {
    if (savingLockRef.current) return;
    setSubmitError(null);
    setSubmitNotice(null);

    if (!validateBasicAndPayment()) {
      setSubmitError(t("errors.fixValidationBeforeSave"));
      return;
    }

    savingLockRef.current = true;
    setSaving(true);
    try {
      const repayDurationCd =
        slabResolution.slab?.repayScheduleCd ??
        selectedScheme?.repayScheduleCd ??
        4;
      const parsedPurposeId = purposeId.trim() ? Number(purposeId) : null;

      let activeId = persistedAppId;

      if (!activeId) {
        const created =
          appMode === "individual"
            ? await submitLoanApplication(
                buildIndividualAddPayload({
                  applicationDate,
                  custTypeCd: 2,
                  custIdPrimary: primaryMember!.memberId,
                  custIdJoint1: jointHolders[0]?.memberId ?? null,
                  custIdJoint2: jointHolders[1]?.memberId ?? null,
                  schemeId: selectedScheme!.id,
                  purposeId: parsedPurposeId,
                  applAmount: numericRequestedAmount,
                  applTenure: numericTenure,
                  repayDurationCd,
                  foId: foId ? Number(foId) : null,
                  branchId: branchId ? Number(branchId) : null,
                  remarks,
                  disbursement,
                }),
              )
            : await submitLoanApplicationBulk(
                buildGroupBulkAddPayload({
                  applicationDate,
                  groupId: selectedGroup!.groupId,
                  centerId: selectedGroup!.centerId,
                  schemeId: selectedScheme!.id,
                  purposeId: parsedPurposeId,
                  applTenure: numericTenure,
                  repayDurationCd,
                  foId: foId ? Number(foId) : null,
                  branchId: branchId ? Number(branchId) : null,
                  remarks,
                  disbursement,
                  members: groupMembers,
                }),
              );

        activeId = created.application_id;
        setPersistedAppId(activeId);
        setLoadedDetail(created);
      } else {
        const updated =
          appMode === "individual"
            ? await updateLoanApplication(
                buildIndividualEditPayload({
                  applicationId: activeId,
                  applAmount: numericRequestedAmount,
                  applTenure: numericTenure,
                  repayDurationCd,
                  purposeId: parsedPurposeId,
                  foId: foId ? Number(foId) : null,
                  custIdJoint1: jointHolders[0]?.memberId ?? null,
                  custIdJoint2: jointHolders[1]?.memberId ?? null,
                  remarks,
                  disbursement,
                }),
              )
            : await updateLoanApplication(
                buildGroupEditPayload({
                  applicationId: activeId,
                  groupId: selectedGroup?.groupId ?? null,
                  applTenure: numericTenure,
                  repayDurationCd,
                  foId: foId ? Number(foId) : null,
                  remarks,
                  disbursement,
                  members: groupMembers,
                }),
              );
        setLoadedDetail(updated);
      }

      if (activeId) {
        await persistQueuedChildren(activeId);
      }

      setDirty(false);
      setReviewOpen(false);
      setSubmitNotice(
        mode === "edit" ? t("notices.updated") : t("notices.created"),
      );
      router.push("/los/applications");
    } catch (err: unknown) {
      setSubmitError(
        isLosClientError(err) || err instanceof Error
          ? err.message
          : t("errors.saveFailed"),
      );
    } finally {
      savingLockRef.current = false;
      setSaving(false);
    }
  };

  // Back / Cancel handling with unsaved guard
  const handleRequestBack = () => {
    if (dirty && !saving) {
      setLeaveConfirmOpen(true);
      return;
    }
    router.push("/los/applications");
  };

  // Loading Skeleton during edit fetch
  if (editLoading) {
    return (
      <div className="space-y-4" role="status" aria-busy="true">
        <Skeleton className="h-24 w-full rounded-xl" />
        <Skeleton className="h-12 w-full rounded-xl" />
        <div className="grid gap-4 xl:grid-cols-12">
          <div className="space-y-3 xl:col-span-8">
            <Skeleton className="h-72 w-full rounded-xl" />
            <Skeleton className="h-48 w-full rounded-xl" />
          </div>
          <div className="space-y-3 xl:col-span-4">
            <Skeleton className="h-64 w-full rounded-xl" />
            <Skeleton className="h-52 w-full rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  if (editLoadError) {
    return (
      <div className="space-y-4">
        <Button
          type="button"
          variant="secondary"
          icon={ArrowLeft}
          onClick={() => router.push("/los/applications")}
        >
          {t("header.back")}
        </Button>
        <Alert tone="error">{editLoadError}</Alert>
      </div>
    );
  }

  const currentStepIdx = SECTION_ORDER.indexOf(activeSection);

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 pb-8">
      <LoanApplicationHeader
        mode={mode}
        appMode={appMode}
        onChangeAppMode={(next) => {
          if (next === appMode || mode === "edit") return;
          setAppMode(next);
          setFieldErrors({});
          setSubmitError(null);
          setDirty(true);
        }}
        applicationNo={loadedDetail?.application_no ?? null}
        applStatusCd={loadedDetail?.appl_status_cd ?? null}
        applStatusLabel={loadedDetail?.appl_status ?? null}
        hasUnsavedChanges={dirty}
        saving={saving}
        onBack={handleRequestBack}
      />

      <LoanApplicationSteps
        steps={steps}
        activeSection={activeSection}
        onSelectSection={setActiveSection}
      />

      {submitError ? <Alert tone="error">{submitError}</Alert> : null}
      {submitNotice ? <Alert tone="success">{submitNotice}</Alert> : null}
      {fieldErrors.guarantor ? (
        <Alert tone="error">{fieldErrors.guarantor}</Alert>
      ) : null}
      {fieldErrors.mortgage ? (
        <Alert tone="error">{fieldErrors.mortgage}</Alert>
      ) : null}
      {fieldErrors.groupMembers ? (
        <Alert tone="error">{fieldErrors.groupMembers}</Alert>
      ) : null}

      {/* Main 8/4 Two-Column Workspace */}
      <div className="grid min-w-0 gap-4 xl:grid-cols-12 xl:items-start">
        {/* LEFT COLUMN (8 Cols) */}
        <div className="min-w-0 space-y-4 xl:col-span-8">
          {activeSection === "basic" ? (
            appMode === "individual" ? (
              <div className="space-y-4">
                <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)] space-y-4">
                  <LoanBorrowerSection
                    mode={mode}
                    branchId={branchId ? Number(branchId) : null}
                    selectedMember={primaryMember}
                    memberDetailLoading={memberDetailLoading}
                    member360={member360}
                    borrowerEligibilityInfo={borrowerLookupInfo}
                    historySummary={historySummary}
                    excludeIds={jointHolders
                      .filter((j): j is Member => Boolean(j))
                      .map((j) => j.memberId)}
                    error={fieldErrors.primaryMember}
                    onSelectMember={(m) => {
                      setPrimaryMember(m);
                      setDirty(true);
                    }}
                    onClearMember={() => {
                      setPrimaryMember(null);
                      lastAutofilledMemberRef.current = null;
                    }}
                  />

                  <LoanJointHolderSection
                    branchId={
                      primaryMember?.branchId ??
                      (branchId ? Number(branchId) : null)
                    }
                    primaryMember={primaryMember}
                    jointHolders={jointHolders}
                    onAddSlot={() => {
                      if (jointHolders.length < 2) {
                        setJointHolders((prev) => [...prev, null]);
                        setDirty(true);
                      }
                    }}
                    onSelectJoint={(slotIdx, m) => {
                      setJointHolders((prev) =>
                        prev.map((curr, i) => (i === slotIdx ? m : curr)),
                      );
                      setDirty(true);
                    }}
                    onRemoveJoint={(slotIdx) => {
                      setJointHolders((prev) =>
                        prev.filter((_, i) => i !== slotIdx),
                      );
                      setDirty(true);
                    }}
                  />
                </div>

                {primaryMember ? (
                  <LoanPreviousHistory
                    summary={historySummary}
                    loading={historyLoading}
                    error={historyError}
                  />
                ) : null}

                <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
                  <LoanRequirementSection
                    mode={mode}
                    appMode="individual"
                    isHead={isHead}
                    branchName={branchName}
                    branchId={branchId}
                    onChangeBranchId={(v) => {
                      setBranchId(v);
                      setFoId("");
                      setDirty(true);
                    }}
                    foId={foId}
                    onChangeFoId={(v) => {
                      setFoId(v);
                      setDirty(true);
                    }}
                    applicationDate={applicationDate}
                    onChangeApplicationDate={(v) => {
                      setApplicationDate(v);
                      setDirty(true);
                    }}
                    schemes={schemes}
                    schemesLoading={schemesLoading}
                    selectedScheme={selectedScheme}
                    schemeId={schemeId}
                    onChangeSchemeId={(v) => {
                      setSchemeId(v);
                      setTenureTouched(false);
                      setTenure("");
                      setDirty(true);
                    }}
                    purposeId={purposeId}
                    purposeDisplayLabel={purposeDisplayLabel}
                    purposes={purposesState.items}
                    purposesLoading={!purposesState.loaded}
                    onChangePurposeId={(v) => {
                      setPurposeId(v);
                      setDirty(true);
                    }}
                    requestedAmount={requestedAmount}
                    onChangeRequestedAmount={(v) => {
                      setRequestedAmount(v);
                      setDirty(true);
                    }}
                    tenure={effectiveTenure}
                    onChangeTenure={(v) => {
                      setTenureTouched(true);
                      setTenure(v);
                      setDirty(true);
                    }}
                    slabResolution={slabResolution}
                    remarks={remarks}
                    onChangeRemarks={(v) => {
                      setRemarks(v);
                      setDirty(true);
                    }}
                    errors={fieldErrors}
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
                  <LoanGroupSetup
                    mode={mode}
                    isHead={isHead}
                    branchName={branchName}
                    branchId={branchId}
                    centerName={centerName}
                    applicationDate={applicationDate}
                    onChangeApplicationDate={(v) => {
                      setApplicationDate(v);
                      setDirty(true);
                    }}
                    onChangeBranchId={(v) => {
                      guardGroupDependencyChange(
                        t("confirmReset.title"),
                        t("confirmReset.branchOrGroup"),
                        () => {
                          setBranchId(v);
                          setSelectedGroup(null);
                          setGroupMembers([]);
                          setFoId("");
                          setDirty(true);
                        },
                      );
                    }}
                    selectedGroup={selectedGroup}
                    onSelectGroup={(grp) => {
                      if (grp.groupId === selectedGroup?.groupId) return;
                      guardGroupDependencyChange(
                        t("confirmReset.title"),
                        t("confirmReset.branchOrGroup"),
                        () => {
                          setSelectedGroup(grp);
                          setGroupMembers([]);
                          if (grp.branchId) {
                            setBranchId(String(grp.branchId));
                            setBranchName(grp.branchName || defaultBranchName);
                          }
                          setCenterName(grp.centerName || "");
                          if (grp.foId && !foId) setFoId(String(grp.foId));
                          setDirty(true);
                        },
                      );
                    }}
                    onClearGroup={() => {
                      guardGroupDependencyChange(
                        t("confirmReset.title"),
                        t("confirmReset.branchOrGroup"),
                        () => {
                          setSelectedGroup(null);
                          setGroupMembers([]);
                          setDirty(true);
                        },
                      );
                    }}
                    schemes={schemes}
                    schemesLoading={schemesLoading}
                    selectedScheme={selectedScheme}
                    schemeId={schemeId}
                    onChangeSchemeId={(v) => {
                      if (v === schemeId) return;
                      guardGroupDependencyChange(
                        t("confirmReset.title"),
                        t("confirmReset.scheme"),
                        () => {
                          setSchemeId(v);
                          setTenureTouched(false);
                          setTenure("");
                          setGroupMembers([]);
                          setDirty(true);
                        },
                      );
                    }}
                    foId={foId}
                    onChangeFoId={(v) => {
                      if (v === foId) return;
                      guardGroupDependencyChange(
                        t("confirmReset.title"),
                        t("confirmReset.fieldOfficer"),
                        () => {
                          setFoId(v);
                          setDirty(true);
                        },
                      );
                    }}
                    tenure={effectiveTenure}
                    onChangeTenure={(v) => {
                      setTenureTouched(true);
                      setTenure(v);
                      setDirty(true);
                    }}
                    defaultSlab={defaultGroupSlab}
                    remarks={remarks}
                    onChangeRemarks={(v) => {
                      setRemarks(v);
                      setDirty(true);
                    }}
                    headerComplete={headerComplete}
                    errors={fieldErrors}
                    formatMoney={money}
                  />
                </div>

                <LoanGroupMembersTable
                  members={groupMembers}
                  headerComplete={headerComplete}
                  applicationDate={applicationDate}
                  scheme={selectedScheme}
                  schemeSlabs={schemeSlabs}
                  groupTenure={numericTenure}
                  disbursement={disbursement}
                  paymentModeLabel={paymentModeLabel}
                  onAddMember={() =>
                    setMemberDrawerState({
                      open: true,
                      mode: "add",
                      targetCustomerId: null,
                    })
                  }
                  onEditMember={(id) =>
                    setMemberDrawerState({
                      open: true,
                      mode: "edit",
                      targetCustomerId: id,
                    })
                  }
                  onViewMember={(id) =>
                    setMemberDrawerState({
                      open: true,
                      mode: "view",
                      targetCustomerId: id,
                    })
                  }
                  onRemoveMember={(id) => {
                    setGroupMembers((prev) =>
                      prev.filter((m) => m.customerId !== id),
                    );
                    setDirty(true);
                  }}
                />
              </div>
            )
          ) : null}

          {activeSection === "charges" ? (
            <LoanChargesSection
              applicationId={persistedAppId}
              schemeCharges={schemeCharges}
              schemeChargesLoading={schemeChargesLoading}
              persistedCharges={persistedCharges}
              pendingCharges={pendingCharges}
              principalAmount={numericRequestedAmount}
              savingChild={savingChild}
              onAddPendingCharge={(d) => {
                setPendingCharges((prev) => [...prev, d]);
                setDirty(true);
              }}
              onRemovePendingCharge={(id) => {
                setPendingCharges((prev) =>
                  prev.filter((p) => p.localId !== id),
                );
              }}
              onAddPersistedCharge={async (input) => {
                setSavingChild(true);
                try {
                  const saved = await saveCharge(
                    { application_id: persistedAppId!, ...input },
                    "add",
                  );
                  setPersistedCharges((prev) => [...prev, saved]);
                } finally {
                  setSavingChild(false);
                }
              }}
              onDeletePersistedCharge={async (loanChargeId) => {
                setSavingChild(true);
                try {
                  await saveCharge(
                    { loan_charge_id: loanChargeId, tr_status_cd: 5 },
                    "status",
                  );
                  setPersistedCharges((prev) =>
                    prev.filter((c) => c.loan_charge_id !== loanChargeId),
                  );
                } finally {
                  setSavingChild(false);
                }
              }}
            />
          ) : null}

          {activeSection === "guarantor" ? (
            <LoanGuarantorSection
              applicationId={persistedAppId}
              branchId={branchId ? Number(branchId) : null}
              isGuarantorRequired={Boolean(selectedScheme?.isGuarantorReqd)}
              primaryMemberId={primaryMember?.memberId ?? null}
              joint1Id={jointHolders[0]?.memberId ?? null}
              joint2Id={jointHolders[1]?.memberId ?? null}
              relationshipOptions={relationshipOptions}
              persistedGuarantors={persistedGuarantors}
              pendingGuarantors={pendingGuarantors}
              savingChild={savingChild}
              onAddPendingGuarantor={(d) => {
                setPendingGuarantors((prev) => [...prev, d]);
                setDirty(true);
              }}
              onRemovePendingGuarantor={(id) => {
                setPendingGuarantors((prev) =>
                  prev.filter((p) => p.localId !== id),
                );
              }}
              onAddPersistedGuarantor={async (input) => {
                setSavingChild(true);
                try {
                  const saved = await saveGuarantor(
                    { application_id: persistedAppId!, ...input },
                    "add",
                  );
                  setPersistedGuarantors((prev) => [...prev, saved]);
                } finally {
                  setSavingChild(false);
                }
              }}
              onReleasePersistedGuarantor={async (guarantorRowId) => {
                setSavingChild(true);
                try {
                  const rel = await saveGuarantor(
                    { loan_guarantor_id: guarantorRowId },
                    "status",
                  );
                  setPersistedGuarantors((prev) =>
                    prev.map((g) =>
                      g.loan_guarantor_id === guarantorRowId ? rel : g,
                    ),
                  );
                } finally {
                  setSavingChild(false);
                }
              }}
            />
          ) : null}

          {activeSection === "mortgage" ? (
            <LoanMortgageSection
              applicationId={persistedAppId}
              isMortgageRequired={Boolean(selectedScheme?.isMortgageReqd)}
              principalAmount={numericRequestedAmount}
              persistedMortgages={persistedMortgages}
              pendingMortgages={pendingMortgages}
              savingChild={savingChild}
              onAddPendingMortgage={(d) => {
                setPendingMortgages((prev) => [...prev, d]);
                setDirty(true);
              }}
              onRemovePendingMortgage={(id) => {
                setPendingMortgages((prev) =>
                  prev.filter((p) => p.localId !== id),
                );
              }}
              onAddPersistedMortgage={async (input) => {
                setSavingChild(true);
                try {
                  const saved = await saveMortgage(
                    { application_id: persistedAppId!, ...input },
                    "add",
                  );
                  setPersistedMortgages((prev) => [...prev, saved]);
                } finally {
                  setSavingChild(false);
                }
              }}
              onReleasePersistedMortgage={async (mortgageId) => {
                setSavingChild(true);
                try {
                  const rel = await saveMortgage(
                    { mortgage_id: mortgageId },
                    "status",
                  );
                  setPersistedMortgages((prev) =>
                    prev.map((m) =>
                      m.mortgage_id === mortgageId ? rel : m,
                    ),
                  );
                } finally {
                  setSavingChild(false);
                }
              }}
            />
          ) : null}

          {activeSection === "projects" ? (
            <LoanProjectsSection
              applicationId={persistedAppId}
              persistedProject={persistedProject}
              draft={projectDraft}
              onChangeDraft={(updater) => {
                setProjectDraft((prev) => updater(prev));
                setDirty(true);
              }}
              savingChild={savingChild}
              onSavePersistedProject={async (d) => {
                setSavingChild(true);
                try {
                  const action = d.projectId ? "edit" : "add";
                  const saved = await saveProject(
                    {
                      ...(d.projectId
                        ? { project_id: d.projectId }
                        : { application_id: persistedAppId! }),
                      project_name: d.projectName.trim(),
                      project_category: d.projectCategory.trim() || undefined,
                      business_activity: d.businessActivity.trim() || undefined,
                      project_address: d.projectAddress.trim() || undefined,
                      total_project_cost: d.totalProjectCost
                        ? Number(d.totalProjectCost)
                        : undefined,
                      applicant_contribution: d.applicantContribution
                        ? Number(d.applicantContribution)
                        : undefined,
                      proposed_loan_amount: d.proposedLoanAmount
                        ? Number(d.proposedLoanAmount)
                        : undefined,
                      expected_monthly_net_income: d.expectedMonthlyNetIncome
                        ? Number(d.expectedMonthlyNetIncome)
                        : undefined,
                      existing_monthly_income: d.existingMonthlyIncome
                        ? Number(d.existingMonthlyIncome)
                        : undefined,
                    },
                    action,
                  );
                  setPersistedProject(saved);
                } finally {
                  setSavingChild(false);
                }
              }}
            />
          ) : null}
        </div>

        {/* RIGHT COLUMN (4 Cols): Quotation, Household Assessment & Disbursement */}
        <aside className="min-w-0 space-y-4 xl:sticky xl:top-4 xl:col-span-4">
          {appMode === "individual" ? (
            <>
              <LoanRepaymentSummary
                quotation={individualQuotation}
                loading={previewLoading}
              />

              <LoanHouseholdAssessment
                draft={household}
                onChange={(updater) => {
                  setHousehold((prev) => updater(prev));
                  setDirty(true);
                }}
                proposedMonthlyInstallment={
                  individualQuotation?.monthlyEquivalentInstallment ?? 0
                }
                internalMonthlyObligation={0}
                persistMode="individual"
              />
            </>
          ) : (
            <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)] space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-foreground">
                  {t("groupSummarySidebar.title")}
                </h3>
                <span className="font-mono font-bold text-teal-700 dark:text-teal-300">
                  {money(groupSummaryTotals?.totalRequestedAmount ?? 0)}
                </span>
              </div>
              <dl className="divide-y divide-border">
                <div className="flex justify-between py-1.5">
                  <dt className="text-muted">{t("groupSummarySidebar.members")}</dt>
                  <dd className="font-semibold tabular-nums">
                    {groupSummaryTotals?.participatingMembers ?? 0}
                  </dd>
                </div>
                <div className="flex justify-between py-1.5">
                  <dt className="text-muted">{t("groupSummarySidebar.interest")}</dt>
                  <dd className="font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                    {money(groupSummaryTotals?.totalEstimatedInterest ?? 0)}
                  </dd>
                </div>
                <div className="flex justify-between py-1.5">
                  <dt className="text-muted">{t("groupSummarySidebar.repayment")}</dt>
                  <dd className="font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                    {money(groupSummaryTotals?.totalRepaymentAmount ?? 0)}
                  </dd>
                </div>
              </dl>
              {groupSummaryTotals?.installmentsByFrequency.length ? (
                <div className="border-t border-border pt-2 space-y-1">
                  <p className="text-[11px] text-muted">
                    {t("groupSummarySidebar.installments")}
                  </p>
                  {groupSummaryTotals.installmentsByFrequency.map((b) => (
                    <div
                      key={b.frequencyKey}
                      className="flex justify-between text-xs font-semibold tabular-nums"
                    >
                      <span>
                        {b.label} ({b.memberCount})
                      </span>
                      <span>{money(b.installmentTotal)}</span>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          )}

          <LoanDisbursementSection
            isGroupMode={appMode === "group"}
            memberId={
              appMode === "individual" ? (primaryMember?.memberId ?? null) : null
            }
            registeredBank={registeredBank}
            draft={disbursement}
            paymentModes={paymentModes}
            sbAccounts={sbAccounts}
            sbLoading={sbLoading}
            sbError={sbError}
            errors={fieldErrors}
            onSelectMode={handleModeChange}
            onChangeDraft={(updater) => {
              setDisbursement((prev) => updater(prev));
              setDirty(true);
            }}
            onResetBankDetails={() => {
              applyRegisteredBankDetails();
              setDirty(true);
            }}
          />
        </aside>
      </div>

      {/* Sticky Bottom Action Bar */}
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-3 text-xs">
          <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">
            {money(numericRequestedAmount)}
          </span>
          <span className="text-muted">
            {persistedAppId
              ? t("footer.savedStatus", { id: persistedAppId })
              : t("footer.localUnsavedStatus")}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={saving}
            onClick={handleRequestBack}
          >
            {t("footer.cancel")}
          </Button>

          {currentStepIdx > 0 ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={ArrowLeft}
              disabled={saving}
              onClick={() =>
                setActiveSection(SECTION_ORDER[currentStepIdx - 1]!)
              }
            >
              {t("footer.previous")}
            </Button>
          ) : null}

          {currentStepIdx < SECTION_ORDER.length - 1 ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={ArrowRight}
              disabled={saving}
              onClick={() =>
                setActiveSection(SECTION_ORDER[currentStepIdx + 1]!)
              }
            >
              {t("footer.next")}
            </Button>
          ) : null}

          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={Eye}
            disabled={saving}
            onClick={() => setReviewOpen(true)}
          >
            {t("footer.review")}
          </Button>

          <Button
            type="button"
            icon={persistedAppId ? Save : CheckCircle2}
            loading={saving}
            disabled={saving}
            onClick={handlePersist}
          >
            {mode === "edit" || persistedAppId
              ? t("footer.saveApplication")
              : t("footer.submitApplication")}
          </Button>
        </div>
      </div>

      {/* Group Member Drawer */}
      <LoanGroupMemberDrawer
        key={`${memberDrawerState.open}-${memberDrawerState.mode}-${memberDrawerState.targetCustomerId ?? "new"}`}
        open={memberDrawerState.open}
        mode={memberDrawerState.mode}
        groupId={selectedGroup?.groupId ?? null}
        applicationDate={applicationDate}
        scheme={selectedScheme}
        schemeSlabs={schemeSlabs}
        groupTenure={numericTenure}
        groupDisbursement={disbursement}
        existingMemberIds={groupMembers.map((m) => m.customerId)}
        initialMember={
          memberDrawerState.targetCustomerId != null
            ? (groupMembers.find(
                (m) => m.customerId === memberDrawerState.targetCustomerId,
              ) ?? null)
            : null
        }
        onClose={() =>
          setMemberDrawerState((prev) => ({ ...prev, open: false }))
        }
        onSaveMember={(savedMember) => {
          setGroupMembers((prev) => {
            const exists = prev.some(
              (m) => m.customerId === savedMember.customerId,
            );
            return exists
              ? prev.map((m) =>
                  m.customerId === savedMember.customerId ? savedMember : m,
                )
              : [...prev, savedMember];
          });
          setDirty(true);
        }}
      />

      {/* Final Review Modal */}
      <LoanApplicationReview
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        mode={mode}
        appMode={appMode}
        applicationDate={applicationDate}
        primaryMember={primaryMember}
        jointHolders={jointHolders}
        selectedGroup={selectedGroup}
        scheme={selectedScheme}
        requestedAmount={numericRequestedAmount}
        tenure={numericTenure}
        quotation={individualQuotation}
        household={household}
        disbursement={disbursement}
        paymentModeLabel={paymentModeLabel}
        groupMembers={groupMembers}
        chargesCount={persistedCharges.length + pendingCharges.length}
        guarantorsCount={
          persistedGuarantors.filter((g) => !g.release_date).length +
          pendingGuarantors.length
        }
        mortgagesCount={
          persistedMortgages.filter((m) => !m.release_date).length +
          pendingMortgages.length
        }
        hasProject={Boolean(
          persistedProject || projectDraft.projectName.trim(),
        )}
        saving={saving}
        onConfirmSubmit={handlePersist}
      />

      {/* Group Header Reset Confirmation */}
      <ConfirmDialog
        open={Boolean(pendingGroupResetAction)}
        variant="warning"
        actionType="custom"
        title={pendingGroupResetAction?.title}
        description={pendingGroupResetAction?.description}
        confirmLabel={t("confirmReset.confirm")}
        onClose={() => setPendingGroupResetAction(null)}
        onConfirm={() => {
          pendingGroupResetAction?.apply();
          setPendingGroupResetAction(null);
        }}
      />

      {/* Leave Unsaved Confirmation */}
      <ConfirmDialog
        open={leaveConfirmOpen}
        variant="warning"
        actionType="custom"
        title={t("confirmLeave.title")}
        description={t("confirmLeave.description")}
        confirmLabel={t("confirmLeave.discard")}
        onClose={() => setLeaveConfirmOpen(false)}
        onConfirm={() => {
          setLeaveConfirmOpen(false);
          router.push("/los/applications");
        }}
      />
    </div>
  );
}
