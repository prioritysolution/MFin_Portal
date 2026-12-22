"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, Save } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { apiDateToIso, isoDateToApi } from "@/lib/date-format";
import { LoanVisitPreferences, visitDateInvalid } from "./LoanVisitPreferences";
import { bffGet, bffMutate, isBffClientError } from "@/lib/client";
import type { GeneralSetting } from "@/features/master/general-settings/types/general-settings.types";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { showToast } from "@/components/ui/toast";
import { SelectField, TextField } from "@/components/ui/Form";
import { LoanApplicationSkeleton } from "./LoanApplicationSkeleton";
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
  fetchDepositFreezes,
  fetchLoanApplicationDetail,
  fetchLoanApplications,
  fetchLoanApplicationBatch,
  fetchLoanApplicationQuote,
  isLosClientError,
  saveCharge,
  saveGuarantor,
  saveMortgage,
  saveProject,
  submitLoanApplication,
  submitLoanMemberBatch,
  updateLoanApplication,
} from "../../services/los-client";
import type {
  LoanApplicationCharge,
  LoanApplicationDetail,
  LoanApplicationRow,
  LoanApplicationQuoteInput,
  LoanMemberBatchInput,
  LoanMemberBatchResult,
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
import { loadPreviousLoanAccounts } from "../hooks/usePreviousLoanAccounts";
import { findBorrowerEligibility } from "../utils/borrower-eligibility";
import { schemeRepaymentDuration } from "../utils/scheme-duration";
import { buildIndividualChildren, atomicChildrenMatch } from "../utils/individual-atomic-children";
import { atomicDepositLiensMatch, isActiveDepositLien } from "../utils/deposit-lien-status";
import { individualChildrenSchema, type IndividualLoanChildren } from "../../schemas/loan-individual-children.schema";
import { loanMemberBatchSchema } from "../../schemas/loan-member-batch.schema";
import { buildMemberBatchInput, freezeMemberBatch, invalidateMemberQuotes, type LoanMemberBatchDraftMember } from "../utils/loan-member-batch";
import { executeMemberBatch, indexedBatchErrors, memberQuoteTerms, reconcileRecoveredBatch, validationErrorSummary, type BatchAttempt, createBatchRequestId } from "../utils/member-batch-workflow";
import { loanBatchLookupSchema, type LoanBatchLookup, type LoanBatchRecovery } from "../../schemas/loan-batch-recovery.schema";
import { verifyQuoteUnchanged } from "../utils/quote-validation";
import { feePaymentInput, quotedFeeKey, type LoanFeeChoice } from "../../utils/loan-fees";
import { LoanFeeReceipt, PendingLoanFeeApproval } from "../../components/LoanFeePayment";
import { emptyHouseholdFields, householdFieldsFromRecord, householdEditChanges, householdReadbackMatches, parseHouseholdFields, type HouseholdFields } from "../utils/loan-household";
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
  buildGroupEditPayload,
  buildIndividualAddPayload,
  buildIndividualEditPayload,
  computeGroupAggregateTotals,
} from "../utils/loan-application-payload";
import {
  computeMemberLoanHistorySummary,
  paiseToRupees,
  parseRupeesToPaise,
} from "../utils/loan-calculations";
import { LoanApplicationHeader } from "./LoanApplicationHeader";
import {
  LoanApplicationSteps,
  type LoanSectionStepItem,
} from "./LoanApplicationSteps";
import { LoanBorrowerSection } from "./LoanBorrowerSection";
import { LoanDisbursementSection } from "./LoanDisbursementSection";
import { LoanGroupMembersTable } from "./LoanGroupMembersTable";
import type { DraftDepositLien } from "./LoanQueuedDepositLiens";
import { LoanGroupSetup } from "./LoanGroupSetup";
import { LoanHouseholdFields } from "./LoanHouseholdFields";
import { LoanJointHolderSection } from "./LoanJointHolderSection";
import { LoanPreviousHistory } from "./LoanPreviousHistory";
import { LoanRepaymentSummary } from "./LoanRepaymentSummary";
import { LoanRequirementSection } from "./LoanRequirementSection";
import type { PendingChargeDraft } from "./LoanChargesSection";
import type { PendingGuarantorDraft } from "./LoanGuarantorSection";
import type { PendingMortgageDraft } from "./LoanMortgageSection";
import {
  emptyProjectDraft,
  projectFundingExceedsCost,
  projectDetailsValid,
  projectExtraFields,
  projectIncomePayload,
  type ProjectFormDraft,
} from "./LoanProjectsSection";

const LoanBatchChildren = dynamic(() => import("./LoanBatchChildren").then((m) => m.LoanBatchChildren), { ssr: false });
const LoanDepositLiens = dynamic(() => import("./LoanDepositLiens").then((m) => m.LoanDepositLiens), { ssr: false });
const LoanQueuedDepositLiens = dynamic(() => import("./LoanQueuedDepositLiens").then((m) => m.LoanQueuedDepositLiens), { ssr: false });
const LoanGroupRoster = dynamic(() => import("./LoanGroupRoster").then((m) => m.LoanGroupRoster), { ssr: false });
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
const SavedLoanDrawer = dynamic(() => import("../../components/LosApplicationDrawer").then((module) => module.LosApplicationDrawer));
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
  "liens",
];

export type WorkspaceBatchOutcome =
  | {
      ok: true;
      attempt: BatchAttempt;
      mapping: Map<number, number>;
    }
  | {
      ok: false;
      clearAttempt: boolean;
      batchErrors: Record<number, string[]>;
      conflict: boolean;
      hasReceipt: boolean;
      apiMessage: string | null;
    };

export function createWorkspaceMemberBatchAttempt(params: {
  groupMembers: GroupMemberDraft[];
  selectedScheme: import("@/features/master/loan-schemes/types/loan-schemes.types").LoanSchemeSetup | null;
  schemeSlabs: import("@/features/master/loan-roi-slabs/types/loan-roi-slabs.types").LoanSchemeSlab[];
  applicationDate: string;
  branchId: string;
  selectedGroup: Group;
  foId: string;
  purposeId?: number;
  defaultTenure?: number;
  remarks: string;
  invalidTermsMessage: string;
  missingPaymentMessage?: string;
}): BatchAttempt {
  const scope = `${params.branchId}:${params.selectedGroup.groupId}`;
  const members: LoanMemberBatchDraftMember[] = params.groupMembers.map((member) => {
    const terms = memberQuoteTerms(
      member,
      params.selectedScheme,
      params.schemeSlabs,
      params.applicationDate,
      scope,
      params.defaultTenure ?? 0,
      params.purposeId ?? null,
      true,
    );
    const destination = member.disbursement;
    if (!terms.quotation || !terms.duration) {
      throw new Error(params.invalidTermsMessage);
    }
    const fee = terms.quotation.serverDetails?.application_charges_total;
    const payment = feePaymentInput(fee, quotedFeeKey(member.quoteKey ?? "", fee ?? 0), member.applicationFeeChoice);
    if ((fee ?? 0) > 0 && !payment) throw new Error(params.missingPaymentMessage ?? params.invalidTermsMessage);
    return {
      customer_id: member.customerId,
      ecs_mode: member.ecsMode === true,
      tentative_visit_date: member.tentativeVisitDate || undefined,
      requested_amount: terms.amount,
      scheme_id: member.inheritScheme ? undefined : terms.scheme?.id,
      purpose_id: member.purposeId,
      appl_tenure: member.inheritTenure ? undefined : terms.tenure,
      repay_duration_cd: terms.duration,
      ...(member.householdEnabled && Object.values(member.householdFields ?? {}).some((value) => value.trim())
        ? { household: parseHouseholdFields(member.householdFields ?? emptyHouseholdFields()) } : {}),
      beneficiary_name: destination?.beneficiaryName || destination?.receiverName,
      bank_account_no: destination?.bankAccountNo,
      ifsc_code: destination?.ifscCode,
      sb_account_id: Number(destination?.sbAccountId) || undefined,
      application_charge_payment: payment,
      ...(member.previousOutstanding != null ? { prev_outs_amt: member.previousOutstanding } : {}),
      remarks: member.remarks?.trim() || undefined,
      cust_id_joint1: member.jointHolders?.[0]?.memberId,
      cust_id_joint2: member.jointHolders?.[1]?.memberId,
      ...buildIndividualChildren(member.guarantors ?? [], member.mortgages ?? [], member.project ?? emptyProjectDraft(), true),
      ...(member.depositLiens?.length ? { deposit_freezes: member.depositLiens.map((row) => row.freeze) } : {}),
    };
  });
  const payload = buildMemberBatchInput(
    {
      request_id: createBatchRequestId(),
      group_id: params.selectedGroup.groupId,
      application_date: params.applicationDate,
      scheme_id: params.selectedScheme?.id,
      branch_id: params.selectedGroup.branchId || Number(params.branchId),
      fo_id: params.foId ? Number(params.foId) : undefined,
      purpose_id: params.purposeId,
      appl_tenure: params.defaultTenure || undefined,
      repay_duration_cd: schemeRepaymentDuration(params.selectedScheme) ?? undefined,
      remarks: params.remarks.trim() || undefined,
    },
    members,
  );
  return { frozen: freezeMemberBatch(payload), result: null };
}

export async function runWorkspaceMemberBatchPersist(
  attempt: BatchAttempt,
  onReceipt: (result: LoanMemberBatchResult) => void,
): Promise<WorkspaceBatchOutcome> {
  let latestResult = attempt.result;
  try {
    const submitted = JSON.parse(attempt.frozen) as LoanMemberBatchInput;
    const confirmedDetails = new Map<number, { application_no: string | null; appl_status_cd: number | null; appl_status: string | null }>();
    const { result, mapping } = await executeMemberBatch(attempt, submitLoanMemberBatch, async (id) => {
      let detail = await fetchLoanApplicationDetail(id);
      const member = submitted.members.find((item) => item.customer_id === detail.cust_id_primary);
      if (!member) throw new Error("Member read-back mismatch");
      if ((detail.ecs_mode === undefined && member.ecs_mode === true) || (detail.ecs_mode !== undefined && (detail.ecs_mode === true || detail.ecs_mode === 1 || detail.ecs_mode === "1") !== (member.ecs_mode === true))) throw new Error("Member ECS preference read-back mismatch");
      if ((detail.tentative_visit_date === undefined && member.tentative_visit_date) || (detail.tentative_visit_date !== undefined && (apiDateToIso(detail.tentative_visit_date)?.slice(0, 10) ?? "") !== (apiDateToIso(member.tentative_visit_date)?.slice(0, 10) ?? ""))) throw new Error("Member visit date read-back mismatch");
      if (member?.household && !householdReadbackMatches(id, member.household, detail.household)) throw new Error("Household read-back mismatch");
      if (detail.scheme_id !== (member.scheme_id ?? submitted.scheme_id) || (member.cust_id_joint1 ?? null) !== (detail.cust_id_joint1 ?? null) || (member.cust_id_joint2 ?? null) !== (detail.cust_id_joint2 ?? null)) throw new Error("Member terms read-back mismatch");
      const children = { guarantors: member.guarantors, mortgages: member.mortgages, project: member.project, deposit_freezes: member.deposit_freezes };
      if (member.deposit_freezes?.length && !atomicDepositLiensMatch(detail, member.deposit_freezes)) detail = { ...detail, deposit_freezes: await fetchDepositFreezes(id) };
      if (!atomicChildrenMatch(detail, children)) throw new Error("Member children read-back mismatch");
      confirmedDetails.set(id, { application_no: detail.application_no ?? null, appl_status_cd: detail.appl_status_cd ?? null, appl_status: detail.appl_status ?? null });
      return {
        application_id: detail.application_id,
        cust_id_primary: detail.cust_id_primary,
        batch_id: detail.batch_id ?? null,
      };
    }, (result: LoanMemberBatchResult) => {
      latestResult = result;
      onReceipt(result);
    });
    return {
      ok: true,
      attempt: { ...attempt, result: { ...result, applications: result.applications.map((item) => ({ ...item, ...confirmedDetails.get(item.application_id) })) } },
      mapping,
    };
  } catch (error) {
    // Validation and branch-scope errors reject the entire request.
    if (!latestResult && isLosClientError(error) && (error.status === 422 || error.status === 403)) {
      const input = JSON.parse(attempt.frozen) as LoanMemberBatchInput;
      return {
        ok: false,
        clearAttempt: true,
        batchErrors: indexedBatchErrors(error.details, input.members),
        conflict: false,
        hasReceipt: false,
        apiMessage: validationErrorSummary(error.message, error.details),
      };
    }
    return {
      ok: false,
      clearAttempt: false,
      batchErrors: {},
      conflict: !latestResult && isLosClientError(error) && error.status === 409,
      hasReceipt: Boolean(latestResult),
      apiMessage: null,
    };
  }
}

function todayIsoDate(): string {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  return ["year", "month", "day"].map((part) => parts.find((item) => item.type === part)?.value).join("-");
}

export type LoanApplicationWorkspaceProps = {
  mode: "create" | "edit";
  applicationId?: number | null;
  isHead: boolean;
  defaultBranchId: number | null;
  defaultBranchName: string;
  recoveryScope?: string | null;
  canApproveProject?: boolean;
  initialSection?: LoanApplicationSectionKey;
};

