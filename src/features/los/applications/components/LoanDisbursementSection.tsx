"use client";

import { useState } from "react";
import {
  Banknote,
  Building2,
  CreditCard,
  Eye,
  EyeOff,
  FileCheck2,
  Landmark,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Form";
import type { DepositAccount } from "@/features/deposits/savings/types/deposit-account.types";
import {
  PAY_MODE_ADJUSTMENT,
  PAY_MODE_BANK_TRANSFER,
  PAY_MODE_CASH,
  PAY_MODE_CHEQUE,
  PAY_MODE_SB_ACCOUNT,
} from "../../los-disbursement.constants";
import type {
  MemberRegisteredBankDetails,
  PaymentModeOption,
} from "../hooks/useLoanDisbursement";
import type { DisbursementDraft } from "../schemas/loan-application.schema";
import { maskAccountNumber } from "../utils/loan-calculations";

function modeIcon(code: number) {
  switch (code) {
    case PAY_MODE_CASH:
      return Banknote;
    case PAY_MODE_BANK_TRANSFER:
      return Building2;
    case PAY_MODE_SB_ACCOUNT:
      return Landmark;
    case PAY_MODE_CHEQUE:
      return CreditCard;
    default:
      return SlidersHorizontal;
  }
}

export function LoanDisbursementSection({
  isGroupMode,
  destinationOnly = false,
  memberInstructions = false,
  memberId,
  registeredBank,
  draft,
  paymentModes,
  sbAccounts,
  sbLoading,
  sbError,
  sbUnverified = false,
  errors,
  onSelectMode,
  onChangeDraft,
  onResetBankDetails,
}: {
  isGroupMode: boolean;
  destinationOnly?: boolean;
  memberInstructions?: boolean;
  memberId: number | null;
  registeredBank: MemberRegisteredBankDetails | null;
  draft: DisbursementDraft;
  paymentModes: PaymentModeOption[];
  sbAccounts: DepositAccount[];
  sbLoading: boolean;
  sbError: string | null;
  sbUnverified?: boolean;
  errors: Record<string, string>;
  onSelectMode: (mode: string) => void;
  onChangeDraft: (updater: (prev: DisbursementDraft) => DisbursementDraft) => void;
  onResetBankDetails: () => void;
}) {
  const t = useTranslations("los.applications.workspace.disbursement");
  const tDestination = useTranslations("los.applications.workspace.liens");
  const tLegacyDisb = useTranslations("los.applications.disbursement");
  const format = useFormatter();
  const [showFullAcct, setShowFullAcct] = useState(false);

  const money = (v: number | null | undefined) =>
    v == null
      ? "—"
      : format.number(v, {
          style: "currency",
          currency: "INR",
          maximumFractionDigits: 2,
        });

  const modeNum = Number(draft.paymentModeCd);
  const hasRegisteredBank = Boolean(
    registeredBank &&
      (registeredBank.bankAccountNo || registeredBank.ifscCode || registeredBank.bankName),
  );

  return (
    <div className="rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)] space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">
          {destinationOnly ? tDestination("destinationTitle") : t("title")}
        </h3>
        {isGroupMode ? (
          <Badge tone="neutral">{t("groupHeaderBadge")}</Badge>
        ) : null}
      </div>

      {/* Mode Pills */}
      {!memberInstructions ? <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1">
        {paymentModes.map((option) => {
          const Icon = modeIcon(option.code);
          const selected = modeNum === option.code;
          return (
            <button
              key={option.code}
              type="button"
              onClick={() => onSelectMode(String(option.code))}
              aria-pressed={selected}
              className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-start text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
                selected
                  ? "border-teal-600 bg-teal-50/75 text-teal-950 dark:border-teal-500 dark:bg-teal-950/40 dark:text-teal-100"
                  : "border-border bg-surface hover:bg-surface-muted"
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Icon
                  className={`h-4 w-4 ${selected ? "text-teal-600" : "text-muted"}`}
                  aria-hidden="true"
                />
                <span>{option.label}</span>
              </span>
              {selected ? <FileCheck2 className="h-3.5 w-3.5 text-teal-600" aria-hidden="true" /> : null}
            </button>
          );
        })}
      </div> : null}

      {errors.paymentModeCd ? (
        <Alert tone="error">{tLegacyDisb(`errors.${errors.paymentModeCd}`)}</Alert>
      ) : null}

      {/* Conditional Mode Fields */}
      <div className="space-y-3 border-t border-border pt-3">
        {!memberInstructions && modeNum === PAY_MODE_CASH ? (
          <>
            <p className="text-xs text-muted">{tLegacyDisb("notes.cash")}</p>
            <TextField
              label={tLegacyDisb("receiverName")}
              value={draft.receiverName}
              placeholder={
                isGroupMode
                  ? tLegacyDisb("receiverGroupPlaceholder")
                  : tLegacyDisb("receiverPlaceholder")
              }
              onChange={(v) =>
                onChangeDraft((prev) => ({ ...prev, receiverName: v }))
              }
            />
          </>
        ) : null}

        {!memberInstructions && modeNum === PAY_MODE_CHEQUE ? (
          <>
            <p className="text-xs text-muted">{tLegacyDisb("notes.cheque")}</p>
            <TextField
              label={tLegacyDisb("payeeName")}
              required={!isGroupMode}
              value={draft.payeeName}
              placeholder={tLegacyDisb("payeePlaceholder")}
              error={
                errors.payeeName
                  ? tLegacyDisb(`errors.${errors.payeeName}`)
                  : undefined
              }
              onChange={(v) =>
                onChangeDraft((prev) => ({ ...prev, payeeName: v }))
              }
            />
          </>
        ) : null}

        {memberInstructions || modeNum === PAY_MODE_BANK_TRANSFER ? (
          <div className="space-y-2.5">
            {!memberInstructions ? <p className="text-xs text-muted">
              {isGroupMode ? t("groupBankNote") : tLegacyDisb("notes.bankTransfer")}
            </p> : null}

            {!isGroupMode && hasRegisteredBank ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-muted/40 px-2.5 py-2 text-[11px]">
                <span className="font-medium text-emerald-700 dark:text-emerald-300">
                  {draft.autofilledFromMember
                    ? t("fetchedFromMemberBadge")
                    : t("modifiedFromMemberBadge")}
                </span>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon={RotateCcw}
                  onClick={onResetBankDetails}
                >
                  {t("resetRegisteredBank")}
                </Button>
              </div>
            ) : null}

            <TextField
              label={tLegacyDisb("beneficiaryName")}
              required={!destinationOnly}
              value={draft.beneficiaryName}
              placeholder={tLegacyDisb("beneficiaryPlaceholder")}
              error={
                errors.beneficiaryName
                  ? tLegacyDisb(`errors.${errors.beneficiaryName}`)
                  : undefined
              }
              onChange={(v) =>
                onChangeDraft((prev) => ({
                  ...prev,
                  beneficiaryName: v,
                  autofilledFromMember: false,
                }))
              }
            />

            {!destinationOnly ? <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <TextField
                label={tLegacyDisb("bankName")}
                value={draft.bankName}
                placeholder={tLegacyDisb("bankNamePlaceholder")}
                onChange={(v) =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    bankName: v,
                    autofilledFromMember: false,
                  }))
                }
              />
              <TextField
                label={t("bankBranch")}
                value={draft.bankBranch}
                onChange={(v) =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    bankBranch: v,
                    autofilledFromMember: false,
                  }))
                }
              />
            </div> : null}

            <div className="space-y-2">
              <div className="flex items-end gap-2">
                <div className="min-w-0 flex-1">
                  <TextField
                    label={tLegacyDisb("accountNo")}
                    required={!destinationOnly || Boolean(draft.ifscCode.trim())}
                    type={showFullAcct ? "text" : "password"}
                    value={draft.bankAccountNo}
                    placeholder={tLegacyDisb("accountNoPlaceholder")}
                    restrict="digits"
                    error={
                      errors.bankAccountNo
                        ? tLegacyDisb(`errors.${errors.bankAccountNo}`)
                        : undefined
                    }
                    onChange={(v) =>
                      onChangeDraft((prev) => ({
                        ...prev,
                        bankAccountNo: v,
                        autofilledFromMember: false,
                      }))
                    }
                  />
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon={showFullAcct ? EyeOff : Eye}
                  aria-label={t(showFullAcct ? "hideAcct" : "showAcct")}
                  onClick={() => setShowFullAcct((s) => !s)}
                />
              </div>

              {draft.bankAccountNo ? (
                <p className="font-mono text-[11px] text-muted">
                  {t("maskedAccountPreview", {
                    masked: maskAccountNumber(draft.bankAccountNo),
                  })}
                </p>
              ) : null}

              <TextField
                label={tLegacyDisb("confirmAccountNo")}
                required={!destinationOnly || Boolean(draft.bankAccountNo.trim())}
                value={draft.confirmAccountNo}
                placeholder={tLegacyDisb("confirmAccountNoPlaceholder")}
                restrict="digits"
                error={
                  errors.confirmAccountNo
                    ? tLegacyDisb(`errors.${errors.confirmAccountNo}`)
                    : undefined
                }
                onChange={(v) =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    confirmAccountNo: v,
                    autofilledFromMember: false,
                  }))
                }
              />

              <TextField
                label={tLegacyDisb("ifsc")}
                required={!destinationOnly || Boolean(draft.bankAccountNo.trim())}
                value={draft.ifscCode}
                placeholder={tLegacyDisb("ifscPlaceholder")}
                hint={tLegacyDisb("ifscHint")}
                error={
                  errors.ifscCode
                    ? tLegacyDisb(`errors.${errors.ifscCode}`)
                    : undefined
                }
                onChange={(v) =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    ifscCode: v.toUpperCase(),
                    autofilledFromMember: false,
                  }))
                }
              />
            </div>
          </div>
        ) : null}

        {(memberInstructions || modeNum === PAY_MODE_SB_ACCOUNT) && sbUnverified ? <Alert tone="warning">{t("savingsUnverified")}</Alert> : null}
        {memberInstructions || modeNum === PAY_MODE_SB_ACCOUNT ? (
          isGroupMode ? (
            <Alert tone="info">{tLegacyDisb("notes.sbGroup")}</Alert>
          ) : !memberId ? (
            <Alert tone="warning">{tLegacyDisb("notes.sbSelectBorrower")}</Alert>
          ) : sbLoading ? (
            <p className="text-xs text-muted">{tLegacyDisb("loadingSbAccounts")}</p>
          ) : sbError ? (
            <Alert tone="error">{sbError}</Alert>
          ) : sbAccounts.length === 0 && !memberInstructions ? (
            <Alert tone="error">{tLegacyDisb("noSbAccount")}</Alert>
          ) : (
            <div className="space-y-2">
              <SelectField
                label={tLegacyDisb("sbAccount")}
                required={!memberInstructions}
                clearable={memberInstructions}
                value={draft.sbAccountId}
                placeholder={tLegacyDisb("sbAccountPlaceholder")}
                error={
                  errors.sbAccountId
                    ? tLegacyDisb(`errors.${errors.sbAccountId}`)
                    : undefined
                }
                options={sbAccounts.map((acct) => ({
                  value: String(acct.accountId),
                  label: memberInstructions ? `${acct.fullAccountNo || `#${acct.accountId}`} · ${acct.schemeName}` : `${acct.fullAccountNo || `#${acct.accountId}`} · ${acct.schemeName} (${acct.statusDesc}) · ${tLegacyDisb("sbBalance", { amount: money(acct.availableBalance ?? acct.currentBalance) })}`,
                }))}
                onChange={(v) =>
                  onChangeDraft((prev) => ({ ...prev, sbAccountId: v }))
                }
              />
              {memberInstructions ? null : sbAccounts.length === 1 ? (
                <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                  {t("singleSbAutoSelected")}
                </p>
              ) : (
                <p className="text-[11px] text-muted">
                  {t("multipleSbPrompt", { count: sbAccounts.length })}
                </p>
              )}
            </div>
          )
        ) : null}

        {!memberInstructions && modeNum === PAY_MODE_ADJUSTMENT ? (
          <div className="space-y-2">
            <p className="text-xs text-muted">{tLegacyDisb("notes.adjustment")}</p>
            <TextField
              label={tLegacyDisb("adjustmentRef")}
              required
              value={draft.adjustmentRef}
              placeholder={tLegacyDisb("adjustmentRefPlaceholder")}
              error={
                errors.adjustmentRef
                  ? tLegacyDisb(`errors.${errors.adjustmentRef}`)
                  : undefined
              }
              onChange={(v) =>
                onChangeDraft((prev) => ({ ...prev, adjustmentRef: v }))
              }
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
