"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Info, Search, UserCheck } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Form";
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
  type DisbursementDraft,
  type GroupMemberDraft,
  type HouseholdDraft,
} from "../schemas/loan-application.schema";
import {
  calculateLoanQuotation,
  computeMemberLoanHistorySummary,
  resolveApplicableSlab,
} from "../utils/loan-calculations";
import { LoanHouseholdAssessment } from "./LoanHouseholdAssessment";
import { LoanPreviousHistory } from "./LoanPreviousHistory";
import { LoanRepaymentSummary } from "./LoanRepaymentSummary";

const ROSTER_PER_PAGE = 25;

export function LoanGroupMemberDrawer({
  open,
  mode,
  groupId,
  applicationDate,
  scheme,
  schemeSlabs,
  groupTenure,
  groupDisbursement,
  existingMemberIds,
  initialMember,
  onClose,
  onSaveMember,
}: {
  open: boolean;
  mode: "add" | "edit" | "view";
  groupId: number | null;
  applicationDate: string;
  scheme: LoanSchemeSetup | null;
  schemeSlabs: LoanSchemeSlab[];
  groupTenure: number;
  groupDisbursement: DisbursementDraft;
  existingMemberIds: number[];
  initialMember: GroupMemberDraft | null;
  onClose: () => void;
  onSaveMember: (member: GroupMemberDraft) => void;
}) {
  const t = useTranslations("los.applications.workspace.groupMemberDrawer");
  const tReq = useTranslations("los.applications.workspace.requirement");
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
  const [historyFetchState, setHistoryFetchState] = useState<{
    code: string;
    data: Member360 | null;
    error: string | null;
  } | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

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
  const slabResolution = useMemo(() => {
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

  const memberQuotation = useMemo(() => {
    if (!scheme || !slabResolution.slab || numericAmount <= 0 || groupTenure <= 0) {
      return null;
    }
    return calculateLoanQuotation({
      principal: numericAmount,
      roiPercent: slabResolution.slab.roi,
      tenure: groupTenure,
      scheme,
      slab: slabResolution.slab,
      applicationDate,
    });
  }, [scheme, slabResolution.slab, numericAmount, groupTenure, applicationDate]);

  const historySummary = useMemo(
    () => (member360 ? computeMemberLoanHistorySummary(member360) : null),
    [member360],
  );

  const money = (v: number) =>
    format.number(v, {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    });

  const handleSave = () => {
    if (!selectedRosterMember) {
      setFormError(t("errors.memberRequired"));
      return;
    }
    if (!loanPurpose.trim()) {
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
      groupTenure > slabResolution.slab.maxDuration
    ) {
      setFormError(
        t("errors.tenureExceedsSlab", {
          max: slabResolution.slab.maxDuration,
        }),
      );
      return;
    }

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
      loanPurpose: loanPurpose.trim(),
      requestedAmount: String(numericAmount),
      household,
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
      onClose={onClose}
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
            <Button type="button" variant="secondary" onClick={onClose}>
              {t(mode === "view" ? "close" : "cancel")}
            </Button>
            {mode !== "view" ? (
              <Button
                type="button"
                icon={UserCheck}
                disabled={
                  !selectedRosterMember ||
                  slabResolution.status !== "resolved" ||
                  numericAmount <= 0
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
                          onClick={() => {
                            setSelectedRosterMember(m);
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

            {/* Purpose & Requested Amount */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField
                label={t("loanPurpose")}
                required
                disabled={mode === "view"}
                value={loanPurpose}
                placeholder={t("loanPurposePlaceholder")}
                onChange={setLoanPurpose}
              />
              <TextField
                label={tReq("requestedAmount")}
                required
                disabled={mode === "view"}
                value={requestedAmount}
                restrict="decimal"
                placeholder={tReq("amountPlaceholder")}
                onChange={setRequestedAmount}
              />
            </div>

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
                  groupTenure > slabResolution.slab.maxDuration ? (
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
            <Alert tone="info">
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
            </Alert>

            {/* Previous Loan Info */}
            {selectedRosterMember ? (
              <LoanPreviousHistory
                summary={historySummary}
                loading={historyLoading}
                error={historyError}
              />
            ) : null}
          </div>

          {/* RIGHT COLUMN: Household Assessment & Quotation */}
          <div className="space-y-4 lg:col-span-6">
            <LoanHouseholdAssessment
              draft={household}
              onChange={setHousehold}
              proposedMonthlyInstallment={
                memberQuotation?.monthlyEquivalentInstallment ?? 0
              }
              internalMonthlyObligation={0}
              persistMode="group_member"
            />

            <LoanRepaymentSummary
              quotation={memberQuotation}
              titleOverride={t("memberQuotationTitle")}
            />
          </div>
        </div>
      </div>
    </Modal>
  );
}
