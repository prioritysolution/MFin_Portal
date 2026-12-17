"use client";

import { CheckCircle2, Send } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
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
  computeHouseholdSummary,
  maskAccountNumber,
  type LoanQuotationResult,
} from "../utils/loan-calculations";
import { PAY_MODE_BANK_TRANSFER, PAY_MODE_SB_ACCOUNT } from "../../los-disbursement.constants";

export function LoanApplicationReview({
  open,
  onClose,
  mode,
  appMode,
  applicationDate,
  primaryMember,
  jointHolders,
  selectedGroup,
  scheme,
  requestedAmount,
  tenure,
  quotation,
  household,
  disbursement,
  paymentModeLabel,
  groupMembers,
  chargesCount,
  guarantorsCount,
  mortgagesCount,
  hasProject,
  saving,
  onConfirmSubmit,
}: {
  open: boolean;
  onClose: () => void;
  mode: "create" | "edit";
  appMode: LoanApplicationMode;
  applicationDate: string;
  primaryMember: Member | null;
  jointHolders: (Member | null)[];
  selectedGroup: Group | null;
  scheme: LoanSchemeSetup | null;
  requestedAmount: number;
  tenure: number;
  quotation: LoanQuotationResult | null;
  household: HouseholdDraft;
  disbursement: DisbursementDraft;
  paymentModeLabel: string;
  groupMembers: GroupMemberDraft[];
  chargesCount: number;
  guarantorsCount: number;
  mortgagesCount: number;
  hasProject: boolean;
  saving: boolean;
  onConfirmSubmit: () => Promise<void>;
}) {
  const t = useTranslations("los.applications.workspace.review");
  const format = useFormatter();

  const money = (v: number | null | undefined) =>
    v == null
      ? "—"
      : format.number(v, {
          style: "currency",
          currency: "INR",
          maximumFractionDigits: 2,
        });

  const hhSummary = computeHouseholdSummary(
    household,
    quotation?.monthlyEquivalentInstallment ?? 0,
  );
  const validJoints = jointHolders.filter((m): m is Member => Boolean(m));

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("title")}
      size="lg"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="secondary" disabled={saving} onClick={onClose}>
            {t("backToEdit")}
          </Button>
          <Button
            type="button"
            icon={Send}
            loading={saving}
            disabled={saving}
            onClick={onConfirmSubmit}
          >
            {mode === "edit" ? t("confirmUpdate") : t("confirmSubmit")}
          </Button>
        </div>
      }
    >
      <div className="space-y-4 text-xs">
        <Alert tone="info">{t("roleNotice")}</Alert>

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
              {t("applicationDate")}: {applicationDate}
            </p>
          </div>

          <div className="rounded-lg border border-border bg-surface-muted/40 p-3 space-y-1">
            <p className="font-semibold text-foreground">{t("termsHeading")}</p>
            <p>
              {scheme?.schemeName || "—"} ·{" "}
              <span className="font-semibold tabular-nums">
                {money(requestedAmount)}
              </span>
            </p>
            <p className="text-muted">
              {t("tenureAndInstallment", {
                tenure,
                freq: quotation?.frequency.label || scheme?.repayScheduleDesc || "—",
                inst: quotation ? money(quotation.installmentAmount) : "—",
              })}
            </p>
          </div>

          <div className="rounded-lg border border-border bg-surface-muted/40 p-3 space-y-1">
            <p className="font-semibold text-foreground">{t("disbursementHeading")}</p>
            <p>{paymentModeLabel || `#${disbursement.paymentModeCd}`}</p>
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
          </div>

          <div className="rounded-lg border border-border bg-surface-muted/40 p-3 space-y-1">
            <p className="font-semibold text-foreground">{t("householdAndChildren")}</p>
            {appMode === "individual" ? (
              <p className="text-muted">
                {t("householdLine", {
                  income: money(hhSummary.monthlyIncome),
                  remaining: money(hhSummary.remainingDisposableIncome),
                })}
              </p>
            ) : (
              <p className="text-muted">{t("groupHouseholdEvaluated")}</p>
            )}
            <div className="mt-1 flex flex-wrap gap-1.5">
              <Badge tone="neutral">{t("chargesBadge", { count: chargesCount })}</Badge>
              <Badge tone="neutral">{t("guarantorsBadge", { count: guarantorsCount })}</Badge>
              <Badge tone="neutral">{t("mortgagesBadge", { count: mortgagesCount })}</Badge>
              <Badge tone={hasProject ? "success" : "neutral"}>
                {hasProject ? t("projectAttached") : t("projectNone")}
              </Badge>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-2.5 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
          <span>{t("readyConfirmMessage")}</span>
        </div>
      </div>
    </Modal>
  );
}
