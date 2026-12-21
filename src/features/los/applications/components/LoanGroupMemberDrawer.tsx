"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ChevronLeft, ChevronRight, Info, Search, UserCheck } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField, TextAreaField } from "@/components/ui/Form";
import { Input } from "@/components/ui/Input";
import { Modal } from "@/components/ui/Modal";
import { useDebouncedValue } from "@/hooks";
import type { LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";
import type { LoanSchemeSlab } from "@/features/master/loan-roi-slabs/types/loan-roi-slabs.types";
import { fetchMemberships } from "@/features/onboarding/group-member-mapping/services/member-group-client";
import type { GroupMembership } from "@/features/onboarding/group-member-mapping/types/member-group.types";
import { fetchMember360 } from "@/features/onboarding/member-360/services/member-360-client";
import type { Member360 } from "@/features/onboarding/member-360/types/member-360.types";
import {
  emptyHouseholdDraft,
  emptyDisbursementDraft,
  validateDisbursementDraft,
  type DisbursementDraft,
  type GroupMemberDraft,
  type HouseholdDraft,
} from "../schemas/loan-application.schema";
import {
  computeMemberLoanHistorySummary,
  resolveApplicableSlab,
  maskAccountNumber,
} from "../utils/loan-calculations";
import { LoanHouseholdAssessment } from "./LoanHouseholdAssessment";
import { LoanHouseholdFields } from "./LoanHouseholdFields";
import { emptyHouseholdFields, parseHouseholdFields, type HouseholdFields } from "../utils/loan-household";
import { LoanPreviousHistory } from "./LoanPreviousHistory";
import { LoanRepaymentSummary } from "./LoanRepaymentSummary";
import { useLoanQuotation } from "../hooks/useLoanQuotation";
import { useLoanApplicableSlab } from "../hooks/useLoanApplicableSlab";
import { LoanTenureField } from "./LoanTenureField";
import { LoanDisbursementSection } from "./LoanDisbursementSection";
import { useLoanDisbursement } from "../hooks/useLoanDisbursement";
import { usePreviousLoanAccounts } from "../hooks/usePreviousLoanAccounts";
import { fetchMemberById } from "@/features/onboarding/member-registration/services/member-client";
import type { Member } from "@/features/onboarding/member-registration/types/member.types";
import type { LoanPurpose } from "@/features/master/loan-purposes/types/loan-purposes.types";
import { fetchBorrowerLookup } from "../../services/los-client";
import { findBorrowerEligibility } from "../utils/borrower-eligibility";
import type { LoanBorrowerLookupItem } from "../../types/los.types";
import type { ApplOption } from "@/features/master/appl-options";
import { emptyProjectDraft, projectDetailsValid, projectFundingExceedsCost, type ProjectFormDraft } from "./LoanProjectsSection";
import type { PendingGuarantorDraft } from "./LoanGuarantorSection";
import type { PendingMortgageDraft } from "./LoanMortgageSection";
import type { DraftDepositLien } from "./LoanQueuedDepositLiens";

const LoanJointHolderSection = dynamic(() => import("./LoanJointHolderSection").then((m) => m.LoanJointHolderSection));
const LoanGuarantorSection = dynamic(() => import("./LoanGuarantorSection").then((m) => m.LoanGuarantorSection));
const LoanMortgageSection = dynamic(() => import("./LoanMortgageSection").then((m) => m.LoanMortgageSection));
const LoanProjectsSection = dynamic(() => import("./LoanProjectsSection").then((m) => m.LoanProjectsSection));
const LoanQueuedDepositLiens = dynamic(() => import("./LoanQueuedDepositLiens").then((m) => m.LoanQueuedDepositLiens));

const ROSTER_PER_PAGE = 25;

export function LoanGroupMemberDrawer({
  open,
  mode,
  groupId,
  applicationDate,
  scheme,
  schemes,
  schemeSlabs,
  groupTenure,
  purposeId,
  branchId,
  groupDisbursement,
  memberTermsMode, purposes, submissionErrors, relationshipOptions,
  existingMemberIds,
  initialMember,
  onClose,
  onNavigateHeader,
  onSaveMember,
}: {
  open: boolean;
  mode: "add" | "edit" | "view";
  groupId: number | null;
  applicationDate: string;
  scheme: LoanSchemeSetup | null;
  schemes: LoanSchemeSetup[];
  schemeSlabs: LoanSchemeSlab[];
  groupTenure: number;
  purposeId: number | null;
  branchId: string;
  groupDisbursement: DisbursementDraft;
  memberTermsMode: boolean;
  purposes: LoanPurpose[];
  relationshipOptions: ApplOption[];
  submissionErrors: string[];
  existingMemberIds: number[];
  initialMember: GroupMemberDraft | null;
  onClose: () => void;
  onNavigateHeader: (field: "scheme" | "date" | "purpose" | "tenure") => void;
  onSaveMember: (member: GroupMemberDraft) => void;
}) {
  const t = useTranslations("los.applications.workspace.groupMemberDrawer");
  const tBorrower = useTranslations("los.applications.workspace.borrower");
  const tRelease = useTranslations("los.applications.workspace.releaseUpdate");
  const rosterErrorId = useId();
  const tReq = useTranslations("los.applications.workspace.requirement");
  const tSections = useTranslations("los.applications.workspace.sections");
  const format = useFormatter();

  const [rosterSearch, setRosterSearch] = useState("");
  const debouncedRosterSearch = useDebouncedValue(rosterSearch, 250);
  const [rosterPage, setRosterPage] = useState(1);
  const [rosterFetchState, setRosterFetchState] = useState<{
    key: string;
    items: GroupMembership[];
    meta: { total: number; page: number; lastPage: number; hasMore: boolean };
    error: string | null;
  } | null>(null);

  const [selectedRosterMember, setSelectedRosterMember] =
    useState<GroupMembership | null>(() =>
      initialMember
        ? {
            memGroupId: 0,
            memberId: initialMember.customerId,
            memberCode: initialMember.memberCode,
            memberRefCode: null,
            memberName: initialMember.memberName,
            genderCd: 0,
            genderDesc: "",
            mobileNo: initialMember.mobileNo ?? "",
            memberStatusCd: 1,
            memberStatusDesc: "Active",
            kycCount: initialMember.kycCount,
            kycVerifiedCount: initialMember.kycVerifiedCount,
            kycPendingCount: Math.max(
              0,
              initialMember.kycCount - initialMember.kycVerifiedCount,
            ),
            groupId: groupId ?? 0,
            groupCode: "",
            groupRefCode: null,
            groupName: "",
            groupTypeCd: 0,
            groupTypeDesc: "",
            groupStatusCd: 1,
            groupStatusDesc: "",
            groupKycCount: 0,
            groupKycVerifiedCount: 0,
            groupKycPendingCount: 0,
            branchId: initialMember.branchId ?? 0,
            branchName: initialMember.branchName ?? "",
            centerId: initialMember.centerId,
            centerName: initialMember.centerName,
            foId: null,
            foName: null,
            memberRole: "Member",
            joinDate: null,
            exitDate: null,
            exitReason: null,
            branchCode: null,
            foCode: null,
            createdBy: null,
            createdByName: null,
            createdAt: null,
            updatedBy: null,
            updatedAt: null,
            isActive: true,
          }
        : null,
    );
  const [loanPurpose, setLoanPurpose] = useState(
    () => initialMember?.loanPurpose ?? "",
  );
  const [requestedAmount, setRequestedAmount] = useState(
    () => initialMember?.requestedAmount ?? "",
  );
  const [household, setHousehold] = useState<HouseholdDraft>(() =>
    initialMember?.household ? initialMember.household : emptyHouseholdDraft(),
  );
  const [householdFields, setHouseholdFields] = useState<HouseholdFields>(() => initialMember?.householdFields ?? emptyHouseholdFields());
  const [householdEnabled, setHouseholdEnabled] = useState(initialMember?.householdEnabled === true);
  const [householdError, setHouseholdError] = useState<string | null>(null);
  const tHousehold = useTranslations("los.applications.workspace.householdContract");
  const [memberPurpose, setMemberPurpose] = useState(initialMember?.purposeId ? String(initialMember.purposeId) : purposeId ? String(purposeId) : "");
  const [memberTenure, setMemberTenure] = useState(initialMember?.tenure ? String(initialMember.tenure) : "");
  const [destination, setDestination] = useState<DisbursementDraft>(() => initialMember?.disbursement ?? emptyDisbursementDraft());
  const [previousAccountId, setPreviousAccountId] = useState(initialMember?.previousAccountId ? String(initialMember.previousAccountId) : "");
  const [previousOutstanding, setPreviousOutstanding] = useState<number | null>(initialMember?.previousOutstanding ?? null);
  const [memberRemarks, setMemberRemarks] = useState(initialMember?.remarks ?? "");
  const [memberSchemeId, setMemberSchemeId] = useState(() => String(initialMember?.memberScheme?.id ?? scheme?.id ?? ""));
  const [jointHolders, setJointHolders] = useState<(Member | null)[]>(initialMember?.jointHolders ?? []);
  const [guarantors, setGuarantors] = useState<PendingGuarantorDraft[]>(initialMember?.guarantors ?? []);
  const [mortgages, setMortgages] = useState<PendingMortgageDraft[]>(initialMember?.mortgages ?? []);
  const [project, setProject] = useState<ProjectFormDraft>(() => initialMember?.project ?? emptyProjectDraft());
  const [depositLiens, setDepositLiens] = useState<DraftDepositLien[]>(initialMember?.depositLiens ?? []);
  const childDrafts = useRef(new Map<number, { schemeId: string; joints: (Member | null)[]; guarantors: PendingGuarantorDraft[]; mortgages: PendingMortgageDraft[]; project: ProjectFormDraft; liens: DraftDepositLien[] }>());
  const memberDrafts = useRef(new Map<number, { purpose:string; amount:string; tenure:string; destination:DisbursementDraft; household:HouseholdDraft; householdFields:HouseholdFields; householdEnabled:boolean; previousId:string; previousOutstanding:number | null; remarks:string; legacyPurpose:string }>());
  const [paymentErrors, setPaymentErrors] = useState<Record<string, string>>({});
  const [bankMember, setBankMember] = useState<Member | null>(null);
  const selectedId = open && memberTermsMode ? selectedRosterMember?.memberId ?? null : null;
  const previousAccounts = usePreviousLoanAccounts(selectedId);
  useEffect(() => {
    if (!selectedId) return;
    const controller = new AbortController();
    fetchMemberById(selectedId, controller.signal).then((member) => {
      if (controller.signal.aborted || !member || member.memberId !== selectedId) return;
      setBankMember(member);
      // Do not replace values typed while the member profile was loading.
      setDestination((prev) => {
        if (Number(prev.paymentModeCd) !== 3 || prev.beneficiaryName || prev.bankName || prev.bankAccountNo || prev.ifscCode) return prev;
        return { ...prev, beneficiaryName: member.memberName || "", bankName: member.bankName || "", bankBranch: member.bankBranch || "", bankAccountNo: member.bankAccountNo || "", confirmAccountNo: member.bankAccountNo || "", ifscCode: (member.ifscCode || "").toUpperCase(), autofilledFromMember: Boolean(member.bankAccountNo || member.ifscCode) };
      });
    }).catch(() => { if (!controller.signal.aborted) setBankMember(null); });
    return () => controller.abort();
  }, [selectedId]);
  const registeredBank = useMemo(() => bankMember && bankMember.memberId === selectedId ? { beneficiaryName: bankMember.memberName || "", bankName: bankMember.bankName || "", bankBranch: bankMember.bankBranch || "", bankAccountNo: bankMember.bankAccountNo || "", ifscCode: bankMember.ifscCode || "" } : null, [bankMember, selectedId]);
  const payment = useLoanDisbursement({ memberId: selectedId, isGroupMode: !memberTermsMode, registeredBank, draft: destination, onChangeDraft: setDestination });
  const [historyFetchState, setHistoryFetchState] = useState<{
    code: string;
    data: Member360 | null;
    error: string | null;
  } | null>(null);
  const [eligibilityAttempt, setEligibilityAttempt] = useState(0);
  const [eligibilityResult, setEligibilityResult] = useState<{ key: string; item: LoanBorrowerLookupItem | null } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [rosterSelectionError, setRosterSelectionError] = useState<string | null>(null);

  // Load paginated searchable roster ONLY (no manual ID fallback)
  const rosterKey =
    open && mode === "add" && groupId
      ? `${groupId}:${debouncedRosterSearch.trim()}:${rosterPage}`
      : "";

  useEffect(() => {
    if (!rosterKey || !groupId) return;
    const controller = new AbortController();

    fetchMemberships(
      {
        groupId,
        isActive: true,
        keyword: debouncedRosterSearch.trim() || undefined,
        page: rosterPage,
        perPage: ROSTER_PER_PAGE,
      },
      controller.signal,
    )
      .then((res) => {
        if (controller.signal.aborted) return;
        setRosterFetchState({
          key: rosterKey,
          items: res.items,
          meta: {
            total: res.meta.total,
            page: res.meta.page,
            lastPage: res.meta.lastPage,
            hasMore: res.meta.hasMore,
          },
          error: null,
        });
      })
      .catch((err: unknown) => {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setRosterFetchState({
          key: rosterKey,
          items: [],
          meta: { total: 0, page: 1, lastPage: 1, hasMore: false },
          error: err instanceof Error ? err.message : t("rosterLoadError"),
        });
      });

    return () => controller.abort();
  }, [rosterKey, groupId, debouncedRosterSearch, rosterPage, t]);

  const rosterLoading = Boolean(rosterKey && rosterFetchState?.key !== rosterKey);
  const rosterItems =
    rosterKey && rosterFetchState?.key === rosterKey ? rosterFetchState.items : [];
  const rosterMeta =
    rosterKey && rosterFetchState?.key === rosterKey
      ? rosterFetchState.meta
      : { total: 0, page: 1, lastPage: 1, hasMore: false };
  const rosterError =
    rosterKey && rosterFetchState?.key === rosterKey ? rosterFetchState.error : null;

  // Fetch Member 360 previous loan history when member is selected
  const historyCode =
    open && selectedRosterMember?.memberCode != null
      ? String(selectedRosterMember.memberCode)
      : "";
  const eligibilityRef = selectedRosterMember?.memberRefCode ?? "";
  const eligibilityName = selectedRosterMember?.memberName ?? "";
  const eligibilityMobile = selectedRosterMember?.mobileNo ?? "";
  const eligibilityBranch = selectedRosterMember?.branchId ?? null;
  const eligibilityKey = JSON.stringify([selectedId, groupId, eligibilityRef, eligibilityName, eligibilityMobile, eligibilityBranch, eligibilityAttempt]);
  const currentEligibility = eligibilityResult?.key === eligibilityKey ? eligibilityResult : null;
  const eligibilityItem = currentEligibility?.item ?? null;
  const eligibleBorrower = Boolean(eligibilityItem && eligibilityItem.kyc_verified === true && !(eligibilityItem.overdue_amount > 0) && !eligibilityItem.pending_application_no);

  useEffect(() => {
    if (!selectedId || !groupId) return;
    const controller = new AbortController();
    findBorrowerEligibility({ memberId: selectedId, refCode: eligibilityRef, memberName: eligibilityName, mobileNo: eligibilityMobile, branchId: eligibilityBranch, groupId }, fetchBorrowerLookup, controller.signal).then((result) => {
      if (!controller.signal.aborted) setEligibilityResult({ key: eligibilityKey, item: result.item });
    }).catch(() => {
      if (!controller.signal.aborted) setEligibilityResult({ key: eligibilityKey, item: null });
    });
    return () => controller.abort();
  }, [selectedId, eligibilityRef, eligibilityName, eligibilityMobile, eligibilityBranch, groupId, eligibilityKey]);

  useEffect(() => {
    if (!historyCode) return;
    const controller = new AbortController();

    fetchMember360(historyCode, 0, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setHistoryFetchState({ code: historyCode, data, error: null });
        }
      })
      .catch((err: unknown) => {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        setHistoryFetchState({
          code: historyCode,
          data: null,
          error: t("historyLoadWarning"),
        });
      });

    return () => controller.abort();
  }, [historyCode, t]);

  const historyLoading = Boolean(
    historyCode && historyFetchState?.code !== historyCode,
  );
  const member360 =
    historyCode && historyFetchState?.code === historyCode
      ? historyFetchState.data
      : null;
  const historyError =
    historyCode && historyFetchState?.code === historyCode
      ? historyFetchState.error
      : null;

  const numericAmount = Number(requestedAmount) || 0;
  const effectiveScheme = memberTermsMode ? schemes.find((item) => String(item.id) === memberSchemeId && item.isActive) ?? null : scheme;
  const memberSlabState = useLoanApplicableSlab({ schemeId: open && memberTermsMode ? effectiveScheme?.id ?? null : null, amount: numericAmount, applicationDate });
  const sharedSlabResolution = useMemo(() => {
    if (!scheme || numericAmount <= 0) {
      return { status: "idle" as const, slab: null, matchingSlabs: [] };
    }
    return resolveApplicableSlab(
      schemeSlabs,
      scheme.id,
      numericAmount,
      applicationDate,
    );
  }, [scheme, schemeSlabs, numericAmount, applicationDate]);
  const slabResolution = memberTermsMode ? memberSlabState.resolution : sharedSlabResolution;

  const chosenTenure = memberTermsMode ? Number(memberTenure || slabResolution.slab?.maxDuration || 0) : groupTenure;
  const chosenPurpose = memberTermsMode ? Number(memberPurpose) || null : purposeId;
  const { quotation: memberQuotation, quoteKey, previewLoading, previewError, fieldErrors: quoteFieldErrors, generalErrors: quoteGeneralErrors, retry } = useLoanQuotation({
    applicationId: null, principal: numericAmount, tenure: chosenTenure, scheme: effectiveScheme,
    slab: slabResolution.slab, applicationDate, memberId: open ? selectedRosterMember?.memberId : null,
    purposeId: chosenPurpose, scope: `${branchId}:${groupId ?? ""}`,
  });

  const historySummary = useMemo(
    () => (member360 ? computeMemberLoanHistorySummary(member360, { backendLoanCycle: eligibleBorrower ? eligibilityItem?.loan_cycle ?? null : null }) : null),
    [member360, eligibleBorrower, eligibilityItem],
  );

  const money = (v: number) =>
    format.number(v, {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    });

  const handleSave = () => {
    if (!selectedRosterMember) {
      setRosterSelectionError(t("errors.memberRequired"));
      return;
    }
    if (memberTermsMode && chosenPurpose != null && !purposes.some((p) => p.id === chosenPurpose && p.isActive)) {
      setFormError(t("errors.purposeRequired"));
      return;
    }
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setFormError(t("errors.amountRequired"));
      return;
    }
    if (slabResolution.status !== "resolved" || !slabResolution.slab) {
      setFormError(t("errors.validSlabRequired"));
      return;
    }
    if (
      slabResolution.slab.maxDuration != null &&
      chosenTenure > slabResolution.slab.maxDuration
    ) {
      setFormError(
        t("errors.tenureExceedsSlab", {
          max: slabResolution.slab.maxDuration,
        }),
      );
      return;
    }

    if (memberTermsMode) {
      const holderIds = [selectedRosterMember.memberId, ...jointHolders.flatMap((member) => member ? [member.memberId] : [])];
      if (new Set(holderIds).size !== holderIds.length || jointHolders.some((member) => member && !member.isActive) || depositLiens.some((row) => !holderIds.includes(row.memberId))) { setFormError(t("memberTermsInvalid")); return; }
      if (guarantors.some((item) => item.docPath.trim()) || mortgages.some((item) => item.marketValue == null || item.marketValue <= 0) || (project.projectName.trim() && (!projectDetailsValid(project) || projectFundingExceedsCost(project)))) { setFormError(t("memberTermsInvalid")); return; }
      if (householdEnabled) {
        try { parseHouseholdFields(householdFields); setHouseholdError(null); }
        catch { setHouseholdError(tHousehold("invalid")); setFormError(tHousehold("invalid")); return; }
      }
      if (!eligibleBorrower) { setFormError(t("borrowerNotVerified")); return; }
      const previous = previousAccounts.items.find((account) => String(account.loanAccountId) === previousAccountId);
      if (previousAccountId && (!previous || previous.reportedPrincipalOutstanding !== previousOutstanding)) { setFormError(t("previousInvalid")); return; }
      const errors = validateDisbursementDraft(destination, { requireSbAccountSelection: true, destinationOnly: true });
      if (Number(destination.paymentModeCd) === 4 && !payment.sbAccounts.some((a) => String(a.accountId) === destination.sbAccountId)) errors.sbAccountId = "sbRequired";
      setPaymentErrors(errors);
      if (Object.keys(errors).length || !memberQuotation || !Number.isInteger(chosenTenure) || chosenTenure <= 0) {
        setFormError(t("memberTermsInvalid"));
        return;
      }
    }
    setEligibilityResult(null);
    onSaveMember({
      customerId: selectedRosterMember.memberId,
      memberCode: String(selectedRosterMember.memberCode ?? selectedRosterMember.memberId),
      memberName: selectedRosterMember.memberName,
      mobileNo: selectedRosterMember.mobileNo || null,
      branchId: selectedRosterMember.branchId || null,
      branchName: selectedRosterMember.branchName || null,
      centerId: selectedRosterMember.centerId ?? null,
      centerName: selectedRosterMember.centerName ?? null,
      kycVerifiedCount: selectedRosterMember.kycVerifiedCount,
      kycCount: selectedRosterMember.kycCount,
      loanPurpose: memberTermsMode ? purposes.find((p) => p.id === chosenPurpose)?.purposeName ?? "" : loanPurpose.trim(),
      ...(memberTermsMode && effectiveScheme ? { memberScheme: effectiveScheme, memberSlabs: memberSlabState.slabs, purposeId: chosenPurpose ?? undefined, tenure: chosenTenure, disbursement: destination, previousAccountId: previousAccountId ? Number(previousAccountId) : null, previousOutstanding, remarks: memberRemarks.trim(), jointHolders, guarantors, mortgages, project, depositLiens } : {}),
      requestedAmount: String(numericAmount),
      household,
      ...(memberTermsMode ? { householdEnabled, householdFields } : {}),
      quotation: memberQuotation,
      quoteKey,
    });
    onClose();
  };

  const title =
    mode === "edit"
      ? t("editTitle")
      : mode === "view"
        ? t("viewTitle")
        : t("addTitle");

  return (
    <Modal
      open={open}
      onClose={() => { setEligibilityResult(null); onClose(); }}
      title={title}
      size="xl"
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-muted">
            {memberQuotation
              ? t("footerSummary", {
                  inst: money(memberQuotation.installmentAmount),
                  freq: memberQuotation.frequency.label,
                })
              : ""}
          </span>
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={() => { setEligibilityResult(null); onClose(); }}>
              {t(mode === "view" ? "close" : "cancel")}
            </Button>
            {mode !== "view" ? (
              <Button
                type="button"
                icon={UserCheck}
                disabled={
                  !selectedRosterMember ||
                  slabResolution.status !== "resolved" ||
                  numericAmount <= 0 || (memberTermsMode && !memberQuotation)
                }
                onClick={handleSave}
              >
                {t(mode === "edit" ? "updateMember" : "addToDraft")}
              </Button>
            ) : null}
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {formError ? <Alert tone="error">{formError}</Alert> : null}
        {submissionErrors.length ? <Alert tone="error">{submissionErrors.join(" ")}</Alert> : null}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* LEFT COLUMN: Roster Selection, Terms, Slab, History */}
          <div className="space-y-4 lg:col-span-6">
            {/* Group Roster Picker (Add Mode) */}
            {mode === "add" ? (
              <div className="space-y-2.5 rounded-xl border border-border bg-surface-muted/30 p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    {t("rosterHeading")}
                  </span>
                  <span className="text-[11px] text-muted">
                    {t("rosterCount", { total: rosterMeta.total })}
                  </span>
                </div>

                <div className="relative">
                  <Search
                    className="pointer-events-none absolute start-2.5 top-2.5 h-3.5 w-3.5 text-muted"
                    aria-hidden="true"
                  />
                  <Input
                    type="text"
                    aria-label={t("rosterSearchPlaceholder")}
                    aria-invalid={Boolean(quoteFieldErrors.primaryMember || rosterSelectionError)}
                    aria-describedby={quoteFieldErrors.primaryMember || rosterSelectionError ? rosterErrorId : undefined}
                    value={rosterSearch}
                    placeholder={t("rosterSearchPlaceholder")}
                    className="ps-8"
                    onChange={(e) => {
                      setRosterSearch(e.target.value);
                      setRosterPage(1);
                    }}
                  />
                </div>

                {rosterError ? <Alert tone="error">{rosterError}</Alert> : null}

                <div className="max-h-52 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-surface">
                  {rosterLoading ? (
                    <div className="p-4 text-center text-xs text-muted">
                      {t("rosterLoading")}
                    </div>
                  ) : rosterItems.length === 0 ? (
                    <div className="p-4 text-center text-xs text-muted">
                      {t("rosterEmpty")}
                    </div>
                  ) : (
                    rosterItems.map((m) => {
                      const alreadyAdded = existingMemberIds.includes(m.memberId);
                      const kycOk = m.kycVerifiedCount > 0;
                      const isSelected =
                        selectedRosterMember?.memberId === m.memberId;
                      const eligible = m.isActive && m.memberStatusCd === 1 && !alreadyAdded;

                      return (
                        <button
                          key={m.memGroupId || m.memberId}
                          type="button"
                          disabled={!eligible}
                          aria-describedby={isSelected && (quoteFieldErrors.primaryMember || rosterSelectionError) ? rosterErrorId : undefined}
                          onClick={() => {
                            if (selectedRosterMember?.memberId !== m.memberId) {
                              setEligibilityResult(null);
                              if (selectedRosterMember) memberDrafts.current.set(selectedRosterMember.memberId, { purpose:memberPurpose, amount:requestedAmount, tenure:memberTenure, destination, household, householdFields, householdEnabled, previousId:previousAccountId, previousOutstanding, remarks:memberRemarks, legacyPurpose:loanPurpose });
                              if (selectedRosterMember) childDrafts.current.set(selectedRosterMember.memberId, { schemeId: memberSchemeId, joints: jointHolders, guarantors, mortgages, project, liens: depositLiens });
                              const existing = memberDrafts.current.get(m.memberId);
                              const children = childDrafts.current.get(m.memberId);
                              setMemberSchemeId(children?.schemeId ?? String(scheme?.id ?? "")); setJointHolders(children?.joints ?? []); setGuarantors(children?.guarantors ?? []); setMortgages(children?.mortgages ?? []); setProject(children?.project ?? emptyProjectDraft()); setDepositLiens(children?.liens ?? []);
                              setMemberPurpose(existing?.purpose ?? (purposeId ? String(purposeId) : "")); setRequestedAmount(existing?.amount ?? ""); setMemberTenure(existing?.tenure ?? ""); setLoanPurpose(existing?.legacyPurpose ?? "");
                              setDestination(existing?.destination ?? emptyDisbursementDraft());
                              setBankMember(null);
                              setHousehold(existing?.household ?? emptyHouseholdDraft());
                              setHouseholdFields(existing?.householdFields ?? emptyHouseholdFields()); setHouseholdEnabled(existing?.householdEnabled ?? false); setHouseholdError(null);
                              setPaymentErrors({});
                              setPreviousAccountId(existing?.previousId ?? ""); setPreviousOutstanding(existing?.previousOutstanding ?? null); setMemberRemarks(existing?.remarks ?? "");
                            }
                            setSelectedRosterMember(m);
                            setRosterSelectionError(null);
                            setFormError(null);
                          }}
                          className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-start text-xs transition-colors ${
                            isSelected
                              ? "bg-teal-50 dark:bg-teal-950/40"
                              : eligible
                                ? "hover:bg-surface-muted"
                                : "cursor-not-allowed opacity-55"
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">
                              {m.memberName}
                            </p>
                            <p className="font-mono text-[11px] text-muted">
                              {m.memberCode}
                              {m.mobileNo ? ` · ${m.mobileNo}` : ""}
                            </p>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <Badge tone={kycOk ? "success" : "warning"}>
                              {kycOk ? t("kycOk") : t("kycPending")}
                            </Badge>
                            {alreadyAdded ? (
                              <Badge tone="neutral">{t("alreadyInGroup")}</Badge>
                            ) : null}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                {/* Pagination Footer */}
                {rosterMeta.lastPage > 1 ? (
                  <div className="flex items-center justify-between text-[11px] text-muted">
                    <span>
                      {t("pageIndicator", {
                        page: rosterMeta.page,
                        lastPage: rosterMeta.lastPage,
                      })}
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={ChevronLeft}
                        disabled={rosterPage <= 1 || rosterLoading}
                        onClick={() => setRosterPage((p) => Math.max(1, p - 1))}
                      >
                        {t("prevPage")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={ChevronRight}
                        disabled={
                          rosterPage >= rosterMeta.lastPage || rosterLoading
                        }
                        onClick={() => setRosterPage((p) => p + 1)}
                      >
                        {t("nextPage")}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Selected Member Summary Banner */}
            {selectedRosterMember ? (
              <div className="rounded-xl border border-border bg-surface p-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-semibold text-foreground">
                      {selectedRosterMember.memberName}
                    </p>
                    <p className="font-mono text-[11px] text-muted">
                      {selectedRosterMember.memberCode}
                      {selectedRosterMember.mobileNo
                        ? ` · ${selectedRosterMember.mobileNo}`
                        : ""}
                    </p>
                  </div>
                  <Badge
                    tone={
                      selectedRosterMember.kycVerifiedCount > 0
                        ? "success"
                        : "warning"
                    }
                  >
                    {selectedRosterMember.kycVerifiedCount > 0
                      ? t("kycOk")
                      : t("kycPending")}
                  </Badge>
                </div>
              </div>
            ) : null}
            {memberTermsMode && selectedId && mode !== "view" ? (
              !currentEligibility ? <Alert tone="info">{t("eligibilityChecking")}</Alert> :
              !eligibilityItem ? <Alert tone="warning"><p>{tBorrower("eligibilityUnavailable")}</p><Button type="button" size="sm" variant="secondary" onClick={() => { setFormError(null); setEligibilityAttempt((value) => value + 1); }}>{tBorrower("retryEligibility")}</Button></Alert> :
              <div className="space-y-2">
                {!eligibilityItem.kyc_verified ? <Alert tone="warning">{tBorrower("ineligibleWarning")}</Alert> : null}
                {eligibilityItem.overdue_amount > 0 ? <Alert tone="warning">{tBorrower("eligibilityOverdue", { amount: money(eligibilityItem.overdue_amount) })}</Alert> : null}
                {eligibilityItem.pending_application_no ? <Alert tone="warning">{t("eligibilityPending", { reference: eligibilityItem.pending_application_no })}</Alert> : null}
              </div>
            ) : null}
            {quoteFieldErrors.primaryMember || rosterSelectionError ? <div id={rosterErrorId}><Alert tone="error">{quoteFieldErrors.primaryMember || rosterSelectionError}</Alert></div> : null}

            {/* Purpose & Requested Amount */}
            {memberTermsMode ? <SelectField label={tReq("scheme")} required disabled={mode === "view"} value={memberSchemeId} options={schemes.filter((item) => item.isActive).map((item) => ({ value: String(item.id), label: `${item.schemeCode} · ${item.schemeName}` }))} onChange={setMemberSchemeId} /> : null}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {memberTermsMode ? <SelectField label={tReq("purpose")} disabled={mode === "view"} value={memberPurpose} options={purposes.filter((p) => p.isActive).map((p) => ({ value: String(p.id), label: p.purposeName }))} error={quoteFieldErrors.purposeId} onChange={setMemberPurpose} /> : <TextField
                label={t("loanPurpose")}
                disabled={mode === "view"}
                value={loanPurpose}
                placeholder={t("loanPurposePlaceholder")}
                onChange={setLoanPurpose}
              />}
              <TextField
                label={tReq("requestedAmount")}
                required
                disabled={mode === "view"}
                value={requestedAmount}
                restrict="decimal"
                placeholder={tReq("amountPlaceholder")}
                error={quoteFieldErrors.requestedAmount}
                onChange={setRequestedAmount}
              />
            </div>

            {memberTermsMode ? <LoanTenureField value={memberTenure || (slabResolution.slab?.maxDuration ? String(slabResolution.slab.maxDuration) : "")} onChange={setMemberTenure} scheme={effectiveScheme} slab={slabResolution.slab} disabled={mode === "view"} formatMoney={money} error={[quoteFieldErrors.tenure, quoteFieldErrors.repayDuration].filter(Boolean).join(" ")} /> : null}
            {/* Applicable ROI Slab Feedback */}
            {numericAmount > 0 ? (
              slabResolution.status === "resolved" && slabResolution.slab ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-950 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
                  {tReq("slabMatched", {
                    roi: slabResolution.slab.roi,
                    min: money(slabResolution.slab.minAmount),
                    max: money(slabResolution.slab.maxAmount),
                  })}
                  {slabResolution.slab.maxDuration != null &&
                  chosenTenure > slabResolution.slab.maxDuration ? (
                    <p className="mt-1 font-semibold text-red-700 dark:text-red-300">
                      {t("errors.tenureExceedsSlab", {
                        max: slabResolution.slab.maxDuration,
                      })}
                    </p>
                  ) : null}
                </div>
              ) : (
                <Alert tone="error">
                  {slabResolution.status === "ambiguous"
                    ? tReq("slabAmbiguousDesc", {
                        count: slabResolution.matchingSlabs.length,
                      })
                    : tReq("slabMissingDesc")}
                </Alert>
              )
            ) : null}

            {/* Group Header Contract Notice */}
            {!memberTermsMode ? <Alert tone="info">
              <div className="flex items-start gap-2 text-xs">
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>
                  {t("headerTermsNote", {
                    tenure: groupTenure,
                    schedule: scheme?.repayScheduleDesc || "—",
                    mode: groupDisbursement.paymentModeCd,
                  })}
                </span>
              </div>
            </Alert> : null}
            {([{ field: "scheme" as const, label: tReq("scheme"), message: quoteFieldErrors.schemeId }, { field: "date" as const, label: tReq("applicationDate"), message: quoteFieldErrors.applicationDate }, { field: "purpose" as const, label: tReq("purpose"), message: quoteFieldErrors.purposeId }, { field: "tenure" as const, label: t("headerTermsNote", { tenure: groupTenure, schedule: scheme?.repayScheduleDesc || "—", mode: groupDisbursement.paymentModeCd }), message: [quoteFieldErrors.tenure, quoteFieldErrors.repayDuration].filter(Boolean).join(" ") }]).filter((item) => item.message && (!memberTermsMode || item.field === "scheme" || item.field === "date")).map((item) => (
              <Alert key={item.field} tone="error"><strong>{item.label}: </strong>{item.message} <button type="button" className="underline font-semibold" onClick={() => onNavigateHeader(item.field)}>{t("goToHeader")}</button></Alert>
            ))}

            {/* Previous Loan Info */}
            {selectedRosterMember ? (
              <LoanPreviousHistory
                summary={historySummary}
                loading={historyLoading}
                error={historyError}
              />
            ) : null}
            {memberTermsMode && selectedRosterMember ? <div className="space-y-3 rounded-xl border border-border bg-surface p-3">
              <SelectField label={t("previousAccount")} value={previousAccountId} disabled={mode === "view" || previousAccounts.loading} options={[{ value:"", label:t("previousNone") }, ...previousAccounts.items.map((account) => ({ value:String(account.loanAccountId), label:`${account.refAccountNo || account.loanAccountNo} · ${money(account.reportedPrincipalOutstanding!)}` }))]} onChange={(value) => { const account = previousAccounts.items.find((item) => String(item.loanAccountId) === value); setPreviousAccountId(value); setPreviousOutstanding(account?.reportedPrincipalOutstanding ?? null); }} />
              <p className="text-xs text-muted">{tRelease("previousOutstanding")}</p>
              {previousAccounts.error ? <Alert tone="warning">{t("previousUnavailable")}</Alert> : null}
              {previousAccountId ? <p className="text-xs text-muted">{t("previousOutstanding")}: {previousOutstanding == null ? "—" : money(previousOutstanding)}</p> : null}
              <TextAreaField label={t("memberRemarks")} value={memberRemarks} maxLength={500} disabled={mode === "view"} onChange={setMemberRemarks} />
            </div> : null}
          </div>

          {/* RIGHT COLUMN: Household Assessment & Quotation */}
          <div className="space-y-4 lg:col-span-6">
            {memberTermsMode && selectedRosterMember && mode !== "view" ? <><Alert tone="info">{tRelease("destination")}</Alert><LoanDisbursementSection isGroupMode={false} memberId={selectedId} registeredBank={registeredBank} draft={destination} paymentModes={payment.paymentModes} sbAccounts={payment.sbAccounts} sbLoading={payment.sbLoading} sbError={payment.sbError} sbUnverified={payment.sbUnverified} errors={paymentErrors} onSelectMode={payment.handleModeChange} onChangeDraft={setDestination} onResetBankDetails={payment.applyRegisteredBankDetails} /></> : null}
            {memberTermsMode && mode === "view" ? <div className="rounded-xl border border-border bg-surface p-3 text-sm">
              <p className="font-semibold">{payment.paymentModes.find((item) => String(item.code) === destination.paymentModeCd)?.label ?? "—"}</p>
              {Number(destination.paymentModeCd) === 3 ? <p className="text-muted">{destination.beneficiaryName} · {destination.bankName} · {maskAccountNumber(destination.bankAccountNo)} · {destination.ifscCode}</p> : Number(destination.paymentModeCd) === 4 ? <p className="text-muted">#{destination.sbAccountId}</p> : null}
            </div> : null}
            {memberTermsMode ? <LoanHouseholdFields fields={householdFields} enabled={householdEnabled} disabled={mode === "view" || !selectedRosterMember} error={householdError} onEnabledChange={(value) => { setHouseholdEnabled(value); setHouseholdError(null); }} onChange={(value) => { setHouseholdFields(value); setHouseholdError(null); }} /> : <LoanHouseholdAssessment
              draft={household}
              onChange={setHousehold}
              proposedMonthlyInstallment={
                memberQuotation?.monthlyEquivalentInstallment ?? null
              }
              internalMonthlyObligation={0}
              persistMode="group_member"
            />}

            <LoanRepaymentSummary
              quotation={memberQuotation}
              loading={previewLoading}
              error={[previewError, ...quoteGeneralErrors].filter(Boolean).join(" ") || null}
              onRetry={retry}
              titleOverride={t("memberQuotationTitle")}
            />
          </div>
        </div>
        {memberTermsMode && selectedRosterMember ? <div className="space-y-3" inert={mode === "view"}>
          <LoanJointHolderSection branchId={Number(branchId) || null} primaryMember={bankMember?.memberId === selectedRosterMember.memberId ? bankMember : null} jointHolders={jointHolders} onAddSlot={() => setJointHolders((items) => [...items, null])} onSelectJoint={(index, member) => setJointHolders((items) => items.map((item, position) => position === index ? member : item))} onRemoveJoint={(index) => setJointHolders((items) => items.filter((_, position) => position !== index))} />
          <details className="rounded-xl border border-border bg-surface p-3"><summary className="cursor-pointer text-sm font-semibold">{t("memberChildrenGuarantors")}{effectiveScheme?.guarantorRequirementKnown ? ` · ${tSections(effectiveScheme.isGuarantorReqd ? "required" : "optional")}` : ""}</summary><div className="mt-3" inert={mode === "view"}><LoanGuarantorSection allowDocumentPath={false} applicationId={null} branchId={Number(branchId) || null} isGuarantorRequired={effectiveScheme?.isGuarantorReqd ?? null} primaryMemberId={selectedRosterMember.memberId} joint1Id={jointHolders[0]?.memberId ?? null} joint2Id={jointHolders[1]?.memberId ?? null} principalAmount={numericAmount} relationshipOptions={relationshipOptions} persistedGuarantors={[]} pendingGuarantors={guarantors} onAddPendingGuarantor={(item) => setGuarantors((items) => items.length < 20 ? [...items, item] : items)} onRemovePendingGuarantor={(id) => setGuarantors((items) => items.filter((item) => item.localId !== id))} onAddPersistedGuarantor={async () => {}} onReleasePersistedGuarantor={async () => {}} savingChild={false} /></div></details>
          <details className="rounded-xl border border-border bg-surface p-3"><summary className="cursor-pointer text-sm font-semibold">{t("memberChildrenMortgages")}{effectiveScheme?.mortgageRequirementKnown ? ` · ${tSections(effectiveScheme.isMortgageReqd ? "required" : "optional")}` : ""}</summary><div className="mt-3" inert={mode === "view"}><LoanMortgageSection requirePositiveMarketValue applicationId={null} isMortgageRequired={effectiveScheme?.isMortgageReqd ?? null} principalAmount={numericAmount} persistedMortgages={[]} pendingMortgages={mortgages} onAddPendingMortgage={(item) => setMortgages((items) => items.length < 20 ? [...items, item] : items)} onRemovePendingMortgage={(id) => setMortgages((items) => items.filter((item) => item.localId !== id))} onAddPersistedMortgage={async () => {}} onReleasePersistedMortgage={async () => {}} savingChild={false} /></div></details>
          <details className="rounded-xl border border-border bg-surface p-3"><summary className="cursor-pointer text-sm font-semibold">{t("memberChildrenProject")}{purposes.find((purpose) => purpose.id === chosenPurpose)?.projectRequired != null ? ` · ${tSections(purposes.find((purpose) => purpose.id === chosenPurpose)?.projectRequired ? "required" : "optional")}` : ""}</summary><div className="mt-3 space-y-3" inert={mode === "view"}>{purposes.find((purpose) => purpose.id === chosenPurpose)?.projectRequired === true ? <Alert tone="info">{tRelease("purposePolicy")}</Alert> : null}<LoanProjectsSection applicationId={null} persistedProject={null} draft={project} onChangeDraft={setProject} onSavePersistedProject={async () => {}} savingChild={false} /></div></details>
          <details className="rounded-xl border border-border bg-surface p-3" open={submissionErrors.some((error) => error.startsWith("deposit_freezes.")) || undefined}><summary className="cursor-pointer text-sm font-semibold">{t("memberChildrenLiens")}</summary><div className="mt-3" inert={mode === "view"}><LoanQueuedDepositLiens borrowers={[{ memberId: selectedRosterMember.memberId, memberName: selectedRosterMember.memberName }, ...jointHolders.flatMap((member) => member ? [{ memberId: member.memberId, memberName: member.memberName }] : [])]} branchId={Number(branchId) || null} rows={depositLiens} onChange={setDepositLiens} disabled={mode === "view"} submissionErrors={submissionErrors} /></div></details>
        </div> : null}
      </div>
    </Modal>
  );
}
