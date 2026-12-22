"use client";

import { CheckCircle2, Send } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatDateDMY } from "@/lib/date-format";
import type { LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";
import type { Member } from "@/features/onboarding/member-registration/types/member.types";
import type { Group } from "@/features/onboarding/group-management/types/group.types";
import type {
  DisbursementDraft,
  GroupMemberDraft,
  HouseholdDraft,
  LoanApplicationMode,
} from "../schemas/loan-application.schema";
import {
  maskAccountNumber,
  type LoanQuotationResult,
} from "../utils/loan-calculations";
import { householdKeys, type HouseholdFields } from "../utils/loan-household";
import { PAY_MODE_BANK_TRANSFER, PAY_MODE_SB_ACCOUNT } from "../../los-disbursement.constants";
import { LoanFeePayment } from "../../components/LoanFeePayment";
import { feePaymentInput, quotedFeeKey, type LoanFeeChoice } from "../../utils/loan-fees";

export function LoanApplicationReview({
  open,
  onClose,
  mode,
  appMode,
  applicationDate,
  ecsMode = false,
  tentativeVisitDate = "",
  primaryMember,
  jointHolders,
  selectedGroup,
  scheme,
  requestedAmount,
  tenure,
  quotation,
  applicationFee,
  householdEnabled = false,
  householdFields,
  disbursement,
  paymentModeLabel,
  memberTermsMode,
  memberErrors,
  groupMembers,
  chargesCount,
  depositLienCount,
  guarantorsCount,
  mortgagesCount,
  hasProject,
  saving,
  onConfirmSubmit,
  onEditMember,
  submitError,
}: {
  open: boolean;
  onClose: () => void;
  mode: "create" | "edit";
  appMode: LoanApplicationMode;
  applicationDate: string;
  ecsMode?: boolean;
  tentativeVisitDate?: string;
  primaryMember: Member | null;
  jointHolders: (Member | null)[];
  selectedGroup: Group | null;
  scheme: LoanSchemeSetup | null;
  requestedAmount: number;
  tenure: number;
  quotation: LoanQuotationResult | null;
  applicationFee?: { key: string; choice: LoanFeeChoice | null; onChange: (value: LoanFeeChoice | null) => void; branchId?: number };
  household: HouseholdDraft;
  householdEnabled?: boolean;
  householdFields?: HouseholdFields;
  disbursement: DisbursementDraft;
  paymentModeLabel: string;
  memberTermsMode: boolean;
  memberErrors: Record<number, string[]>;
  groupMembers: GroupMemberDraft[];
  chargesCount: number;
  depositLienCount?: number;
  guarantorsCount: number;
  mortgagesCount: number;
  hasProject: boolean;
  saving: boolean;
  onConfirmSubmit: () => Promise<void>;
  onEditMember?: (memberId: number) => void;
  submitError?: string | null;
}) {
  const t = useTranslations("los.applications.workspace.review");
  const tLiens = useTranslations("los.applications.workspace.liens");
  const tRelease = useTranslations("los.applications.workspace.releaseUpdate");
  const tBatch = useTranslations("los.applications.workspace.memberBatch");
  const tHousehold = useTranslations("los.applications.workspace.householdContract");
  const tFees = useTranslations("loanFees");
  const tVisit = useTranslations("loanVisitPreferences");
  const format = useFormatter();

  const money = (v: number | null | undefined) =>
    v == null
      ? "—"
      : format.number(v, {
          style: "currency",
          currency: "INR",
          maximumFractionDigits: 2,
        });

  const validJoints = jointHolders.filter((m): m is Member => Boolean(m));
  const applicationDue = quotation?.serverDetails?.application_charges_total ?? 0;
  const feeKey = quotedFeeKey(applicationFee?.key ?? "", applicationDue);
  const paymentMissing = Boolean(applicationFee && applicationDue > 0 && !feePaymentInput(applicationDue, feeKey, applicationFee.choice));
  const memberPaymentMissing = (member: GroupMemberDraft) => {
    const fee = member.quotation?.serverDetails?.application_charges_total ?? 0;
    return fee > 0 && !feePaymentInput(fee, quotedFeeKey(member.quoteKey ?? "", fee), member.applicationFeeChoice);
  };

  return (
    <Modal
      open={open}
      onClose={() => { if (!saving) onClose(); }}
      title={t("title")}
      size="lg"
      confirmOnSave={false}
      confirmOnClose={false}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="secondary" disabled={saving} onClick={onClose}>
            {t("backToEdit")}
          </Button>
          <Button
            type="button"
            icon={Send}
            loading={saving}
            disabled={saving || paymentMissing || (memberTermsMode && groupMembers.some(memberPaymentMissing))}
            onClick={onConfirmSubmit}
          >
            {mode === "edit" ? t("confirmUpdate") : memberTermsMode ? tBatch("submitBatch") : t("confirmSubmit")}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-sm">
        {submitError ? <Alert tone="error"><span className="whitespace-pre-line">{submitError}</span></Alert> : null}
        <Alert tone="info">{t("roleNotice")}</Alert>
        {applicationFee && applicationDue > 0 ? <LoanFeePayment key={feeKey} stage="application"
          amount={applicationDue} memberId={primaryMember?.memberId} branchId={applicationFee.branchId}
          quoteKey={feeKey} choice={applicationFee.choice} onChange={applicationFee.onChange} disabled={saving} /> : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="rounded-lg border border-border bg-surface-muted/40 p-3 space-y-1">
            <p className="font-semibold text-foreground">{t("applicantHeading")}</p>
            {appMode === "individual" ? (
              <>
                <p>
                  {primaryMember?.memberName || "—"}{" "}
                  <span className="font-mono text-muted">
                    ({primaryMember?.memberCode || "—"})
                  </span>
                </p>
                {validJoints.length > 0 ? (
                  <p className="text-muted">
                    {t("jointCount", { count: validJoints.length })}:{" "}
                    {validJoints.map((j) => j.memberName).join(", ")}
                  </p>
                ) : null}
              </>
            ) : (
              <>
                <p>
                  {selectedGroup?.groupName || "—"}{" "}
                  <span className="font-mono text-muted">
                    ({selectedGroup?.groupCode || "—"})
                  </span>
                </p>
                <p className="text-muted">
                  {t("groupMembersCount", { count: groupMembers.length })}
                </p>
              </>
            )}
            <p className="text-muted">
              {t("applicationDate")}: {formatDateDMY(applicationDate)}
            </p>
            {appMode === "individual" ? <p className="text-muted">{tVisit("ecs")}: {tVisit(ecsMode ? "on" : "off")}{tentativeVisitDate ? ` · ${tVisit("date")}: ${formatDateDMY(tentativeVisitDate)}` : ""}</p> : null}
          </div>

          <div className="rounded-lg border border-border bg-surface-muted/40 p-3 space-y-1">
            <p className="font-semibold text-foreground">{t("termsHeading")}</p>
            <p>
              {!memberTermsMode ? <>{scheme?.schemeName || "—"} · </> : null}
              <span className="font-semibold tabular-nums">
                {money(requestedAmount)}
              </span>
            </p>
            {!memberTermsMode ? <p className="text-muted">
              {t("tenureAndInstallment", {
                tenure,
                freq: quotation?.frequency.label || scheme?.repayScheduleDesc || "—",
                inst: quotation ? money(quotation.installmentAmount) : "—",
              })}
            </p> : null}
          </div>

          {!memberTermsMode ? <div className="rounded-lg border border-border bg-surface-muted/40 p-3 space-y-1">
            <p className="font-semibold text-foreground">{t("disbursementHeading")}</p>
            {appMode === "individual" ? <p className="text-muted">{tRelease("destination")}</p> : <p>{paymentModeLabel || (disbursement.paymentModeCd ? `#${disbursement.paymentModeCd}` : "—")}</p>}
            {Number(disbursement.paymentModeCd) === PAY_MODE_BANK_TRANSFER ? (
              <p className="font-mono text-muted">
                {disbursement.beneficiaryName} ·{" "}
                {maskAccountNumber(disbursement.bankAccountNo)} ({disbursement.ifscCode})
              </p>
            ) : Number(disbursement.paymentModeCd) === PAY_MODE_SB_ACCOUNT ? (
              <p className="font-mono text-muted">
                SB #{disbursement.sbAccountId || "—"}
              </p>
            ) : null}
          </div> : null}

          {!memberTermsMode ? <div className="rounded-lg border border-border bg-surface-muted/40 p-3 space-y-1">
            <p className="font-semibold text-foreground">{t("householdAndChildren")}</p>
            {appMode === "individual" ? (
              <div className="text-muted">{householdEnabled && householdFields ? householdKeys.filter((key) => householdFields[key]).map((key) => <p key={key}>{tHousehold(key)}: {householdFields[key]}</p>) : tHousehold("notIncluded")}</div>
            ) : (
              <p className="text-muted">{t("groupHouseholdEvaluated")}</p>
            )}
            <div className="mt-1 flex flex-wrap gap-1.5">
              <Badge tone="neutral">{t("chargesBadge", { count: chargesCount })}</Badge>
              {depositLienCount ? <Badge tone="neutral">{tLiens("reviewCount", { count: depositLienCount })}</Badge> : null}
              <Badge tone="neutral">{t("guarantorsBadge", { count: guarantorsCount })}</Badge>
              <Badge tone="neutral">{t("mortgagesBadge", { count: mortgagesCount })}</Badge>
              <Badge tone={hasProject ? "success" : "neutral"}>
                {hasProject ? t("projectAttached") : t("projectNone")}
              </Badge>
            </div>
          </div> : null}
        </div>
        {memberTermsMode ? <>
          {groupMembers.map((member) => <div key={member.customerId} className="rounded-lg border border-border p-3 space-y-1">
            <div className="flex items-start justify-between gap-2"><p className="font-semibold">{member.memberName} · {member.memberScheme?.schemeName ?? scheme?.schemeName ?? "—"} · {money(Number(member.requestedAmount))}</p>{onEditMember ? <Button type="button" size="sm" variant="secondary" onClick={() => onEditMember(member.customerId)}>{tBatch("editMember")}</Button> : null}</div>
            {member.householdEnabled && member.householdFields ? <div className="text-muted">{householdKeys.filter((key) => member.householdFields?.[key]).map((key) => <p key={key}>{tHousehold(key)}: {member.householdFields?.[key]}</p>)}</div> : null}
            <p className="text-muted">{t("tenureAndInstallment", { tenure: member.tenure ?? 0, freq: member.quotation?.frequency.label ?? "—", inst: money(member.quotation?.installmentAmount) })}</p>
            <p className="text-muted">{tVisit("ecs")}: {tVisit(member.ecsMode ? "on" : "off")}{member.tentativeVisitDate ? ` · ${tVisit("date")}: ${formatDateDMY(member.tentativeVisitDate)}` : ""}</p>
            <p className="text-muted">{tBatch("quotedCharges")}: {money(member.quotation?.serverDetails?.total_charges)} · {t("guarantorsBadge", { count: member.guarantors?.length ?? 0 })} · {tLiens("reviewCount", { count: member.depositLiens?.length ?? 0 })}</p>
            {member.quotation?.serverDetails ? <p className="text-muted">
              {tFees("applicationPayment")} {money(member.quotation.serverDetails.application_charges_total)}
              {(member.quotation.serverDetails.application_charges_total ?? 0) > 0 ? ` · ${memberPaymentMissing(member) ? tFees("paymentRequired") : tFees(member.applicationFeeChoice?.mode === 4 ? "savings" : "cash")}` : ""}
            </p> : null}
            {member.quotation?.serverDetails?.fees.map((fee, index) => <p key={`${fee.charge_id}-${index}`} className="text-muted">{fee.charge_name}: {money(fee.total_charge)}</p>)}
            {memberErrors[member.customerId]?.length ? (
              <ul className="list-disc space-y-1 ps-4 text-red-700 dark:text-red-300">
                {memberErrors[member.customerId].map((error, index) => <li key={index}>{error}</li>)}
              </ul>
            ) : null}
            {member.remarks ? <p>{tBatch("memberRemarks")}: {member.remarks}</p> : null}
          </div>)}
        </> : null}

        {mode === "create" && depositLienCount ? <Alert tone="warning">{tLiens("warning")}</Alert> : null}
        {!memberTermsMode && ((scheme?.isGuarantorReqd && guarantorsCount === 0) || (scheme?.isMortgageReqd && mortgagesCount === 0)) ? <Alert tone="warning">{t("supportingIncomplete")}</Alert> : null}
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>{t("reviewBeforeSave")}</span>
        </div>
      </div>
    </Modal>
  );
}
