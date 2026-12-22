"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  MapPin,
  Phone,
  ShieldAlert,
  ShieldCheck,
  User,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { MemberSearch } from "@/features/lookups";
import { AsyncSearchField, type SearchResultItem } from "@/components/shared/search";
import { fetchMemberById } from "@/features/onboarding/member-registration/services/member-client";
import type { Member } from "@/features/onboarding/member-registration/types/member.types";
import type { Member360 } from "@/features/onboarding/member-360/types/member-360.types";
import type { LoanBorrowerLookupItem } from "../../types/los.types";
import type { MemberLoanHistorySummary } from "../utils/loan-calculations";
import { fetchBorrowerLookup } from "../../services/los-client";

type BorrowerIdentity = { memberId: number; branchId: number };
const BorrowerPicker = dynamic(() => import("@/components/shared/search/SearchPickerModal").then((module) => module.SearchPickerModal<BorrowerIdentity>), { ssr: false });

export function LoanBorrowerSection({
  mode,
  branchId,
  selectedMember,
  memberDetailLoading,
  member360,
  borrowerEligibilityInfo,
  eligibilityUnavailable,
  onRetryEligibility,
  historySummary,
  excludeIds,
  error,
  onSelectMember,
  onClearMember,
}: {
  mode: "create" | "edit";
  branchId: number | null;
  selectedMember: Member | null;
  memberDetailLoading: boolean;
  member360: Member360 | null;
  borrowerEligibilityInfo: LoanBorrowerLookupItem | null;
  eligibilityUnavailable?: boolean;
  onRetryEligibility?: () => void;
  historySummary: MemberLoanHistorySummary | null;
  excludeIds: number[];
  error?: string;
  onSelectMember: (member: Member) => void;
  onClearMember: () => void;
}) {
  const t = useTranslations("los.applications.workspace.borrower");
  const tRoot = useTranslations("los.applications");
  const format = useFormatter();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [keyword, setKeyword] = useState("");
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const profileRequest = useRef<AbortController | null>(null);
  useEffect(() => () => profileRequest.current?.abort(), [branchId]);

  const searchPage = useCallback(async ({ keyword, page, perPage }: { keyword: string; page: number; perPage: number }, signal: AbortSignal) => {
    const result = await fetchBorrowerLookup({
      keyword: keyword.trim() || undefined,
      branch_id: branchId ?? undefined,
      cust_type_cd: 2,
      eligible_only: true,
      page,
      per_page: perPage,
    }, signal);
    const items: SearchResultItem<BorrowerIdentity>[] = result.items.map((item) => ({
      id: item.member_id, label: item.member_name, code: item.ref_code,
      subtitle: [item.mobile_no, item.branch_name, item.center_name].filter(Boolean).join(" · "), group: item.group_name,
      raw: { memberId: item.member_id, branchId: item.branch_id },
    }));
    return { items, total: result.total, page, perPage, lastPage: Math.max(1, Math.ceil(result.total / perPage)) };
  }, [branchId]);
  const searchItems = useCallback((keyword: string, page: number, signal: AbortSignal) =>
    searchPage({ keyword, page, perPage: 50 }, signal), [searchPage]);

  const selectBorrower = async (item: SearchResultItem<BorrowerIdentity>) => {
    profileRequest.current?.abort();
    const controller = new AbortController();
    profileRequest.current = controller;
    setPickerOpen(false);
    setProfileError(null);
    setProfileLoading(true);
    try {
      const member = await fetchMemberById(item.raw.memberId, controller.signal);
      if (controller.signal.aborted) return;
      if (!member || member.memberId !== item.raw.memberId || member.branchId !== item.raw.branchId) throw new Error("Borrower profile unavailable");
      setKeyword("");
      onSelectMember(member);
    } catch {
      if (!controller.signal.aborted) setProfileError(t("eligibilityUnavailable"));
    } finally {
      if (profileRequest.current === controller) setProfileLoading(false);
    }
  };

  const money = (v: number | null | undefined) =>
    v == null
      ? tRoot("dash")
      : format.number(v, {
          style: "currency",
          currency: "INR",
          maximumFractionDigits: 2,
        });

  const kycVerified = borrowerEligibilityInfo
    ? borrowerEligibilityInfo.kyc_verified === true
    : (selectedMember?.kycVerifiedCount ?? 0) > 0 ||
      (member360?.kyc.some((k) => k.verifyStatus === 1) ?? false);
  const kycCount = selectedMember?.kycCount ?? member360?.kyc.length ?? 0;

  return (
    <div className="space-y-3">
      {mode === "edit" ? <MemberSearch
        label={t("searchLabel")}
        required
        disabled
        value={selectedMember}
        excludeIds={excludeIds}
        filters={branchId ? { branchId } : undefined}
        showBranchFilterInModal={!branchId}
        error={error}
        hint={t("lockedOnEdit")}
        onSelect={onSelectMember}
        onClear={onClearMember}
      /> : <AsyncSearchField<BorrowerIdentity>
        label={t("searchLabel")}
        required
        disabled={profileLoading}
        keyword={selectedMember ? `${selectedMember.memberName} (${selectedMember.refCode || selectedMember.memberCode})` : keyword}
        onKeywordChange={(value) => {
          setKeyword(value);
          if (selectedMember) onClearMember();
        }}
        selectedItem={selectedMember ? { id: selectedMember.memberId, label: selectedMember.memberName, code: selectedMember.refCode, raw: { memberId: selectedMember.memberId, branchId: selectedMember.branchId } } : null}
        excludeIds={excludeIds}
        error={profileError ?? error}
        hint={t("searchHint")}
        searchPage={searchItems}
        searchScopeKey={String(branchId ?? "")}
        allowEmptySearch
        replacePageResults
        onSelect={(item) => void selectBorrower(item)}
        onClear={() => { setProfileError(null); setKeyword(""); onClearMember(); }}
        onOpenPicker={() => setPickerOpen(true)}
      />}
      {pickerOpen ? <BorrowerPicker
        open
        onClose={() => setPickerOpen(false)}
        title={t("searchLabel")}
        subtitle={t("searchHint")}
        excludeIds={excludeIds}
        filterKey={String(branchId ?? "")}
        fetchPage={searchPage}
        autoLoadOnOpen
        perPage={50}
        onSelectSingle={(item) => void selectBorrower(item)}
      /> : null}

      {memberDetailLoading || profileLoading ? (
        <div className="rounded-xl border border-border bg-surface-muted/40 p-3 text-xs text-muted">
          {t("loadingProfile")}
        </div>
      ) : null}
      {selectedMember && eligibilityUnavailable ? (
        <Alert tone="warning">{t("eligibilityUnavailable")} {onRetryEligibility ? <Button type="button" size="sm" variant="secondary" onClick={onRetryEligibility}>{t("retryEligibility")}</Button> : null}</Alert>
      ) : null}

      {selectedMember ? (
        <div className="rounded-xl border border-border bg-surface p-3.5 shadow-[var(--shadow-card)]">
          {/* Compact Card Header */}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              {selectedMember.photoPath ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={selectedMember.photoPath}
                  alt={selectedMember.memberName}
                  className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover"
                />
              ) : (
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-muted">
                  <User className="h-5 w-5" aria-hidden="true" />
                </div>
              )}

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-semibold text-foreground">
                    {selectedMember.memberName}
                  </span>
                  <Badge tone="neutral">{selectedMember.memberCode}</Badge>
                  {selectedMember.refCode ? (
                    <Badge tone="neutral">{selectedMember.refCode}</Badge>
                  ) : null}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                    {[
                      selectedMember.branchName,
                      selectedMember.centerName,
                      selectedMember.groupName,
                    ]
                      .filter(Boolean)
                      .join(" · ") || tRoot("dash")}
                  </span>
                  {selectedMember.mobileNo ? (
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                      {selectedMember.mobileNo}
                    </span>
                  ) : null}
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 text-[11px] text-muted">
                  <span>
                    {t("dobAge")}:{" "}
                    {selectedMember.dateOfBirth
                      ? selectedMember.dateOfBirth.slice(0, 10)
                      : tRoot("dash")}
                    {selectedMember.age != null ? ` (${selectedMember.age} yrs)` : ""}
                  </span>
                  {historySummary ? (
                    <span>
                      {t("cycleAndActive", {
                        cycle: historySummary.loanCycle,
                        active: historySummary.activeLoanCount,
                      })}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={kycVerified ? "success" : "warning"}>
                {kycVerified ? (
                  <span className="inline-flex items-center gap-1">
                    <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    {t("kycVerified", {
                      verified: selectedMember.kycVerifiedCount ?? 1,
                      total: kycCount,
                    })}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                    {t("kycPending")}
                  </span>
                )}
              </Badge>
              <Badge tone={selectedMember.isActive ? "success" : "danger"}>
                {selectedMember.statusDesc ||
                  (selectedMember.isActive ? t("statusActive") : t("statusInactive"))}
              </Badge>
            </div>
          </div>

          {/* Metrics Row: Outstanding, Overdue, Loan Cycle */}
          <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-border pt-2.5 text-xs sm:grid-cols-4">
            <div><dt className="text-[11px] text-muted">{t("registeredIncome")}</dt><dd className="font-semibold tabular-nums text-foreground">{money(selectedMember.monthlyIncome ?? member360?.profile.monthlyIncome)}</dd></div>
            <div>
              <dt className="text-[11px] text-muted">{t("loanCycle")}</dt>
              <dd className="font-semibold text-foreground">
                {historySummary
                  ? historySummary.isFirstLoan
                    ? `${t("cycleShort", { cycle: historySummary.loanCycle })} · ${t("firstLoan")}`
                    : t("cycleShort", { cycle: historySummary.loanCycle })
                  : tRoot("dash")}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted">{t("activeLoans")}</dt>
              <dd className="font-semibold tabular-nums text-foreground">
                {borrowerEligibilityInfo?.active_loan_count ??
                  historySummary?.activeLoanCount ??
                  tRoot("dash")}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted">{t("outstanding")}</dt>
              <dd className="font-semibold tabular-nums text-foreground">
                {money(historySummary?.totalOutstanding)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted">{t("overdue")}</dt>
              <dd
                className={`font-semibold tabular-nums ${
                  (historySummary?.totalOverdue ?? 0) > 0
                    ? "text-red-600 dark:text-red-400"
                    : "text-emerald-700 dark:text-emerald-300"
                }`}
              >
                {money(historySummary?.totalOverdue)}
              </dd>
            </div>
          </dl>

          {/* Pending / KYC Warning from LOS Borrower Lookup */}
          {borrowerEligibilityInfo && borrowerEligibilityInfo.kyc_verified === false ? (
            <div className="mt-2.5">
              <Alert tone="warning">
                {t("ineligibleWarning")}
              </Alert>
            </div>
          ) : null}

          {borrowerEligibilityInfo?.pending_application_no ? (
            <div className="mt-2.5">
              <Alert tone="warning">
                {t("existingPendingAppl", {
                  count: borrowerEligibilityInfo.pending_application_no,
                })}
              </Alert>
            </div>
          ) : null}
          {borrowerEligibilityInfo && borrowerEligibilityInfo.overdue_amount > 0 ? (
            <div className="mt-2.5"><Alert tone="warning">{t("eligibilityOverdue", { amount: money(borrowerEligibilityInfo.overdue_amount) })}</Alert></div>
          ) : null}

          {/* Expandable Registration Details */}
          <div className="mt-3 border-t border-border pt-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              icon={detailsOpen ? ChevronUp : ChevronDown}
              onClick={() => setDetailsOpen((o) => !o)}
              aria-expanded={detailsOpen}
            >
              {detailsOpen ? t("hideDetails") : t("showDetails")}
            </Button>

            {detailsOpen ? (
              <div className="mt-3 space-y-3 rounded-lg border border-border bg-surface-muted/40 p-3 text-xs">
                <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div>
                    <dt className="text-[11px] text-muted">{t("fatherHusband")}</dt>
                    <dd className="font-medium text-foreground">
                      {selectedMember.fatherName ||
                        selectedMember.spouseName ||
                        member360?.profile.fatherName ||
                        member360?.profile.spouseName ||
                        tRoot("dash")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted">{t("genderMarital")}</dt>
                    <dd className="font-medium text-foreground">
                      {[
                        selectedMember.genderDesc || member360?.profile.genderDesc,
                        selectedMember.maritalStatusDesc,
                      ]
                        .filter(Boolean)
                        .join(" · ") || tRoot("dash")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted">{t("alternateMobile")}</dt>
                    <dd className="font-mono font-medium text-foreground">
                      {selectedMember.alternateMobileNo ||
                        member360?.profile.alternateMobileNo ||
                        tRoot("dash")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted">{t("occupation")}</dt>
                    <dd className="font-medium text-foreground">
                      {selectedMember.occupationDetails ||
                        member360?.profile.occupation ||
                        tRoot("dash")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted">{t("qualification")}</dt>
                    <dd className="text-muted italic">{t("qualificationUnavailable")}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] text-muted">{t("panMasked")}</dt>
                    <dd className="font-mono font-medium text-foreground">
                      {member360?.profile.panMasked || selectedMember.panNo || tRoot("dash")}
                    </dd>
                  </div>
                </dl>

                {/* Masked KYC Documents */}
                {member360?.kyc && member360.kyc.length > 0 ? (
                  <div className="border-t border-border pt-2">
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
                      {t("maskedKycTitle")}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {member360.kyc.map((doc) => (
                        <span
                          key={doc.kycId}
                          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-2 py-1 text-[11px]"
                        >
                          <span className="font-medium text-foreground">
                            {doc.docTypeDesc}:
                          </span>
                          <span className="font-mono">{doc.kycNoMasked}</span>
                          <Badge
                            tone={
                              doc.verifyStatus === 1
                                ? "success"
                                : doc.verifyStatus === 2
                                  ? "danger"
                                  : "warning"
                            }
                          >
                            {doc.verifyStatus === 1
                              ? t("verified")
                              : doc.verifyStatus === 2
                                ? t("rejected")
                                : t("pending")}
                          </Badge>
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}

                {/* Addresses */}
                {selectedMember.addresses && selectedMember.addresses.length > 0 ? (
                  <div className="grid grid-cols-1 gap-2 border-t border-border pt-2 sm:grid-cols-2">
                    {selectedMember.addresses.map((addr) => (
                      <div key={addr.memberLocId} className="rounded-md bg-surface p-2">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-foreground">
                            {addr.addTypeDesc || t("addressLabel")}
                          </span>
                          {addr.resiTypeDesc ? (
                            <Badge tone="neutral">{addr.resiTypeDesc}</Badge>
                          ) : null}
                        </div>
                        <p className="mt-1 text-[11px] text-muted">
                          {addr.fullAddress ||
                            [
                              addr.addressLine1,
                              addr.village,
                              addr.districtName,
                              addr.stateName,
                              addr.pinCode,
                            ]
                              .filter(Boolean)
                              .join(", ") ||
                            tRoot("dash")}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : member360?.profile.address ? (
                  <div className="border-t border-border pt-2">
                    <span className="text-[11px] font-semibold text-muted">
                      {t("addressLabel")}:{" "}
                    </span>
                    <span className="text-[11px] text-foreground">
                      {member360.profile.address}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