export function LoanApplicationWorkspace({
  mode,
  applicationId = null,
  isHead,
  defaultBranchId,
  defaultBranchName,
  recoveryScope = null,
  canApproveProject = false,
  initialSection = "basic",
}: LoanApplicationWorkspaceProps) {
  const t = useTranslations("los.applications.workspace");
  const tFees = useTranslations("loanFees");
  const tRedesign = useTranslations("loanWorkspaceRedesign");
  const tVisitPrefs = useTranslations("loanVisitPreferences");
  const [applicationFeeChoice, setApplicationFeeChoice] = useState<LoanFeeChoice | null>(null);
  const [createdFeeReceipt, setCreatedFeeReceipt] = useState<import("../../schemas/loan-fee-payment.schema").LoanFeePaymentResult | null>(null);
  const [createdWithFee, setCreatedWithFee] = useState(false);
  const tDrawer = useTranslations("los.applications.drawer");
  const tUi = useTranslations("ui");
  const tQuote = useTranslations("los.applications.workspace.quotation");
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
  const [editBatch, setEditBatch] = useState<LoanBatchRecovery | null>(null);
  const [readBackRequired, setReadBackRequired] = useState(false);
  const atomicReadBack = useRef<{ borrowerId: number; children: IndividualLoanChildren; ecsMode: boolean; tentativeVisitDate: string; household?: import("../../schemas/loan-household.schema").LoanHouseholdInput } | null>(null);

  // Core navigation & mode
  const [appMode, setAppMode] = useState<LoanApplicationMode>("individual");
  const [activeSection, setActiveSection] =
    useState<LoanApplicationSectionKey>(initialSection);
  const [ecsMode, setEcsMode] = useState(false);
  const [tentativeVisitDate, setTentativeVisitDate] = useState("");
  const [sidePanel, setSidePanel] = useState<"quotation" | "household" | "disbursement">("quotation");
  const [dirty, setDirty] = useState(false);
  const tEntry = useTranslations("loanEntryMode");
  const [entryOptions, setEntryOptions] = useState<{ allowed_entry_tabs: number[]; default_entry_tab: number; show_entry_tabs: boolean } | null>(null);
  const [entryError, setEntryError] = useState<string | null>(null);
  const [entryRefresh, setEntryRefresh] = useState(0);
  useEffect(() => {
    if (mode !== "create") return;
    const refresh = () => setEntryRefresh((value) => value + 1);
    window.addEventListener("mfin:savings-entry-settings-changed", refresh);
    return () => window.removeEventListener("mfin:savings-entry-settings-changed", refresh);
  }, [mode]);
  useEffect(() => {
    if (mode !== "create") return;
    const controller = new AbortController();
    void bffGet<{ allowed_entry_tabs: number[]; default_entry_tab: number; show_entry_tabs: boolean }>("/api/deposits/savings-transactions/entry-options", { signal: controller.signal, dedupeKey: "savings:entry-options", ttlMs: 0, scope: "auth", timeoutMs: 12_000 }).then((options) => {
      if (!controller.signal.aborted) { setEntryOptions(options); setEntryError(null); }
    }).catch((error: unknown) => { if (!controller.signal.aborted) { setEntryOptions(null); setEntryError(isBffClientError(error) ? error.message : tEntry("loadError")); } });
    return () => controller.abort();
  }, [mode, entryRefresh, tEntry]);
  useEffect(() => {
    if (mode !== "create" || !entryOptions || dirty || persistedAppId) return;
    setAppMode(entryOptions.default_entry_tab === 2 ? "group" : "individual");
  }, [mode, entryOptions, dirty, persistedAppId]);
  const entryModeBlocked = mode === "create" && !persistedAppId && Boolean(entryOptions && !entryOptions.allowed_entry_tabs.includes(appMode === "individual" ? 1 : 2));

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
  const [previousAccountId, setPreviousAccountId] = useState("");
  const [previousOutstanding, setPreviousOutstanding] = useState("");

  // Individual borrower + joint holders + history
  const [primaryMember, setPrimaryMember] = useState<Member | null>(null);
  const [jointHolders, setJointHolders] = useState<(Member | null)[]>([]);
  const [memberFetchState, setMemberFetchState] = useState<{
    memberId: number;
    m360: Member360 | null;
    lookupInfo: LoanBorrowerLookupItem | null;
    lookupUnavailable: boolean;
    error: string | null;
  } | null>(null);
  const [eligibilityAttempt, setEligibilityAttempt] = useState(0);

  // Group setup + roster members
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);
  const [groupMembers, setGroupMembers] = useState<GroupMemberDraft[]>([]);
  const [memberBatchCapability, setMemberBatchCapability] = useState<"unknown" | "enabled" | "disabled">("unknown");
  const [groupTermsMode, setGroupTermsMode] = useState<"member" | "legacy">("member");
  const [memberDrawerState, setMemberDrawerState] = useState<{
    open: boolean;
    mode: "add" | "edit" | "view";
    targetCustomerId: number | null;
  }>({ open: false, mode: "add", targetCustomerId: null });

  useEffect(() => {
    if (appMode !== "group") return;
    const controller = new AbortController();
    bffGet<GeneralSetting[]>("/api/master/general-settings", { signal: controller.signal, dedupeKey: "los:general-settings", scope: "auth", ttlMs: 0 })
      .then((settings) => {
        if (controller.signal.aborted) return;
        const matches = settings.filter((setting) => setting.code.toLowerCase() === "grpindvln");
        setMemberBatchCapability(matches.length === 1 ? (matches[0].isActive ? "enabled" : "disabled") : "unknown");
      })
      .catch(() => { if (!controller.signal.aborted) setMemberBatchCapability("unknown"); });
    return () => controller.abort();
  }, [appMode]);
  const [memberDrawerGeneration, setMemberDrawerGeneration] = useState(0);
  const independent = appMode === "group" && mode === "create";
  const displayedSidePanel = (sidePanel === "household" && appMode !== "individual") || (sidePanel === "disbursement" && independent) ? "quotation" : sidePanel;
  const [batchAttempt, setBatchAttempt] = useState<BatchAttempt | null>(null);
  const batchAttemptRef = useRef<BatchAttempt | null>(null);
  const [batchMapping, setBatchMapping] = useState<Map<number, number> | null>(null);
  const [batchConflict, setBatchConflict] = useState(false);
  const [batchErrors, setBatchErrors] = useState<Record<number, string[]>>({});
  const [selectedBatchMember, setSelectedBatchMember] = useState<number | null>(null);
  const [batchChildBusy, setBatchChildBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [uncertainCreate, setUncertainCreate] = useState(false);
  const [individualRecoveryPending, setIndividualRecoveryPending] = useState(false);
  const [individualMatches, setIndividualMatches] = useState<{ scope: string; rows: LoanApplicationRow[] } | null>(null);
  const [checkingIndividual, setCheckingIndividual] = useState(false);
  const [recoveryApplicationId, setRecoveryApplicationId] = useState<number | null>(null);
  const submissionUncertain = uncertainCreate || (appMode === "individual" && individualRecoveryPending);
  const individualRecoveryKey = mode === "create" && recoveryScope ? `mfin.loan.individual-recovery.v1:${recoveryScope}` : null;
  useEffect(() => {
    if (!individualRecoveryKey) return;
    const check = () => {
      try {
        setIndividualRecoveryPending(Boolean(localStorage.getItem(individualRecoveryKey)));
      } catch { /* The current workspace still tracks uncertain submissions. */ }
    };
    const timer = setTimeout(check, 0);
    const onStorage = (event: StorageEvent) => { if (event.key === individualRecoveryKey) check(); };
    window.addEventListener("storage", onStorage);
    return () => { clearTimeout(timer); window.removeEventListener("storage", onStorage); };
  }, [individualRecoveryKey]);
  const [recoveryRef, setRecoveryRef] = useState<LoanBatchLookup | null>(null);
  const [recoveredBatch, setRecoveredBatch] = useState<LoanBatchRecovery | null>(null);
  const [receiptViewId, setReceiptViewId] = useState<number | null>(null);
  const [recoveryChecking, setRecoveryChecking] = useState(mode === "create" && Boolean(recoveryScope));
  const [recoveryStorageError, setRecoveryStorageError] = useState(false);
  const [canRetryOriginalBatch, setCanRetryOriginalBatch] = useState(false);
  const [lookupRequestId, setLookupRequestId] = useState("");
  const [lookupBatchId, setLookupBatchId] = useState("");
  const recoveryKey = recoveryScope ? `mfin.loan.batch-recovery.v1:${recoveryScope}` : null;
  const recoveryPayloadKey = recoveryScope ? `mfin.loan.batch-payload.v1:${recoveryScope}` : null;
  const clearRecoveryPayload = () => { if (recoveryPayloadKey) { try { sessionStorage.removeItem(recoveryPayloadKey); } catch { /* Storage may be unavailable. */ } } };
  const persistRecoveryRef = (reference: LoanBatchLookup | null) => {
    if (!recoveryKey) throw new Error("Recovery scope unavailable");
    if (reference) window.localStorage.setItem(recoveryKey, JSON.stringify(reference));
    else window.localStorage.removeItem(recoveryKey);
    setRecoveryRef(reference);
  };
  const setAttempt = (next: BatchAttempt | null) => { batchAttemptRef.current = next; setBatchAttempt(next); };

  const recoverBatch = useCallback(async (reference: LoanBatchLookup, expectedMemberIds?: number[]) => {
    setRecoveryChecking(true); setSubmitError(null); setRecoveredBatch(null); setBatchMapping(null);
    try {
      const batch = await fetchLoanApplicationBatch(reference);
      const mapping = await reconcileRecoveredBatch(batch, reference, async (id) => {
        const detail = await fetchLoanApplicationDetail(id);
        return { application_id: detail.application_id, cust_id_primary: detail.cust_id_primary, batch_id: detail.batch_id ?? null };
      });
      if (expectedMemberIds && (mapping.size !== expectedMemberIds.length || expectedMemberIds.some((id) => !mapping.has(id)))) {
        throw new Error(t("memberBatch.reconcile"));
      }
      setRecoveredBatch(batch); setBatchMapping(mapping); setSelectedBatchMember(null);
      return "found" as const;
    } catch (error) {
      setSubmitError(isLosClientError(error) && error.status === 403 ? t("memberBatch.recoveryForbidden") : isLosClientError(error) && error.status === 404 ? t("memberBatch.recoveryNotFound") : t("memberBatch.recoveryFailed"));
      return isLosClientError(error) && error.status === 404 ? "notFound" as const : "error" as const;
    } finally { setRecoveryChecking(false); }
  }, [t]);

  useEffect(() => {
    if (mode !== "create" || !recoveryKey) return;
    const timer = setTimeout(() => { void (async () => { try {
      const raw = window.localStorage.getItem(recoveryKey);
      if (!raw) { setRecoveryChecking(false); return; }
      const parsed = loanBatchLookupSchema.safeParse(JSON.parse(raw));
      if (!parsed.success) { setRecoveryStorageError(true); setSubmitError(t("memberBatch.recoveryFailed")); setRecoveryChecking(false); return; }
      setRecoveryRef(parsed.data);
      let restored: BatchAttempt | null = null;
      try {
        const sealed = recoveryPayloadKey ? sessionStorage.getItem(recoveryPayloadKey) : null;
        if (sealed) {
          const payload = await bffMutate<{ frozen: string; members: GroupMemberDraft[] }>("/api/los/application-draft", { action: "open", sealed });
          const request = loanMemberBatchSchema.safeParse(JSON.parse(payload.frozen));
          if (request.success && parsed.data.request_id === request.data.request_id && Array.isArray(payload.members)) {
            restored = { frozen: payload.frozen, result: null };
            setAttempt(restored); setGroupMembers(payload.members);
          }
        }
      } catch { /* Recovery by request ID remains available if the payload cannot be restored. */ }
      const submitted = restored ? JSON.parse(restored.frozen) as LoanMemberBatchInput : null;
      const status = await recoverBatch(parsed.data, submitted?.members.map((member) => member.customer_id));
      if (restored && status === "found") setAttempt(null);
      if (restored && status === "notFound") setCanRetryOriginalBatch(true);
    } catch { setRecoveryStorageError(true); setSubmitError(t("memberBatch.recoveryFailed")); setRecoveryChecking(false); } })(); }, 0);
    return () => clearTimeout(timer);
  }, [mode, recoveryKey, recoveryPayloadKey, recoverBatch, t]);


  // Confirmation dialogs
  const [pendingGroupResetAction, setPendingGroupResetAction] = useState<{
    title: string;
    description: string;
    apply: () => void;
  } | null>(null);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [recoveryDialogOpen, setRecoveryDialogOpen] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);

  // Household & Disbursement
  const [household, setHousehold] =
    useState<HouseholdDraft>(emptyHouseholdDraft);
  const [householdFields, setHouseholdFields] = useState<HouseholdFields>(emptyHouseholdFields);
  const [householdEnabled, setHouseholdEnabled] = useState(false);
  const [householdError, setHouseholdError] = useState<string | null>(null);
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
  const [pendingDepositLiens, setPendingDepositLiens] = useState<DraftDepositLien[]>([]);
  const [persistedProject, setPersistedProject] =
    useState<LoanApplicationProject | null>(null);
  const [projectDraft, setProjectDraft] = useState<ProjectFormDraft>(() =>
    emptyProjectDraft(""),
  );
  useEffect(() => {
    if (!primaryMember?.memberId) return;
    const timer = setTimeout(() => setProjectDraft((draft) => draft.memberLocId && draft.locationMemberId !== primaryMember.memberId
      ? { ...draft, memberLocId: undefined, locationMemberId: undefined, addressTypeCd: null, projectAddress: "" }
      : draft), 0);
    return () => clearTimeout(timer);
  }, [primaryMember?.memberId]);

  // Submission & validation feedback
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingChild, setSavingChild] = useState(false);
  const savingLockRef = useRef(false);
  const draftKey = recoveryScope ? `mfin.loan.draft.v1:${recoveryScope}` : null;
  const [draftAvailable, setDraftAvailable] = useState({ legacy: false, individual: false, group: false });
  const [draftSource, setDraftSource] = useState<string | null>(null);
  const [draftBusy, setDraftBusy] = useState(false);
  const draftGeneration = useRef(0);
  useEffect(() => {
    if (mode !== "create" || !draftKey) return;
    const timer = setTimeout(() => { try { setDraftAvailable({ legacy: Boolean(sessionStorage.getItem(draftKey)), individual: Boolean(sessionStorage.getItem(`${draftKey}:individual`)), group: Boolean(sessionStorage.getItem(`${draftKey}:group`)) }); } catch { /* storage can be disabled */ } }, 0);
    const clearOnLogout = () => {
      draftGeneration.current += 1;
      try { sessionStorage.removeItem(draftKey); sessionStorage.removeItem(`${draftKey}:individual`); sessionStorage.removeItem(`${draftKey}:group`); if (recoveryPayloadKey) sessionStorage.removeItem(recoveryPayloadKey); } catch { /* storage can be disabled */ }
      setDraftAvailable({ legacy: false, individual: false, group: false });
    };
    const onLogout = (event: StorageEvent) => { if (event.key === "mfin.auth.user.v1" && event.newValue === null) clearOnLogout(); };
    window.addEventListener("storage", onLogout);
    window.addEventListener("mfin:logout", clearOnLogout);
    return () => { clearTimeout(timer); window.removeEventListener("storage", onLogout); window.removeEventListener("mfin:logout", clearOnLogout); };
  }, [draftKey, mode, recoveryPayloadKey]);
  const clearDraft = () => {
    draftGeneration.current += 1;
    if (!draftKey || !draftSource) return;
    try { sessionStorage.removeItem(draftSource); setDraftAvailable({ legacy: Boolean(sessionStorage.getItem(draftKey)), individual: Boolean(sessionStorage.getItem(`${draftKey}:individual`)), group: Boolean(sessionStorage.getItem(`${draftKey}:group`)) }); setDraftSource(null); } catch { /* session may be unavailable */ }
  };
  const draftSnapshot = () => ({
    version: 1, appMode, groupTermsMode, applicationDate, ecsMode, tentativeVisitDate, branchId, branchName, centerName, foId, schemeId, purposeId, purposeDisplayLabel,
    requestedAmount, tenure, tenureTouched, remarks, previousAccountId, previousOutstanding, primaryMember, jointHolders,
    selectedGroup, groupMembers: invalidateMemberQuotes(groupMembers),
    household, householdFields, householdEnabled, disbursement, pendingCharges, pendingGuarantors, pendingMortgages, projectDraft, pendingDepositLiens, applicationFeeChoice,
  });
  const saveDraft = async () => {
    if (!draftKey || mode !== "create" || persistedAppId || recoveryChecking || recoveryRef || batchAttempt || draftBusy) return;
    setDraftBusy(true); setSubmitError(null);
    const generation = draftGeneration.current;
    try {
      const sealed = await bffMutate<string>("/api/los/application-draft", { action: "seal", draft: draftSnapshot() });
      if (generation !== draftGeneration.current) return;
      const target = `${draftKey}:${appMode}`;
      sessionStorage.setItem(target, sealed); setDraftSource(target); setDraftAvailable((current) => ({ ...current, [appMode]: true })); setSubmitNotice(t("draft.saved"));
    } catch { showToast(t("draft.saveError"), "error"); }
    finally { setDraftBusy(false); }
  };
  const restoreDraft = async (source: string) => {
    if (!draftKey || mode !== "create" || persistedAppId || recoveryChecking || recoveryRef || batchAttempt || draftBusy) return;
    if (dirty && !window.confirm(t("draft.replaceConfirm"))) return;
    setDraftBusy(true); setSubmitError(null);
    const generation = draftGeneration.current;
    try {
      const sealed = sessionStorage.getItem(source);
      if (!sealed) throw new Error("Draft unavailable");
      const draft = await bffMutate<ReturnType<typeof draftSnapshot>>("/api/los/application-draft", { action: "open", sealed });
      if (generation !== draftGeneration.current) return;
      if (draft.version !== 1 || !["individual", "group"].includes(draft.appMode) || !Array.isArray(draft.groupMembers) || !Array.isArray(draft.jointHolders)) throw new Error("Invalid draft");
      setDraftSource(source);
      setGroupTermsMode(draft.groupTermsMode === "legacy" && draft.groupMembers.length > 0 ? "legacy" : "member");
      setPendingDepositLiens(draft.pendingDepositLiens ?? []);
      setApplicationFeeChoice(draft.applicationFeeChoice ?? null);
      setEcsMode(draft.ecsMode === true); setTentativeVisitDate(draft.tentativeVisitDate ?? "");
      setAppMode(draft.appMode); setApplicationDate(draft.applicationDate); setBranchId(draft.branchId); setBranchName(draft.branchName); setCenterName(draft.centerName); setFoId(draft.foId); setSchemeId(draft.schemeId); setPurposeId(draft.purposeId); setPurposeDisplayLabel(draft.purposeDisplayLabel); setRequestedAmount(draft.requestedAmount); setTenure(draft.tenure); setTenureTouched(draft.tenureTouched); setRemarks(draft.remarks); setPreviousAccountId(draft.previousAccountId); setPreviousOutstanding(draft.previousOutstanding); setPrimaryMember(draft.primaryMember); setJointHolders(draft.jointHolders); setSelectedGroup(draft.selectedGroup); setGroupMembers(draft.groupMembers); setHousehold(draft.household); setHouseholdFields(draft.householdFields ?? emptyHouseholdFields()); setHouseholdEnabled(draft.householdEnabled === true); setDisbursement(draft.disbursement); setPendingCharges(draft.pendingCharges); setPendingGuarantors(draft.pendingGuarantors); setPendingMortgages(draft.pendingMortgages); setProjectDraft(draft.projectDraft); setActiveSection("basic"); setDirty(true); setSubmitNotice(t("draft.restored"));
    } catch { showToast(t("draft.restoreError"), "error"); }
    finally { setDraftBusy(false); }
  };

  const selectedScheme = useMemo(
    () => schemes.find((s) => String(s.id) === schemeId) ?? null,
    [schemes, schemeId],
  );
  const lienBorrowers = [...new Map([primaryMember, ...jointHolders]
    .filter((member): member is Member => member != null && (!branchId || String(member.branchId) === branchId))
    .map((member) => [member.memberId, member])).values()];

  // Load Edit Application Record when editing
  useEffect(() => {
    if (mode !== "edit" || !applicationId) return;

    const controller = new AbortController();

    fetchLoanApplicationDetail(applicationId, controller.signal)
      .then(async (detail) => {
        if (controller.signal.aborted) return;
        if (detail.application_id !== applicationId || ![1, 4].includes(detail.appl_status_cd) || detail.loan_account_id != null) throw new Error(t("errors.editNotAllowed"));
        if (detail.batch_id && detail.cust_type_cd === 2) {
          const batch = await fetchLoanApplicationBatch({ batch_id: detail.batch_id }, controller.signal);
          await reconcileRecoveredBatch(batch, { batch_id: detail.batch_id }, async (id) => {
            const item = id === applicationId ? detail : await fetchLoanApplicationDetail(id, controller.signal);
            return { application_id: item.application_id, cust_id_primary: item.cust_id_primary, batch_id: item.batch_id ?? null };
          });
          if (!batch.applications.some((item) => item.application_id === applicationId && item.member_id === detail.cust_id_primary)) throw new Error(t("memberBatch.recoveryFailed"));
          if (controller.signal.aborted) return;
          setEditBatch(batch);
        }
        setLoadedDetail(detail);
        setEcsMode(detail.ecs_mode === true || detail.ecs_mode === 1 || detail.ecs_mode === "1");
        setTentativeVisitDate(apiDateToIso(detail.tentative_visit_date)?.slice(0, 10) ?? "");
        setHouseholdFields(householdFieldsFromRecord(detail.household));
        setHouseholdEnabled(detail.household != null);
        setPersistedAppId(detail.application_id);
        setAppMode(detail.cust_type_cd === 1 ? "group" : "individual");
        setApplicationDate(
          apiDateToIso(detail.application_date)?.slice(0, 10) || todayIsoDate(),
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
        setPreviousAccountId(detail.prev_account_id ? String(detail.prev_account_id) : "");
        setPreviousOutstanding(detail.prev_outs_amt == null ? "" : String(detail.prev_outs_amt));

        setDisbursement({
          paymentModeCd: detail.cust_type_cd === 2
            ? detail.sb_account_id ? "4" : detail.bank_account_no || detail.beneficiary_name ? "3" : ""
            : detail.payment_mode_cd == null ? "" : String(detail.payment_mode_cd),
          receiverName:
            detail.payment_mode_cd === 1 ? detail.beneficiary_name || "" : "",
          payeeName:
            detail.payment_mode_cd === 2 ? detail.beneficiary_name || "" : "",
          beneficiaryName: detail.cust_type_cd === 2 || detail.payment_mode_cd === 3 ? detail.beneficiary_name || "" : "",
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
          if (!primaryRes || (detail.cust_id_joint1 && !j1Res) || (detail.cust_id_joint2 && !j2Res)) throw new Error(t("errors.loadEditFailed"));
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
    if (!dirty && !(batchAttempt && !batchMapping)) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty, batchAttempt, batchMapping]);

  // Load relationship options & active Loan Purposes master once
  useEffect(() => {
    const controller = new AbortController();
    fetchApplOptions(OPT_RELATION)
      .then((opts) => {
        if (!controller.signal.aborted) setRelationshipOptions(opts);
      })
      .catch(() => undefined);
    const loadPurposes = async () => {
      const items: LoanPurpose[] = [];
      let page = 1;
      while (true) {
        const res = await fetchLoanPurposes({ isActive: 1, perPage: 200, page }, controller.signal);
        items.push(...res.items);
        if (!res.meta.hasMore) return items;
        if (res.meta.page !== page || res.items.length === 0) throw new Error("Invalid loan purpose pagination");
        page += 1;
      }
    };
    loadPurposes()
      .then((items) => {
        if (!controller.signal.aborted) {
          setPurposesState({ loaded: true, items });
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
  const eligibilityRefCode = appMode === "individual" ? primaryMember?.refCode ?? "" : "";
  const eligibilityMobile = appMode === "individual" ? primaryMember?.mobileNo ?? "" : "";
  const eligibilityName = appMode === "individual" ? primaryMember?.memberName ?? "" : "";
  const eligibilityBranch = appMode === "individual" ? primaryMember?.branchId ?? null : null;

  useEffect(() => {
    if (!activePrimaryMemberId) return;

    const controller = new AbortController();

    Promise.all([
      fetchMemberById(activePrimaryMemberId, controller.signal).catch(
        () => null,
      ),
      activePrimaryMemberCode ? fetchMember360(activePrimaryMemberCode, 0, controller.signal).catch(() => null) : Promise.resolve(null),
      findBorrowerEligibility({ memberId: activePrimaryMemberId, refCode: eligibilityRefCode, mobileNo: eligibilityMobile, memberName: eligibilityName, branchId: eligibilityBranch }, fetchBorrowerLookup, controller.signal).catch(() => null),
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
      const match = lookup?.item ?? null;
      if (match && match.kyc_verified === true && !(match.overdue_amount > 0) && !match.pending_application_no) {
        setFieldErrors((current) => {
          if (current.primaryMember !== t("errors.borrowerLookupUnavailable") && current.primaryMember !== t("errors.borrowerNotVerified")) return current;
          const next = { ...current };
          delete next.primaryMember;
          return next;
        });
      }
      setMemberFetchState({
        memberId: activePrimaryMemberId,
        m360,
        lookupInfo: match,
        lookupUnavailable: !lookup || lookup.incomplete || !match,
        error: m360 ? null : t("history.loadUnavailable"),
      });
    });

    return () => controller.abort();
  }, [
    activePrimaryMemberId,
    activePrimaryMemberCode,
    eligibilityRefCode,
    eligibilityMobile,
    eligibilityName,
    eligibilityBranch,
    eligibilityAttempt,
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
    sbUnverified,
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
  const groupDefaultTenure = independent ? Number(tenure) || 0 : Number(effectiveTenure) || 0;

  // Group quotation aggregation with full resolved slabs
  const groupSummaryTotals = useMemo(() => {
    if (appMode !== "group") return null;
    return computeGroupAggregateTotals(groupMembers.map((gm) => {
      const terms = memberQuoteTerms(gm, selectedScheme, schemeSlabs, applicationDate, `${branchId}:${selectedGroup?.groupId ?? ""}`, groupDefaultTenure, Number(purposeId) || null, independent);
      return { requestedAmount: terms.amount, quotation: terms.quotation };
    }));
  }, [appMode, selectedScheme, schemeSlabs, groupMembers, groupDefaultTenure, applicationDate, purposeId, branchId, selectedGroup, independent]);

  const groupVisitDate = useMemo(() => {
    if (mode === "edit" && loadedDetail) {
      return { dates: loadedDetail.default_schedule_visit_date ? [loadedDetail.default_schedule_visit_date] : [], hasQuote: true };
    }
    const quotes = groupMembers.flatMap((member) => {
      const quote = memberQuoteTerms(member, selectedScheme, schemeSlabs, applicationDate, `${branchId}:${selectedGroup?.groupId ?? ""}`, groupDefaultTenure, Number(purposeId) || null, independent).quotation?.serverDetails;
      return quote ? [quote] : [];
    });
    return { dates: [...new Set(quotes.flatMap((quote) => quote.default_schedule_visit_date ? [apiDateToIso(quote.default_schedule_visit_date)?.slice(0, 10) ?? quote.default_schedule_visit_date] : []))], hasQuote: quotes.length > 0 };
  }, [mode, loadedDetail, groupMembers, selectedScheme, schemeSlabs, applicationDate, branchId, selectedGroup, groupDefaultTenure, purposeId, independent]);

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
  const validIndividualAmount = /^\d+(?:\.\d{1,2})?$/.test(requestedAmount.trim()) && numericRequestedAmount > 0 && numericRequestedAmount <= 9999999999.99;
  const validIndividualTenure = Number.isInteger(numericTenure) && numericTenure >= 1 && numericTenure <= 600;
  const { quotation: individualQuotation, quoteKey: individualQuoteKey, previewLoading, previewError, fieldErrors: quoteFieldErrors, generalErrors: quoteGeneralErrors, retry: retryQuote } = useLoanQuotation({
    applicationId: appMode === "individual" ? persistedAppId : null,
    principal: appMode === "individual" && validIndividualAmount ? numericRequestedAmount : 0,
    tenure: validIndividualTenure ? numericTenure : 0,
    scheme: selectedScheme,
    slab: slabResolution.slab,
    applicationDate,
    memberId: appMode === "individual" ? primaryMember?.memberId : null,
    purposeId: purposeId ? Number(purposeId) : null,
    scope: `${branchId}:${selectedGroup?.groupId ?? ""}`,
    applicableChargesTotal: totalChargesSummary.total,
    upfrontDeductionsTotal: totalChargesSummary.upfront,
  });
  const selectedPurpose = purposesState.items.find((purpose) => String(purpose.id) === purposeId);
  const quotedProjectRequirement = appMode === "individual" && individualQuotation?.serverDetails?.purpose_id === Number(purposeId)
    ? individualQuotation.serverDetails.project_required
    : undefined;
  const projectRequirement = quotedProjectRequirement !== undefined ? quotedProjectRequirement : selectedPurpose?.projectRequired;

  // Member loan history & automatic cycle
  const historySummary = useMemo(() => {
    if (!member360 && !loadedDetail) return null;
    return computeMemberLoanHistorySummary(member360, {
      editingApplicationId: persistedAppId,
      backendLoanCycle: loadedDetail?.loan_cycle ?? borrowerLookupInfo?.loan_cycle ?? null,
    });
  }, [member360, loadedDetail, persistedAppId, borrowerLookupInfo]);

  const headerComplete = useMemo(() => {
    if (appMode !== "group") return true;
    return Boolean(
      applicationDate &&
        branchId &&
        selectedGroup?.groupId &&
        (independent || (selectedScheme?.id && (mode === "edit" || selectedScheme.isActive))) &&
        (mode === "edit" || memberBatchCapability === "enabled") &&
        (independent || numericTenure > 0),
    );
  }, [
    appMode,
    applicationDate,
    branchId,
    selectedGroup?.groupId,
    selectedScheme,
    numericTenure, mode, memberBatchCapability, independent,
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

    const guarantorOptional =
      selectedScheme != null &&
      selectedScheme.guarantorRequirementKnown === true && !selectedScheme.isGuarantorReqd &&
      guarantorCount === 0;
    const mortgageOptional =
      selectedScheme != null &&
      selectedScheme.mortgageRequirementKnown === true && !selectedScheme.isMortgageReqd &&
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
        status: guarantorCount > 0 ? "completed" : guarantorOptional ? "optional" : "pending",
        requirement: selectedScheme?.guarantorRequirementKnown ? (selectedScheme.isGuarantorReqd ? "required" : "optional") : undefined,
        countBadge: guarantorCount,
      },
      {
        key: "mortgage",
        number: "04",
        labelKey: "mortgage",
        status: mortgageCount > 0 ? "completed" : mortgageOptional ? "optional" : "pending",
        requirement: selectedScheme?.mortgageRequirementKnown ? (selectedScheme.isMortgageReqd ? "required" : "optional") : undefined,
        countBadge: mortgageCount,
      },
      {
        key: "projects",
        number: "05",
        labelKey: "projects",
        requirement: projectRequirement == null ? undefined : projectRequirement ? "required" : "optional",
        status:
          persistedProject || projectDraft.projectName.trim()
            ? "completed"
            : "pending",
      },
      { key: "liens", number: "06", labelKey: "liens", status: "pending" },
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
    projectRequirement,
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
    if (appMode === "individual" && visitDateInvalid(tentativeVisitDate, applicationDate, individualQuotation?.serverDetails?.default_schedule_visit_date ?? loadedDetail?.default_schedule_visit_date, loadedDetail?.tentative_visit_date)) nextErrors.tentativeVisitDate = tVisitPrefs("invalidDate");

    if (!applicationDate) nextErrors.applicationDate = t("errors.dateRequired");
    else if (applicationDate > todayIsoDate()) nextErrors.applicationDate = t("memberBatch.futureDate");
    if (!branchId) nextErrors.branchId = t("errors.branchRequired");
    if (independent && tenure && (!Number.isInteger(Number(tenure)) || Number(tenure) < 1 || Number(tenure) > 600)) nextErrors.tenure = t("errors.tenureRequired");
    if (!selectedScheme && !independent) nextErrors.schemeId = t("errors.schemeRequired");
    if (!independent && (!numericTenure || numericTenure <= 0)) {
      nextErrors.tenure = t("errors.tenureRequired");
    }

    if (appMode === "individual") {
      if (!primaryMember) {
        nextErrors.primaryMember = t("errors.borrowerRequired");
      }
      if (mode === "create" && primaryMember) {
        if (!borrowerLookupInfo || borrowerLookupInfo.member_id !== primaryMember.memberId) nextErrors.primaryMember = t("errors.borrowerLookupUnavailable");
        else if (!primaryMember.isActive || borrowerLookupInfo.kyc_verified !== true || borrowerLookupInfo.overdue_amount > 0 || borrowerLookupInfo.pending_application_no) nextErrors.primaryMember = t("errors.borrowerNotVerified");
      }
      if (previousOutstanding && (!/^\d+(?:\.\d{1,2})?$/.test(previousOutstanding.trim()) || Number(previousOutstanding) > 9999999999.99)) nextErrors.primaryMember = t("errors.previousAccountInvalid");
      const jointErrs = validateJointHolderSet(
        primaryMember?.memberId ?? null,
        jointHolders[0]?.memberId ?? null,
        jointHolders[1]?.memberId ?? null,
      );
      if (jointErrs.joint1 || jointErrs.joint2 || jointHolders.some((joint) => joint != null && !joint.isActive)) {
        nextErrors.joint = t("errors.jointInvalid");
      }
      if (!validIndividualAmount) {
        nextErrors.requestedAmount = t("liens.invalidLoanAmount");
      } else if (slabResolution.status !== "resolved" || !slabResolution.slab) {
        nextErrors.requestedAmount = t("errors.validSlabRequired");
      }
      if (!validIndividualTenure) {
        nextErrors.tenure = t("errors.tenureRequired");
      } else if (
        slabResolution.slab &&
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
      if (mode === "create" && memberBatchCapability === "unknown") nextErrors.groupMembers = t("memberBatch.unknown");
      if (mode === "create" && memberBatchCapability === "disabled") nextErrors.groupMembers = t("memberBatch.disabled");
      if (mode === "create" && groupTermsMode === "legacy" && groupMembers.length > 0) nextErrors.groupMembers = t("memberBatch.legacyDraftBlocked");
      if (mode === "create" && groupTermsMode === "member" && memberBatchCapability === "disabled" && groupMembers.some((member) => member.memberScheme || member.householdEnabled || member.guarantors?.length || member.mortgages?.length || member.project?.projectName.trim() || member.depositLiens?.length || member.jointHolders?.some(Boolean))) nextErrors.groupMembers = t("memberBatch.disabledDraft");
      if (mode === "create" && selectedScheme && !selectedScheme.isActive) nextErrors.schemeId = t("errors.schemeRequired");
      if (!selectedGroup) nextErrors.groupId = t("errors.groupRequired");
      if (groupMembers.length === 0) {
        nextErrors.groupMembers = t("errors.groupMembersRequired");
      } else {
        for (const gm of groupMembers) {
          const { amount: amt, tenure: memberTenure, resolution: res, quotation: memberQuotation } = memberQuoteTerms(
            gm, selectedScheme, schemeSlabs, applicationDate, `${branchId}:${selectedGroup?.groupId ?? ""}`,
            groupDefaultTenure, Number(purposeId) || null, independent,
          );
          if (
            visitDateInvalid(gm.tentativeVisitDate ?? "", applicationDate, memberQuotation?.serverDetails?.default_schedule_visit_date) || amt <= 0 ||
            res.status !== "resolved" ||
            !res.slab ||
            (res.slab.maxDuration != null && memberTenure > res.slab.maxDuration) ||
            (independent && (!memberTenure || memberTenure > 600 ||
              (gm.disbursement && Object.keys(validateDisbursementDraft({ ...gm.disbursement, paymentModeCd: "3" }, { destinationOnly: true })).length > 0)))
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
    const payErrs = independent ? {} : validateDisbursementDraft(disbursement, {
      isGroupHeader: appMode === "group",
      destinationOnly: appMode === "individual",
      requireSbAccountSelection: appMode === "individual",
      allowMaskedAccount: mode === "edit",
    });
    if (appMode === "individual" && Number(disbursement.paymentModeCd) === 4 && (sbLoading || !sbAccounts.some((account) => String(account.accountId) === disbursement.sbAccountId))) payErrs.sbAccountId = "sbRequired";
    for (const [k, v] of Object.entries(payErrs)) {
      nextErrors[k] = v;
    }

    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      if (
        nextErrors.primaryMember ||
        nextErrors.groupId ||
        nextErrors.schemeId ||
        nextErrors.requestedAmount ||
        nextErrors.tentativeVisitDate ||
        nextErrors.tenure ||
        nextErrors.groupMembers
      ) {
        setActiveSection("basic");
      }
      return false;
    }
    return true;
  }, [
    applicationDate, tentativeVisitDate, individualQuotation, loadedDetail, tVisitPrefs,
    branchId,
    selectedScheme,
    numericTenure,
    tenure,
    groupDefaultTenure,
    purposeId,
    appMode,
    primaryMember,
    previousOutstanding,
    borrowerLookupInfo,
    jointHolders,
    validIndividualAmount,
    validIndividualTenure,
    slabResolution,
    selectedGroup,
    groupMembers,
    schemeSlabs,
    disbursement,
    sbLoading,
    sbAccounts,
    independent, mode, memberBatchCapability, groupTermsMode,
    t,
  ]);

  // Persist pending child items sequentially after we have a real `applicationId`
  const persistQueuedChildren = async (appId: number, skipAtomicChildren = false) => {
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

    if (skipAtomicChildren) return;

    const remainingGuarantors = [...pendingGuarantors];
    while (remainingGuarantors.length > 0) {
      const next = remainingGuarantors[0]!;
      const saved = await saveGuarantor(
        {
          application_id: appId,
          guarantor_id: next.guarantorId,
          relationship_with_borrower: next.relationship || undefined,
          guarantee_amount: next.guaranteeAmount ?? undefined,
          consent_date: next.consentDate || undefined,
          remarks: next.remarks || undefined,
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
          market_value: next.marketValue ?? undefined,
          mortgage_execution_date: next.executionDate || undefined,
          expiry_date: next.expiryDate || undefined,
        },
        "add",
      );
      setPersistedMortgages((prev) => [...prev, saved]);
      remainingMortgages.shift();
      setPendingMortgages([...remainingMortgages]);
    }

    if (projectDraft.projectName.trim() && !persistedProject) {
      if (projectFundingExceedsCost(projectDraft)) throw new Error(t("projects.fundingExceeds"));
      const savedProj = await saveProject(
        {
          application_id: appId,
          project_name: projectDraft.projectName.trim(),
          project_category: projectDraft.projectCategory.trim() || undefined,
          business_activity: projectDraft.businessActivity.trim() || undefined,
          project_address: projectDraft.memberLocId ? undefined : projectDraft.projectAddress.trim() || undefined,
          ...projectExtraFields(projectDraft),
          total_project_cost: projectDraft.totalProjectCost
            ? Number(projectDraft.totalProjectCost)
            : undefined,
          applicant_contribution: projectDraft.applicantContribution
            ? Number(projectDraft.applicantContribution)
            : undefined,
          other_funding: projectDraft.otherFunding ? Number(projectDraft.otherFunding) : undefined,
          proposed_loan_amount: projectDraft.proposedLoanAmount
            ? Number(projectDraft.proposedLoanAmount)
            : undefined,
          ...projectIncomePayload(projectDraft),
          existing_monthly_income: projectDraft.existingMonthlyIncome
            ? Number(projectDraft.existingMonthlyIncome)
            : undefined,
        },
        "add",
      );
      setPersistedProject(savedProj);
    }
  };

  const persistMemberBatch = async (attempt: BatchAttempt) => {
    const outcome = await runWorkspaceMemberBatchPersist(attempt, (result) => {
      setAttempt({ ...attempt, result });
      clearDraft();
      try { persistRecoveryRef({ request_id: result.request_id, batch_id: result.batch_id }); } catch { /* The request ID was already saved before submission. */ }
    });
    if (outcome.ok) {
      setAttempt(outcome.attempt);
      setBatchMapping(outcome.mapping);
      setSelectedBatchMember(null);
      setDirty(false);
      setSubmitNotice(t("memberBatch.saved"));
      return;
    }
    if (outcome.clearAttempt) {
      setEntryRefresh((value) => value + 1);
      persistRecoveryRef(null);
      clearRecoveryPayload();
      setBatchErrors(outcome.batchErrors);
      setAttempt(null);
      setActiveSection("basic");
      if (outcome.apiMessage) {
        const [summary] = outcome.apiMessage.split("\n");
        showToast(summary || outcome.apiMessage, "error");
        setSubmitError(outcome.apiMessage);
        setReviewOpen(true);
      }
      return;
    }
    setBatchConflict(outcome.conflict);
    if (!outcome.conflict && !outcome.hasReceipt) {
      const input = JSON.parse(attempt.frozen) as LoanMemberBatchInput;
      const status = await recoverBatch({ request_id: input.request_id }, input.members.map((member) => member.customer_id));
      if (status === "found") {
        setAttempt(null);
        setDirty(false);
        setCanRetryOriginalBatch(false);
      } else {
        setCanRetryOriginalBatch(status === "notFound");
      }
      return;
    }
    setSubmitError(
      outcome.hasReceipt
        ? t("memberBatch.reconcile")
        : outcome.conflict
          ? t("memberBatch.conflict")
          : t("memberBatch.uncertain"),
    );
  };

  const retryMemberBatch = async () => {
    const attempt = batchAttemptRef.current;
    if (!attempt || savingLockRef.current || batchConflict || batchMapping) return;
    savingLockRef.current = true;
    setSaving(true);
    setSubmitError(null);
    try {
      const input = JSON.parse(attempt.frozen) as LoanMemberBatchInput;
      const reference = { request_id: input.request_id, ...(attempt.result ? { batch_id: attempt.result.batch_id } : {}) };
      const result = await recoverBatch(reference, input.members.map((member) => member.customer_id));
      if (result === "found") { setAttempt(null); setCanRetryOriginalBatch(false); }
      else setCanRetryOriginalBatch(result === "notFound" && !attempt.result);
    }
    finally { savingLockRef.current = false; setSaving(false); }
  };

  const readSavedApplication = async (applicationId: number) => {
    let detail = await fetchLoanApplicationDetail(applicationId);
    if (detail.application_id !== applicationId) throw new Error("Application identity mismatch");
    const expected = atomicReadBack.current;
    if (!expected) return detail;
    if (detail.cust_type_cd !== 2 || detail.cust_id_primary !== expected.borrowerId) throw new Error("Borrower identity mismatch");
    if ((detail.ecs_mode === undefined && expected.ecsMode) || (detail.ecs_mode !== undefined && (detail.ecs_mode === true || detail.ecs_mode === 1 || detail.ecs_mode === "1") !== expected.ecsMode)) throw new Error("ECS preference read-back mismatch");
    if ((detail.tentative_visit_date === undefined && expected.tentativeVisitDate) || (detail.tentative_visit_date !== undefined && (apiDateToIso(detail.tentative_visit_date)?.slice(0, 10) ?? "") !== expected.tentativeVisitDate)) throw new Error("Visit date read-back mismatch");

    if (!atomicDepositLiensMatch(detail, expected.children.deposit_freezes)) {
      const deposit_freezes = await fetchDepositFreezes(applicationId);
      detail = { ...detail, deposit_freezes };
    }
    if (!atomicChildrenMatch(detail, expected.children)) throw new Error("Atomic child read-back mismatch");
    if (expected.household !== undefined && !householdReadbackMatches(applicationId, expected.household, detail.household)) throw new Error("Household read-back mismatch");
    return detail;
  };

  // Unified save/submit with idempotent child-retry safety
  const handlePersist = async () => {
    if (savingLockRef.current || batchAttemptRef.current || recoveryRef || recoveryChecking || recoveryStorageError || readBackRequired || submissionUncertain) return;
    if (mode === "create" && !persistedAppId && (!entryOptions || entryModeBlocked)) { setSubmitError(tEntry("disabled")); return; }
    setSubmitError(null);
    setSubmitNotice(null);
    const trackIndividualCreate = appMode === "individual" && !persistedAppId && individualRecoveryKey;
    if (trackIndividualCreate) {
      try {
        if (localStorage.getItem(trackIndividualCreate)) { setIndividualRecoveryPending(true); return; }
      } catch { /* The current workspace still tracks uncertain submissions. */ }
    }

    if (!validateBasicAndPayment()) {
      showToast(t("errors.fixValidationBeforeSave"), "error");
      return;
    }
    if (appMode === "individual" && !persistedAppId && pendingDepositLiens.some((row) => !lienBorrowers.some((borrower) => borrower.memberId === row.memberId))) {
      setActiveSection("liens");
      setReviewOpen(false);
      setSubmitError(t("liens.removedHolder"));
      return;
    }
    const hasProjectDraft = Object.entries(projectDraft).some(([key, value]) => key !== "expectedMonthlyNetIncome" && typeof value === "string" && value.trim());
    if (!independent && hasProjectDraft && projectFundingExceedsCost(projectDraft)) { showToast(t("projects.fundingExceeds"), "error"); return; }
    if (!independent && hasProjectDraft && (!projectDraft.projectName.trim() || !projectDetailsValid(projectDraft))) {
      showToast(t(!projectDraft.projectName.trim() ? "projects.errors.projectNameRequired" : "projects.invalidProjectValues"), "error");
      setActiveSection("projects");
      return;
    }

    let householdPayload: import("../../schemas/loan-household.schema").LoanHouseholdInput | null | undefined;
    if (appMode === "individual") {
      try {
        if (householdEnabled && (persistedAppId || Object.values(householdFields).some((value) => value.trim()))) {
          const values = parseHouseholdFields(householdFields);
          if (persistedAppId) {
            if (loadedDetail?.household === undefined) throw new Error("Household record unavailable");
            householdPayload = householdEditChanges(householdFields, householdFieldsFromRecord(loadedDetail.household));
          } else householdPayload = values;
        } else if (persistedAppId && loadedDetail?.household != null) householdPayload = null;
        setHouseholdError(null);
      } catch {
        setHouseholdError(t("householdContract.invalid")); setSidePanel("household"); showToast(t("householdContract.invalid"), "error"); return;
      }
    }

    if (appMode === "individual" ? !individualQuotation : !groupSummaryTotals || groupSummaryTotals.validQuotedMembers !== groupMembers.length || groupMembers.length === 0) {
      showToast(tQuote("required"), "error");
      return;
    }
    const applicationFee = individualQuotation?.serverDetails?.application_charges_total ?? 0;
    const applicationFeePayment = feePaymentInput(applicationFee, quotedFeeKey(individualQuoteKey, applicationFee), applicationFeeChoice);
    if (appMode === "individual" && !persistedAppId && applicationFee > 0 && !applicationFeePayment) {
      setSubmitError(tFees("paymentRequired"));
      return;
    }

    savingLockRef.current = true;
    setSaving(true);
    let createDispatched = false;
    let recoveryReceipt: string | null = null;
    let uncertain = false;
    try {
      const quotes = appMode === "individual"
        ? [{ key: individualQuoteKey, quotation: individualQuotation }]
        : groupMembers.map((member) => ({ key: member.quoteKey ?? "", quotation: member.quotation, memberId: member.customerId }));
      for (const entry of quotes) {
        if (!entry.key || !entry.quotation?.serverDetails) throw new Error(tQuote("unavailable"));
        const [request] = JSON.parse(entry.key) as [LoanApplicationQuoteInput];
        if (!await verifyQuoteUnchanged(request, entry.quotation.serverDetails, fetchLoanApplicationQuote)) {
          if (appMode === "individual") { setApplicationFeeChoice(null); retryQuote(); }
          else if ("memberId" in entry) setGroupMembers((members) => members.map((member) => member.customerId === entry.memberId ?
            { ...member, quoteKey: undefined, quotation: null, applicationFeeChoice: null } : member));
          throw new Error(tQuote("changed"));
        }
      }
      if (independent) {
        for (const member of groupMembers) {
          if (member.previousAccountId == null) continue;
          const accounts = await loadPreviousLoanAccounts(member.customerId);
          if (!accounts.some((account) => account.loanAccountId === member.previousAccountId && account.reportedPrincipalOutstanding === member.previousOutstanding)) throw new Error(t("errors.previousAccountInvalid"));
        }
        if (pendingCharges.length || pendingGuarantors.length || pendingMortgages.length || projectDraft.projectName.trim()) throw new Error(t("memberBatch.childrenAfterSave"));
        const attempt = createWorkspaceMemberBatchAttempt({
          groupMembers,
          selectedScheme,
          schemeSlabs,
          applicationDate,
          branchId,
          selectedGroup: selectedGroup!,
          foId,
          purposeId: Number(purposeId) || undefined,
          defaultTenure: Number(tenure) || undefined,
          remarks,
          invalidTermsMessage: t("errors.fixValidationBeforeSave"),
          missingPaymentMessage: tFees("paymentRequired"),
        });
        setBatchErrors({});
        const input = JSON.parse(attempt.frozen) as LoanMemberBatchInput;
        if (!recoveryPayloadKey) throw new Error(t("memberBatch.recoveryFailed"));
        // The frozen request already has the verified terms. Live quote math uses bigint.
        const sealed = await bffMutate<string>("/api/los/application-draft", {
          action: "seal",
          draft: { frozen: attempt.frozen, members: invalidateMemberQuotes(groupMembers) },
        });
        sessionStorage.setItem(recoveryPayloadKey, sealed);
        persistRecoveryRef({ request_id: input.request_id });
        setAttempt(attempt);
        setReviewOpen(false);
        await persistMemberBatch(attempt);
        return;
      }
      const repayDurationCd = schemeRepaymentDuration(selectedScheme, slabResolution.slab?.repayScheduleCd);
      if (repayDurationCd == null) {
        throw new Error(tQuote("scheduleUnavailable"));
      }
      const parsedPurposeId = purposeId.trim() ? Number(purposeId) : null;

      let activeId = persistedAppId;

      let atomicCreate = false;
      if (!activeId) {
        let atomicChildren: IndividualLoanChildren | null = null;
        if (appMode === "individual") {
          if (pendingGuarantors.some((item) => item.docPath.trim())) {
            setActiveSection("guarantor");
            showToast(t("atomicChildren.documentAfterSave"), "error");
            return;
          }
          const parsed = individualChildrenSchema.safeParse({
            ...buildIndividualChildren(pendingGuarantors, pendingMortgages, projectDraft, true),
            ...(pendingDepositLiens.length ? { deposit_freezes: pendingDepositLiens.map((row) => row.freeze) } : {}),
          });
          if (!parsed.success) {
            showToast(t("atomicChildren.invalid"), "error");
            return;
          }
          atomicChildren = parsed.data;
        }
        if (trackIndividualCreate) {
          try {
            if (localStorage.getItem(trackIndividualCreate)) { setIndividualRecoveryPending(true); return; }
            recoveryReceipt = String(Date.now());
            localStorage.setItem(trackIndividualCreate, recoveryReceipt);
          } catch { /* The current workspace still tracks uncertain submissions. */ }
        }
        createDispatched = true;
        if (appMode !== "individual") throw new Error(t("memberBatch.disabled"));
        const created = await submitLoanApplication(
                { ...buildIndividualAddPayload({
                  household: householdPayload ?? undefined,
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
                  previousAccountId: previousAccountId ? Number(previousAccountId) : null,
                  previousOutstanding: previousOutstanding ? Number(previousOutstanding) : null,
                  disbursement,
                }), ...atomicChildren, ecs_mode: ecsMode, tentative_visit_date: tentativeVisitDate ? isoDateToApi(tentativeVisitDate) : undefined, application_charge_payment: applicationFeePayment },
              );

        activeId = created.application_id;
        if (!Number.isInteger(activeId) || activeId < 1) throw new Error(t("errors.saveFailed"));
        createDispatched = false;
        setPersistedAppId(activeId);
        setLoadedDetail(created);
        setCreatedFeeReceipt(created.application_charge_payment ?? null);
        setCreatedWithFee(Boolean(applicationFeePayment));
        if (atomicChildren) {
          atomicCreate = true;
          atomicReadBack.current = { borrowerId: primaryMember!.memberId, children: atomicChildren, ecsMode, tentativeVisitDate, household: householdPayload ?? undefined };
          setPendingGuarantors([]);
          setPendingMortgages([]);
          setPendingDepositLiens([]);
        }
        clearDraft();
        try {
          const confirmed = await readSavedApplication(activeId);
          setLoadedDetail(confirmed);
          setPersistedCharges(confirmed.charges ?? []);
          setPersistedGuarantors(confirmed.guarantors ?? []);
          setPersistedMortgages(confirmed.mortgages ?? []);
          setPersistedProject(confirmed.project ?? null);
          atomicReadBack.current = null;
        } catch {
          setReadBackRequired(true);
          setReviewOpen(false);
          return;
        }
      } else {
        const updated =
          appMode === "individual"
            ? await updateLoanApplication(
                { ...buildIndividualEditPayload({
                  household: householdPayload,
                  applicationId: activeId,
                  applicationDate,
                  schemeId: selectedScheme?.id,
                  applAmount: numericRequestedAmount,
                  applTenure: numericTenure,
                  repayDurationCd,
                  purposeId: parsedPurposeId,
                  foId: foId ? Number(foId) : null,
                  custIdJoint1: jointHolders[0]?.memberId ?? null,
                  custIdJoint2: jointHolders[1]?.memberId ?? null,
                  remarks,
                  previousAccountId: previousAccountId ? Number(previousAccountId) : null,
                  previousOutstanding: previousOutstanding ? Number(previousOutstanding) : null,
                  previousChanged: previousOutstanding.trim() === "" ? loadedDetail?.prev_outs_amt != null : Number(previousOutstanding) !== loadedDetail?.prev_outs_amt,
                  remarksChanged: remarks.trim() !== (loadedDetail?.remarks ?? "").trim(),
                  disbursement,
                }), ...(ecsMode !== (loadedDetail?.ecs_mode === true || loadedDetail?.ecs_mode === 1 || loadedDetail?.ecs_mode === "1") ? { ecs_mode: ecsMode } : {}), ...(!(loadedDetail?.inspections ?? []).some((item) => item.inspection_id) && tentativeVisitDate !== (apiDateToIso(loadedDetail?.tentative_visit_date)?.slice(0, 10) ?? "") ? { tentative_visit_date: tentativeVisitDate ? isoDateToApi(tentativeVisitDate) : null } : {}) },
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
        if (appMode === "individual") {
          const ecsChanged = ecsMode !== (loadedDetail?.ecs_mode === true || loadedDetail?.ecs_mode === 1 || loadedDetail?.ecs_mode === "1");
          const dateChanged = !(loadedDetail?.inspections ?? []).some((item) => item.inspection_id) && tentativeVisitDate !== (apiDateToIso(loadedDetail?.tentative_visit_date)?.slice(0, 10) ?? "");
          if (ecsChanged || dateChanged) {
            setReadBackRequired(true);
            const checked = await fetchLoanApplicationDetail(activeId);
            if (checked.application_id !== activeId || (ecsChanged && (checked.ecs_mode === undefined || (checked.ecs_mode === true || checked.ecs_mode === 1 || checked.ecs_mode === "1") !== ecsMode)) || (dateChanged && (checked.tentative_visit_date === undefined || (apiDateToIso(checked.tentative_visit_date)?.slice(0, 10) ?? "") !== tentativeVisitDate))) throw new Error(t("errors.readBackRequired"));
            setReadBackRequired(false);
          }
        }
        setLoadedDetail(updated);
        if (householdPayload !== undefined && !editBatch) {
          setReadBackRequired(true);
          const refreshed = await fetchLoanApplicationDetail(activeId);
          if (refreshed.application_id !== activeId || !householdReadbackMatches(activeId, householdPayload, refreshed.household)) throw new Error(t("errors.readBackRequired"));
          setLoadedDetail(refreshed); setHouseholdFields(householdFieldsFromRecord(refreshed.household)); setHouseholdEnabled(refreshed.household != null); setReadBackRequired(false);
        }
        if (editBatch) {
          setReadBackRequired(true);
          const refreshed = await fetchLoanApplicationDetail(activeId);
          const batch = await fetchLoanApplicationBatch({ batch_id: editBatch.batch_id });
          await reconcileRecoveredBatch(batch, { batch_id: editBatch.batch_id }, async (id) => {
            const item = id === activeId ? refreshed : await fetchLoanApplicationDetail(id);
            return { application_id: item.application_id, cust_id_primary: item.cust_id_primary, batch_id: item.batch_id ?? null };
          });
          if (refreshed.cust_id_primary !== loadedDetail?.cust_id_primary || refreshed.batch_id !== editBatch.batch_id) throw new Error(t("memberBatch.recoveryFailed"));
          if (householdPayload !== undefined && !householdReadbackMatches(activeId, householdPayload, refreshed.household)) throw new Error(t("errors.readBackRequired"));
          setLoadedDetail(refreshed); setEditBatch(batch); setRemarks(refreshed.remarks ?? ""); setPreviousAccountId(refreshed.prev_account_id ? String(refreshed.prev_account_id) : ""); setPreviousOutstanding(refreshed.prev_outs_amt == null ? "" : String(refreshed.prev_outs_amt)); setPersistedCharges(refreshed.charges ?? []); setPersistedGuarantors(refreshed.guarantors ?? []); setPersistedMortgages(refreshed.mortgages ?? []); setPersistedProject(refreshed.project ?? null); setReadBackRequired(false);
        }
      }

      if (activeId) {
        await persistQueuedChildren(activeId, atomicCreate);
      }

      setDirty(false);
      setReviewOpen(false);
      setSubmitNotice(
        mode === "edit" ? t("notices.updated") : t("notices.created"),
      );
      if (!editBatch && !applicationFeePayment) router.push("/los/applications");
    } catch (err: unknown) {
      if (mode === "create" && !persistedAppId && isLosClientError(err) && err.status === 422) setEntryRefresh((value) => value + 1);
      uncertain = createDispatched && (!isLosClientError(err) || err.status >= 500 || err.status === 0 || err.status === 408 || err.code === "TIMEOUT" || err.code === "NETWORK");
      if (uncertain) {
        setUncertainCreate(true);
      }
      if (!independent || batchAttemptRef.current) setReviewOpen(false);
      const message = isLosClientError(err)
          ? validationErrorSummary(err.message, err.details)
          : err instanceof Error ? err.message
          : t("errors.saveFailed");
      setSubmitError(message);
      if (!uncertain && !persistedAppId) showToast(message, "error");
    } finally {
      if (trackIndividualCreate && recoveryReceipt && !uncertain) {
        try {
          if (localStorage.getItem(trackIndividualCreate) === recoveryReceipt) localStorage.removeItem(trackIndividualCreate);
        } catch { /* A confirmed application can still be opened from the list. */ }
      }
      savingLockRef.current = false;
      setSaving(false);
    }
  };

  // Back / Cancel handling with unsaved / unresolved-batch guard
  const retrySavedReadBack = async () => {
    if (!persistedAppId || savingLockRef.current) return;
    savingLockRef.current = true;
    setSaving(true);
    try {
      const detail = await readSavedApplication(persistedAppId);
      if (editBatch) {
        const batch = await fetchLoanApplicationBatch({ batch_id: editBatch.batch_id });
        await reconcileRecoveredBatch(batch, { batch_id: editBatch.batch_id }, async (id) => {
          const item = id === persistedAppId ? detail : await fetchLoanApplicationDetail(id);
          return { application_id: item.application_id, cust_id_primary: item.cust_id_primary, batch_id: item.batch_id ?? null };
        });
        if (detail.batch_id !== editBatch.batch_id || detail.cust_id_primary !== loadedDetail?.cust_id_primary) throw new Error("Batch identity mismatch");
        setEditBatch(batch);
      }
      setLoadedDetail(detail); setEcsMode(detail.ecs_mode === true || detail.ecs_mode === 1 || detail.ecs_mode === "1"); setTentativeVisitDate(apiDateToIso(detail.tentative_visit_date)?.slice(0, 10) ?? ""); setRemarks(detail.remarks ?? ""); setPreviousAccountId(detail.prev_account_id ? String(detail.prev_account_id) : ""); setPreviousOutstanding(detail.prev_outs_amt == null ? "" : String(detail.prev_outs_amt)); setPersistedCharges(detail.charges ?? []); setPersistedGuarantors(detail.guarantors ?? []); setPersistedMortgages(detail.mortgages ?? []); setPersistedProject(detail.project ?? null);
      setHouseholdFields(householdFieldsFromRecord(detail.household)); setHouseholdEnabled(detail.household != null);
      atomicReadBack.current = null;
      setReadBackRequired(false); setSubmitError(null);
    } catch (error) {
      setSubmitError(isLosClientError(error) && error.status < 500 ? error.message : null);
    } finally {
      savingLockRef.current = false;
      setSaving(false);
    }
  };
  const handleRequestBack = () => {
    if ((dirty || Boolean(batchAttempt && !batchMapping)) && !saving) {
      setLeaveConfirmOpen(true);
      return;
    }
    router.push("/los/applications");
  };

  const individualLookupScope = JSON.stringify([primaryMember?.memberId, branchId, applicationDate, schemeId]);
  const checkIndividualHistory = async () => {
    if (!primaryMember || !branchId || !applicationDate || !schemeId || checkingIndividual) return;
    setCheckingIndividual(true);
    setIndividualMatches(null);
    setSubmitError(null);
    try {
      const rows: LoanApplicationRow[] = [];
      for (let page = 1; ; page++) {
        const result = await fetchLoanApplications({
          cust_type_cd: 2, member_id: primaryMember.memberId, branch_id: Number(branchId), scheme_id: Number(schemeId),
          from_date: applicationDate, to_date: applicationDate, page, per_page: 50,
        });
        rows.push(...result.items.filter((item) => item.cust_type_cd === 2 && item.cust_id_primary === primaryMember.memberId));
        if (!result.meta.has_more && page >= result.meta.last_page) break;
      }
      setIndividualMatches({ scope: individualLookupScope, rows });
    } catch (error) {
      setSubmitError(isLosClientError(error) ? error.message : tDrawer("loadError"));
    } finally {
      setCheckingIndividual(false);
    }
  };

  const [initialReady, setInitialReady] = useState(false);
  useEffect(() => {
    if (schemesLoading || !purposesState.loaded || editLoading || recoveryChecking) return;
    let cancelled = false;
    queueMicrotask(() => { if (!cancelled) setInitialReady(true); });
    return () => { cancelled = true; };
  }, [schemesLoading, purposesState.loaded, editLoading, recoveryChecking]);

  if (!initialReady) return <LoanApplicationSkeleton label={tUi("loading")} />;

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
  const removeGroupMember = (id: number) => {
    const member = groupMembers.find((item) => item.customerId === id);
    if (independent && member && (member.requestedAmount || member.remarks || member.householdEnabled ||
        member.guarantors?.length || member.mortgages?.length || member.project?.projectName ||
        member.depositLiens?.length || member.jointHolders?.length || member.ecsMode || member.tentativeVisitDate) && !window.confirm(t("groupRoster.removeConfirm"))) return;
    setGroupMembers((members) => members.filter((item) => item.customerId !== id));
    setBatchErrors((errors) => {
      const next = { ...errors };
      delete next[id];
      return next;
    });
    setDirty(true);
  };
  const receiptDrawer = receiptViewId ? (
    <SavedLoanDrawer key={receiptViewId} applicationId={receiptViewId} open initialTab="charges"
      onClose={() => setReceiptViewId(null)} onViewApplication={setReceiptViewId} />
  ) : null;

  // A submitted or uncertain batch is never sent back through the legacy save path.
  // Child writes are mounted only after a complete identity reconciliation.
  if (!batchAttempt && (recoveryRef || recoveryChecking || recoveryStorageError)) {
    const member = recoveredBatch?.applications.find((item) => item.member_id === selectedBatchMember);
    const chosenApp = selectedBatchMember == null ? null : batchMapping?.get(selectedBatchMember) ?? null;
    return <div className="min-w-0 w-full space-y-4">
      <h1 className="text-xl font-semibold">{t("memberBatch.title")}</h1>
      {recoveryChecking ? <p role="status">{t("memberBatch.loading")}</p> : null}
      {submitError ? <Alert tone="error">{submitError}</Alert> : null}
      {recoveryRef && !batchMapping && !recoveryChecking ? <Button onClick={() => void recoverBatch(recoveryRef)}>{t("memberBatch.retryReconcile")}</Button> : null}
      {recoveredBatch && batchMapping ? <>
        <p>{t("memberBatch.batchId")}: {recoveredBatch.batch_id}</p>
        <ul className="space-y-2">{recoveredBatch.applications.map((item) => <li key={item.application_id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface p-3 text-sm"><span>{item.member_name ?? item.member_id} · {item.application_no ?? `#${item.application_id}`} · {item.appl_status ?? (item.appl_status_cd === 1 ? t("memberBatch.submitted") : item.appl_status_cd ?? "—")}</span><Button type="button" size="sm" variant="secondary" onClick={() => setReceiptViewId(item.application_id)}>{t("memberBatch.openApplication")}</Button></li>)}</ul>
        <SelectField label={t("memberBatch.selectMember")} value={selectedBatchMember == null ? "" : String(selectedBatchMember)} disabled={batchChildBusy} options={[{ value: "", label: t("memberBatch.selectMember") }, ...recoveredBatch.applications.map((item) => ({ value: String(item.member_id), label: `${item.member_name ?? item.member_id} · #${item.application_id}` }))]} onChange={(value) => { const id = Number(value); const item = recoveredBatch.applications.find((entry) => entry.member_id === id); setSelectedBatchMember(item?.member_id ?? null); setSchemeId(item?.scheme_id ? String(item.scheme_id) : ""); }} />
        <Button variant="secondary" disabled={batchChildBusy} onClick={() => { persistRecoveryRef(null); clearRecoveryPayload(); router.push("/los/applications"); }}>{t("footer.cancel")}</Button>
        {chosenApp && member && selectedScheme && selectedScheme.id === member.scheme_id ? <LoanBatchChildren key={chosenApp} applicationId={chosenApp} memberId={member.member_id} batchId={recoveredBatch.batch_id} scheme={selectedScheme} schemeCharges={schemeCharges} schemeChargesLoading={schemeChargesLoading} relationshipOptions={relationshipOptions} onBusyChange={setBatchChildBusy} recoveryScope={recoveryScope} canApproveProject={canApproveProject} /> : null}
      </> : null}
      {receiptDrawer}
    </div>;
  }
  if (batchAttempt) {
    const chosenApp = selectedBatchMember == null ? null : batchMapping?.get(selectedBatchMember) ?? null;
    return <div className="min-w-0 w-full space-y-4">
      <h1 className="text-xl font-semibold">{t("memberBatch.title")}</h1>
      <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
        {!batchMapping ? <p className="text-xs text-muted">{t("memberBatch.requestId")}: <span className="font-mono break-all">{(JSON.parse(batchAttempt.frozen) as LoanMemberBatchInput).request_id}</span></p> : null}
        {batchAttempt.result ? <p className="text-sm font-semibold">{t("memberBatch.batchId")} #{batchAttempt.result.batch_id}</p> : null}
        {batchAttempt.result && batchMapping ? <ul className="space-y-2">{groupMembers.map((member) => {
          const id = batchMapping.get(member.customerId);
          const item = batchAttempt.result?.applications.find((entry) => entry.application_id === id);
          return id ? <li key={id} className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-border p-3 text-sm">
            <div className="min-w-0 space-y-1">
              <p className="font-medium">{member.memberName} · {item?.application_no ?? `#${id}`} · {item?.appl_status ?? (item?.appl_status_cd === 1 ? t("memberBatch.submitted") : item?.appl_status_cd ?? "—")}</p>
              {item?.application_charge_payment ? <LoanFeeReceipt payment={item.application_charge_payment} /> : null}
            </div>
            <Button type="button" size="sm" variant="secondary" onClick={() => setReceiptViewId(id)}>{tFees("history")}</Button>
          </li> : null;
        })}</ul> : null}
        {submitError ? <Alert tone="error">{submitError}</Alert> : null}
        {submitNotice ? <Alert tone="success">{submitNotice}</Alert> : null}
        {!batchMapping && !batchConflict ? <Button loading={saving} disabled={saving} onClick={retryMemberBatch}>{t(batchAttempt.result ? "memberBatch.retryReconcile" : "memberBatch.retry")}</Button> : null}
        {canRetryOriginalBatch && !batchAttempt.result && !batchConflict ? <Button loading={saving} disabled={saving} onClick={() => { const attempt = batchAttemptRef.current; if (!attempt || savingLockRef.current) return; savingLockRef.current = true; setSaving(true); setCanRetryOriginalBatch(false); void persistMemberBatch(attempt).finally(() => { savingLockRef.current = false; setSaving(false); }); }}>{t("memberBatch.retryOriginal")}</Button> : null}
        {batchMapping ? <SelectField label={t("memberBatch.selectMember")} value={selectedBatchMember == null ? "" : String(selectedBatchMember)} disabled={batchChildBusy} options={groupMembers.map((member) => ({ value: String(member.customerId), label: `${member.memberName} · #${batchMapping.get(member.customerId)}` }))} onChange={(v) => { const member = groupMembers.find((item) => item.customerId === Number(v)); setSelectedBatchMember(member?.customerId ?? null); if (member?.memberScheme) setSchemeId(String(member.memberScheme.id)); }} /> : null}
        {batchMapping ? <Button variant="secondary" disabled={batchChildBusy} onClick={() => { persistRecoveryRef(null); clearRecoveryPayload(); router.push("/los/applications"); }}>{t("footer.cancel")}</Button> : <p className="text-xs text-muted">{t("memberBatch.keepOpen")}</p>}
      </div>
      {chosenApp && selectedBatchMember != null && batchAttempt.result ? <LoanBatchChildren key={chosenApp} applicationId={chosenApp} memberId={selectedBatchMember} batchId={batchAttempt.result.batch_id} scheme={selectedScheme} schemeCharges={schemeCharges} schemeChargesLoading={schemeChargesLoading} relationshipOptions={relationshipOptions} onBusyChange={setBatchChildBusy} recoveryScope={recoveryScope} canApproveProject={canApproveProject} /> : null}
      {receiptDrawer}
    </div>;
  }

  if (mode === "create" && !entryOptions && !entryError) return <LoanApplicationSkeleton label={tEntry("loading")} />;

  return (
    <div className="flex w-full min-w-0 flex-col gap-4 pb-8">
      <LoanApplicationHeader
        mode={mode}
        appMode={appMode}
        showModeSelector={mode === "edit" || Boolean(entryOptions?.show_entry_tabs)}
        onChangeAppMode={(next) => {
          if (next === appMode || mode === "edit" || !entryOptions?.allowed_entry_tabs.includes(next === "individual" ? 1 : 2)) return;
          const change = () => { setDraftSource(null); setAppMode(next); if (next === "group") setMemberBatchCapability("unknown"); setActiveSection("basic"); setFieldErrors({}); setSubmitError(null); setDirty(true); };
          if (dirty) setPendingGroupResetAction({ title: t("confirmReset.title"), description: tRedesign("changeMode"), apply: change }); else change();
        }}
        applicationNo={loadedDetail?.application_no ?? null}
        applStatusCd={loadedDetail?.appl_status_cd ?? null}
        applStatusLabel={loadedDetail?.appl_status ?? null}
        hasUnsavedChanges={dirty}
        saving={saving}
        onBack={handleRequestBack}
        onRecoverBatch={mode === "create" && recoveryScope ? () => setRecoveryDialogOpen(true) : undefined}
      />

      {entryError && mode === "create" && !persistedAppId ? <Alert tone="error">{entryError} <Button type="button" size="sm" variant="secondary" onClick={() => { setEntryError(null); setEntryRefresh((value) => value + 1); }}>{tEntry("retry")}</Button></Alert> : null}
      {entryModeBlocked ? <Alert tone="warning"><p>{tEntry("disabled")}</p><p>{tEntry("draftHelp")}</p>{draftSource ? <Button type="button" size="sm" variant="secondary" onClick={() => { if (window.confirm(tEntry("newConfirm"))) { setDirty(false); window.location.reload(); } }}>{tEntry("startNew")}</Button> : null}</Alert> : null}

      {editBatch ? <div className="rounded-xl border border-border bg-surface p-4 space-y-2"><p className="font-semibold text-sm">{editBatch.group_name ?? `#${editBatch.group_id}`} · {t("memberBatch.batchId")}: {editBatch.batch_id}</p><SelectField label={t("memberBatch.selectMember")} value={String(applicationId)} disabled={dirty || saving} options={editBatch.applications.map((item) => ({ value: String(item.application_id), label: `${item.member_name ?? item.member_id} · ${item.application_no ?? item.application_id}` }))} onChange={(id) => router.push(`/los/applications/${id}/edit`)} /><p className="text-xs text-muted">{t("memberBatch.savedMembersFixed")}</p></div> : null}
      {readBackRequired && persistedAppId ? <Alert tone="warning">{t("errors.readBackRequired")} <Button type="button" size="sm" variant="secondary" loading={saving} disabled={saving} onClick={() => void retrySavedReadBack()}>{t("memberBatch.refreshChildren")}</Button></Alert> : null}

      {mode === "create" && recoveryScope ? <Modal open={recoveryDialogOpen} onClose={() => setRecoveryDialogOpen(false)} title={t("memberBatch.recoverTitle")} size="md" confirmOnClose={false}>
        <p className="text-xs text-muted">{t("memberBatch.recoveryHelp")}</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2"><TextField label={t("memberBatch.requestId")} value={lookupRequestId} onChange={setLookupRequestId} /><TextField label={t("memberBatch.batchId")} value={lookupBatchId} onChange={setLookupBatchId} /></div>
        <div className="mt-3 flex justify-end gap-2"><Button type="button" variant="secondary" onClick={() => setRecoveryDialogOpen(false)}>{t("footer.cancel")}</Button><Button type="button" onClick={() => {
          const parsed = loanBatchLookupSchema.safeParse({ request_id: lookupRequestId.trim() || undefined, batch_id: lookupBatchId.trim() ? Number(lookupBatchId) : undefined });
          if (!parsed.success) { setSubmitError(null); showToast(t("memberBatch.recoveryInvalid"), "error"); return; }
          try { persistRecoveryRef(parsed.data); setRecoveryDialogOpen(false); void recoverBatch(parsed.data); } catch { setSubmitError(t("memberBatch.recoveryFailed")); }
        }}>{t("memberBatch.recoverTitle")}</Button></div>
      </Modal> : null}

      {!independent ? <LoanApplicationSteps steps={steps} activeSection={activeSection} onSelectSection={(section) => { if (!savingChild) setActiveSection(section); }} /> : null}

      {submitError && (!readBackRequired || submitError !== t("errors.readBackRequired")) ? <Alert tone="error"><span className="whitespace-pre-line">{submitError}</span></Alert> : null}
      {selectedScheme && !schemeRepaymentDuration(selectedScheme, slabResolution.slab?.repayScheduleCd) ? <Alert tone="warning">{tQuote("scheduleUnavailable")}</Alert> : null}
      {submissionUncertain ? <Alert tone="warning">
        <p>{t("releaseUpdate.uncertainCreate")}</p>
        <div className="my-2 flex flex-wrap gap-2">
          {primaryMember && branchId && applicationDate && schemeId ? (
            <Button type="button" size="sm" variant="secondary" loading={checkingIndividual} disabled={checkingIndividual} onClick={() => void checkIndividualHistory()}>
              {t("releaseUpdate.checkApplications")}
            </Button>
          ) : <Button type="button" size="sm" variant="secondary" onClick={() => router.push("/los/applications")}>{t("releaseUpdate.checkApplications")}</Button>}
        {individualRecoveryKey && appMode === "individual" && individualMatches?.scope === individualLookupScope ? <Button type="button" size="sm" variant="secondary" disabled={saving || checkingIndividual} onClick={() => {
          if (!window.confirm(t("liens.reconcileConfirm"))) return;
          try {
            const marker = localStorage.getItem(individualRecoveryKey);
            // Leave an in-flight submission in another tab enough time to finish.
            if (!uncertainCreate && marker && Date.now() - Number(marker) < 30_000) { setSubmitError(t("liens.uncertain")); return; }
            localStorage.removeItem(individualRecoveryKey);
          } catch { /* A confirmed reconciliation releases the local workspace. */ }
          setUncertainCreate(false);
          setIndividualRecoveryPending(false);
          setSubmitError(null);
        }}>{t("liens.reconciled")}</Button> : null}
        </div>
        {individualMatches?.scope === individualLookupScope && individualMatches.rows.length ? (
          <ul className="space-y-2">
            {individualMatches.rows.map((item) => <li key={item.application_id} className="flex flex-wrap items-center gap-2">
              <span>{item.application_no} · {money(item.appl_amount)} · {item.appl_status}</span>
              <Button type="button" size="sm" variant="secondary" onClick={() => setRecoveryApplicationId(item.application_id)}>{t("memberBatch.openApplication")}</Button>
            </li>)}
          </ul>
        ) : null}
      </Alert> : null}
      {recoveryApplicationId ? <SavedLoanDrawer key={recoveryApplicationId} applicationId={recoveryApplicationId} open initialTab="freezes"
        onClose={() => setRecoveryApplicationId(null)} onViewApplication={setRecoveryApplicationId} /> : null}
      {submitNotice ? <Alert tone="success">{submitNotice}</Alert> : null}
      {receiptDrawer}
      {createdWithFee ? <Alert tone={createdFeeReceipt?.payment_status === "paid" ? "success" : "info"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {createdFeeReceipt ? <LoanFeeReceipt payment={createdFeeReceipt} /> : null}
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => setReceiptViewId(persistedAppId)}>{tFees("history")}</Button>
            <Button size="sm" variant="secondary" onClick={() => router.push("/los/applications")}>{tFees("applications")}</Button>
          </div>
        </div>
        {createdFeeReceipt?.payment_status === "pending_approval" ? <div className="mt-2 space-y-1">
          <p>{tFees("applicationPending")}</p>
          <PendingLoanFeeApproval />
        </div> : null}
      </Alert> : null}
      {!independent && activeSection === "guarantor" && selectedScheme?.isGuarantorReqd && persistedGuarantors.every((item) => Boolean(item.release_date)) && pendingGuarantors.length === 0 ? <Alert tone="warning">{t("errors.guarantorRequiredByScheme")}</Alert> : null}
      {!independent && activeSection === "mortgage" && selectedScheme?.isMortgageReqd && persistedMortgages.every((item) => Boolean(item.release_date)) && pendingMortgages.length === 0 ? <Alert tone="warning">{t("errors.mortgageRequiredByScheme")}</Alert> : null}
      {fieldErrors.guarantor ? (
        <Alert tone="error">{fieldErrors.guarantor}</Alert>
      ) : null}
      {fieldErrors.mortgage ? (
        <Alert tone="error">{fieldErrors.mortgage}</Alert>
      ) : null}
      {fieldErrors.groupMembers ? (
        <Alert tone="error">{fieldErrors.groupMembers}</Alert>
      ) : null}
      {appMode === "group" && mode === "create" ? <Alert tone="info">{t(`memberBatch.${memberBatchCapability}`)}</Alert> : null}
      {appMode === "group" && mode === "create" && groupTermsMode === "legacy" && groupMembers.length > 0 ? <Alert tone="warning">{t("memberBatch.legacyDraftBlocked")} <Button type="button" size="sm" variant="secondary" onClick={() => guardGroupDependencyChange(t("confirmReset.title"), t("memberBatch.modeReset"), () => { setGroupTermsMode("member"); setGroupMembers([]); setDirty(true); })}>{t("memberBatch.resetLegacyDraft")}</Button></Alert> : null}

      {/* Main 8/4 Two-Column Workspace */}
      <div inert={saving} className="grid min-w-0 gap-4 lg:grid-cols-12 lg:items-start">
        {/* LEFT COLUMN (8 Cols) */}
        <div className="min-w-0 space-y-4 lg:col-span-8 xl:col-span-9">
          {independent && activeSection !== "basic" ? <Alert tone="info">{t("memberBatch.childrenAfterSave")}</Alert> : null}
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
                    eligibilityUnavailable={Boolean(primaryMember && memberFetchState?.memberId === primaryMember.memberId && memberFetchState.lookupUnavailable)}
                    onRetryEligibility={() => { setMemberFetchState(null); setEligibilityAttempt((value) => value + 1); }}
                    historySummary={historySummary}
                    excludeIds={jointHolders
                      .filter((j): j is Member => Boolean(j))
                      .map((j) => j.memberId)}
                    error={quoteFieldErrors.primaryMember || fieldErrors.primaryMember}
                    onSelectMember={(m) => {
                      if (primaryMember?.memberId !== m.memberId) { setPreviousAccountId(""); setPreviousOutstanding(""); setHouseholdFields(emptyHouseholdFields()); setHouseholdEnabled(false); setHouseholdError(null); if (mode === "create") { setEcsMode(false); setTentativeVisitDate(""); } }
                      setPrimaryMember(m);
                      setDirty(true);
                    }}
                    onClearMember={() => {
                      setPrimaryMember(null);
                      setHouseholdFields(emptyHouseholdFields()); setHouseholdEnabled(false); setHouseholdError(null);
                      setPreviousAccountId(""); setPreviousOutstanding("");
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
                {primaryMember ? <div className="rounded-xl border border-border bg-surface p-4 space-y-3"><TextField label={t("history.previousOutstandingInput")} value={previousOutstanding} restrict="decimal" onChange={(value) => { setPreviousOutstanding(value); setDirty(true); }} /><p className="text-xs text-muted">{t("releaseUpdate.previousOutstanding")}</p></div> : null}

                <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
                  <LoanRequirementSection
                    onOpenProject={() => setActiveSection("projects")}
                    projectRequired={projectRequirement}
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
                    errors={{ ...fieldErrors, ...quoteFieldErrors, tenure: [quoteFieldErrors.tenure, quoteFieldErrors.repayDuration].filter(Boolean).join(" ") || fieldErrors.tenure }}
                  />
                  <div className="mt-4 border-t border-border pt-4"><LoanVisitPreferences ecsMode={ecsMode} onEcsMode={(value) => { setEcsMode(value); setDirty(true); }} date={tentativeVisitDate} onDate={(value) => { setTentativeVisitDate(value); setDirty(true); }} applicationDate={applicationDate} defaultDate={individualQuotation?.serverDetails?.default_schedule_visit_date ?? loadedDetail?.default_schedule_visit_date} originalDate={loadedDetail?.tentative_visit_date} dateLocked={Boolean(loadedDetail?.inspections?.some((item) => item.inspection_id))} error={fieldErrors.tentativeVisitDate} /></div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
                  <LoanGroupSetup
                    memberTermsMode={independent}
                    mode={mode}
                    isHead={isHead}
                    branchName={branchName}
                    branchId={branchId}
                    centerName={centerName}
                    applicationDate={applicationDate}
                    defaultVisitDates={groupVisitDate.dates}
                    hasVisitQuote={groupVisitDate.hasQuote}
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
                    purposeId={purposeId}
                    purposes={purposesState.items}
                    purposesLoading={!purposesState.loaded}
                    onChangePurposeId={(v) => { setPurposeId(v); setDirty(true); }}
                    onChangeSchemeId={(v) => {
                      if (v === schemeId) return;
                      setSchemeId(v);
                      setTenureTouched(false);
                      setTenure("");
                      setDirty(true);
                    }}
                    foId={foId}
                    onChangeFoId={(v) => {
                      if (v === foId) return;
                      setFoId(v);
                      setDirty(true);
                    }}
                    tenure={independent ? tenure : effectiveTenure}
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

                {independent && headerComplete && selectedGroup ? <Modal open={rosterOpen} onClose={() => setRosterOpen(false)} title={selectedGroup.groupName} placement="right" size="md" confirmOnClose={false}><LoanGroupRoster key={selectedGroup.groupId} groupId={selectedGroup.groupId} branchId={Number(branchId) || null} selectedIds={groupMembers.map((member) => member.customerId)} onSelect={(member) => {
                  setGroupMembers((previous) => previous.some((item) => item.customerId === member.member_id) ? previous : [...previous, { customerId: member.member_id, memberCode: member.ref_code || String(member.member_id), memberName: member.member_name, mobileNo: member.mobile_no || null, branchId: member.branch_id, branchName: member.branch_name, centerId: member.center_id, centerName: member.center_name, kycVerifiedCount: member.kyc_verified ? 1 : 0, kycCount: 1, loanPurpose: "", requestedAmount: "", household: emptyHouseholdDraft() }]);
                  setDirty(true);
                }} onDone={() => setRosterOpen(false)} /></Modal> : null}
                <LoanGroupMembersTable
                  memberTermsMode={independent}
                  submissionErrors={batchErrors}
                  onRefreshQuote={(original, refreshed) => {
                    setGroupMembers((members) => members.includes(original) ? members.map((member) => member === original ? refreshed : member) : members);
                  }}
                  members={groupMembers}
                  headerComplete={headerComplete}
                  applicationDate={applicationDate}
                  scheme={selectedScheme}
                  schemeSlabs={schemeSlabs}
                  groupTenure={groupDefaultTenure}
                  purposeId={purposeId ? Number(purposeId) : null}
                  quoteScope={`${branchId}:${selectedGroup?.groupId ?? ""}`}
                  disbursement={disbursement}
                  paymentModeLabel={paymentModeLabel}
                  onAddMember={() => independent ? setRosterOpen(true) :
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
                  onRemoveMember={removeGroupMember}
                />
              </div>
            )
          ) : null}

          {!independent && activeSection === "charges" ? (
            <LoanChargesSection
              applicationId={persistedAppId}
              quotations={appMode === "individual" ? (individualQuotation?.serverDetails ? [{ quote: individualQuotation.serverDetails }] : []) : groupMembers.flatMap((member) => {
                const quote = memberQuoteTerms(member, selectedScheme, schemeSlabs, applicationDate, `${branchId}:${selectedGroup?.groupId ?? ""}`, numericTenure, Number(purposeId) || null, independent).quotation?.serverDetails;
                return quote ? [{ label: member.memberName, quote }] : [];
              })}
              quoteLoading={appMode === "individual" && previewLoading}
              expectedQuoteCount={appMode === "individual" ? 1 : groupMembers.length}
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

          {!independent && activeSection === "liens" ? (
            appMode === "individual" && mode === "create" && !persistedAppId
              ? <LoanQueuedDepositLiens borrowers={lienBorrowers} branchId={Number(branchId) || null} rows={pendingDepositLiens} disabled={saving || submissionUncertain} onChange={(rows) => { setPendingDepositLiens(rows); setDirty(true); }} />
              : <LoanDepositLiens applicationId={persistedAppId} detail={loadedDetail} recoveryScope={recoveryScope} readOnly={readBackRequired} />
          ) : null}

          {!independent && activeSection === "guarantor" ? (
            <LoanGuarantorSection
              principalAmount={numericRequestedAmount}
              otherBorrowerIds={appMode === "group" ? groupMembers.map((member) => member.customerId) : []}
              applicationId={persistedAppId}
              branchId={branchId ? Number(branchId) : null}
              isGuarantorRequired={selectedScheme?.guarantorRequirementKnown ? selectedScheme.isGuarantorReqd : null}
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

          {!independent && activeSection === "mortgage" ? (
            <LoanMortgageSection
              applicationId={persistedAppId}
              isMortgageRequired={selectedScheme?.mortgageRequirementKnown ? selectedScheme.isMortgageReqd : null}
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

          {!independent && activeSection === "projects" ? (<>
            {projectRequirement === true ? <Alert tone="info">{t("releaseUpdate.purposePolicy")}</Alert> : null}
            <LoanProjectsSection
              memberId={primaryMember?.memberId ?? null}
              calculatedForecast
              applicationId={persistedAppId}
              persistedProject={persistedProject}
              canApproveProject={canApproveProject}
              onProjectRefreshed={setPersistedProject}
              onApprovalBusyChange={setSavingChild}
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
                      project_address: d.memberLocId ? undefined : d.projectAddress.trim() || undefined,
                      ...projectExtraFields(d),
                      total_project_cost: d.totalProjectCost
                        ? Number(d.totalProjectCost)
                        : undefined,
                      applicant_contribution: d.applicantContribution
                        ? Number(d.applicantContribution)
                        : undefined,
                      other_funding: d.otherFunding ? Number(d.otherFunding) : undefined,
                      proposed_loan_amount: d.proposedLoanAmount
                        ? Number(d.proposedLoanAmount)
                        : undefined,
                      ...projectIncomePayload(d, persistedProject),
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
          </>) : null}
        </div>

        {/* RIGHT COLUMN (4 Cols): Quotation, Household Assessment & Disbursement */}
        <aside className="min-w-0 self-start space-y-4 lg:sticky lg:top-4 lg:col-span-4 xl:col-span-3">
          <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface p-1" role="group" aria-label={t("sidePanel.label")}>
            {(["quotation", ...(appMode === "individual" ? ["household"] : []), ...(!independent ? ["disbursement"] : [])] as ("quotation" | "household" | "disbursement")[]).map((panel) => <button key={panel} type="button" aria-pressed={displayedSidePanel === panel} onClick={() => setSidePanel(panel)} className={`flex-1 rounded-lg px-2 py-2 text-xs font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${displayedSidePanel === panel ? "bg-surface-muted text-foreground" : "text-muted hover:bg-surface-muted"}`}>{t(`sidePanel.${panel}`)}</button>)}
          </div>
          <div hidden={displayedSidePanel !== "quotation"}>
          {appMode === "individual" ? (
              <LoanRepaymentSummary
                quotation={individualQuotation}
                error={[previewError, ...quoteGeneralErrors].filter(Boolean).join(" ") || null}
                onRetry={retryQuote}
                loading={previewLoading}
              />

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
                    {groupSummaryTotals && groupSummaryTotals.validQuotedMembers === groupSummaryTotals.participatingMembers && groupSummaryTotals.participatingMembers > 0 ? money(groupSummaryTotals.totalEstimatedInterest) : "—"}
                  </dd>
                </div>
                <div className="flex justify-between py-1.5">
                  <dt className="text-muted">{t("groupSummarySidebar.repayment")}</dt>
                  <dd className="font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                    {groupSummaryTotals && groupSummaryTotals.validQuotedMembers === groupSummaryTotals.participatingMembers && groupSummaryTotals.participatingMembers > 0 ? money(groupSummaryTotals.totalRepaymentAmount) : "—"}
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
          </div>
          {appMode === "individual" ? <div hidden={displayedSidePanel !== "household"}>
            {persistedAppId && loadedDetail?.household === undefined ? <Alert tone="warning">{t("householdContract.unavailable")}</Alert> : null}
            <LoanHouseholdFields fields={householdFields} enabled={householdEnabled} hasSaved={loadedDetail?.household != null} disabled={Boolean(persistedAppId && loadedDetail?.household === undefined)} error={householdError} onEnabledChange={(value) => { setHouseholdEnabled(value); setHouseholdError(null); setDirty(true); }} onChange={(value) => { setHouseholdFields(value); setHouseholdError(null); setDirty(true); }} />
          </div> : null}
          <div hidden={displayedSidePanel !== "disbursement"}>
          {!independent ? <Alert tone="info">{t("releaseUpdate.destination")}</Alert> : null}
          {!independent ? <LoanDisbursementSection
            isGroupMode={appMode === "group"}
            destinationOnly={appMode === "individual"}
            memberId={
              appMode === "individual" ? (primaryMember?.memberId ?? null) : null
            }
            registeredBank={registeredBank}
            draft={disbursement}
            paymentModes={appMode === "individual" ? [
              ...(!loadedDetail?.bank_account_no && !loadedDetail?.sb_account_id && !loadedDetail?.beneficiary_name ? [{ code: 0, label: t("liens.noDestination") }] : []),
              { code: 3, label: t("liens.bankDestination") },
              { code: 4, label: t("liens.savingsDestination") },
            ] : paymentModes}
            sbAccounts={sbAccounts}
            sbLoading={sbLoading}
            sbError={sbError}
            sbUnverified={sbUnverified}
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
          /> : null}
          </div>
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
          {mode === "create" && !persistedAppId ? <>
            {draftKey && draftAvailable.legacy ? <Button type="button" variant="secondary" size="sm" disabled={saving || draftBusy || recoveryChecking} onClick={() => void restoreDraft(draftKey)}>{tEntry("restorePrevious")}</Button> : null}
            {draftKey && draftAvailable.individual ? <Button type="button" variant="secondary" size="sm" disabled={saving || draftBusy || recoveryChecking} onClick={() => void restoreDraft(`${draftKey}:individual`)}>{tEntry("restoreIndividual")}</Button> : null}
            {draftKey && draftAvailable.group ? <Button type="button" variant="secondary" size="sm" disabled={saving || draftBusy || recoveryChecking} onClick={() => void restoreDraft(`${draftKey}:group`)}>{tEntry("restoreGroup")}</Button> : null}
            <Button type="button" variant="secondary" size="sm" icon={Save} disabled={saving || draftBusy || recoveryChecking || !draftKey} loading={draftBusy} onClick={saveDraft}>{t("draft.save")}</Button>
          </> : null}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            disabled={saving}
            onClick={handleRequestBack}
          >
            {t("footer.cancel")}
          </Button>

          {!independent && currentStepIdx > 0 ? (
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

          {!independent && currentStepIdx < SECTION_ORDER.length - 1 ? (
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

          {!independent ? <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={Eye}
            disabled={saving}
            onClick={() => setReviewOpen(true)}
          >
            {t("footer.review")}
          </Button> : null}

          <Button
            type="button"
            className="!bg-brand hover:!bg-brand-ink"
            icon={persistedAppId ? Save : CheckCircle2}
            loading={saving}
            disabled={saving || draftBusy || submissionUncertain || readBackRequired || (mode === "create" && !persistedAppId && (!entryOptions || entryModeBlocked)) || (independent && memberBatchCapability !== "enabled")}
            onClick={independent ? () => {
              setSubmitError(null);
              if (!validateBasicAndPayment()) return;
              if (groupSummaryTotals?.validQuotedMembers !== groupMembers.length) {
                showToast(tQuote("required"), "error");
                return;
              }
              setReviewOpen(true);
            } : handlePersist}
          >
            {mode === "edit" || persistedAppId
              ? t("footer.saveApplication")
              : independent ? tDrawer("reviewBatch") : t("footer.submitApplication")}
          </Button>
        </div>
      </div>

      {/* Group Member Drawer */}
      <LoanGroupMemberDrawer
        key={`${selectedGroup?.groupId ?? "none"}-${branchId}-${memberDrawerGeneration}-${memberDrawerState.mode}-${memberDrawerState.targetCustomerId ?? "new"}`}
        open={memberDrawerState.open}
        mode={memberDrawerState.mode}
        groupId={selectedGroup?.groupId ?? null}
        applicationDate={applicationDate}
        scheme={selectedScheme}
        schemes={schemes}
        schemeSlabs={schemeSlabs}
        groupTenure={groupDefaultTenure}
        purposeId={purposeId ? Number(purposeId) : null}
        branchId={branchId}
        groupDisbursement={disbursement}
        memberTermsMode={independent}
        purposes={purposesState.items}
        relationshipOptions={relationshipOptions}
        submissionErrors={memberDrawerState.targetCustomerId != null ? batchErrors[memberDrawerState.targetCustomerId] ?? [] : []}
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
        onNavigateHeader={(field) => {
          setDirty(true);
          setMemberDrawerState((prev) => ({ ...prev, open: false }));
          setTimeout(() => {
            const container = document.getElementById(`loan-group-${field}`);
            const details = container?.closest("details");
            if (details) details.open = true;
            (container?.querySelector<HTMLElement>("input:not([disabled]),button:not([disabled])") ?? container)?.focus();
          }, 0);
        }}
        onSaveMember={(savedMember) => {
          setSubmitError(null);
          setBatchErrors((prev) => { const next = { ...prev }; delete next[savedMember.customerId]; return next; });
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
          setMemberDrawerGeneration((value) => value + 1);
        }}
      />

      {/* Final Review Modal */}
      <LoanApplicationReview
        open={reviewOpen}
        ecsMode={ecsMode}
        tentativeVisitDate={tentativeVisitDate}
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
        applicationFee={appMode === "individual" && !persistedAppId ? {
          key: individualQuoteKey, choice: applicationFeeChoice, onChange: setApplicationFeeChoice,
          branchId: Number(branchId) || undefined,
        } : undefined}
        household={household}
        householdEnabled={householdEnabled}
        householdFields={householdFields}
        disbursement={disbursement}
        paymentModeLabel={paymentModeLabel}
        memberTermsMode={independent}
        memberErrors={batchErrors}
        groupMembers={independent ? groupMembers.map((member) => {
          const terms = memberQuoteTerms(member, selectedScheme, schemeSlabs, applicationDate, `${branchId}:${selectedGroup?.groupId ?? ""}`, groupDefaultTenure, Number(purposeId) || null, true);
          return { ...member, memberScheme: terms.scheme ?? undefined, tenure: terms.tenure, quotation: terms.quotation };
        }) : groupMembers}
        chargesCount={persistedCharges.length + pendingCharges.length}
        depositLienCount={appMode === "individual" ? (loadedDetail?.deposit_freezes ?? []).filter(isActiveDepositLien).length + pendingDepositLiens.length : undefined}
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
        submitError={submitError}
        onEditMember={(id) => { setReviewOpen(false); setActiveSection("basic"); setMemberDrawerState({ open: true, mode: "edit", targetCustomerId: id }); }}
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
