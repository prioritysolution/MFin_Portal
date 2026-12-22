"use client";

import { useRef, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { TextField } from "@/components/ui/Form";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import {
  fetchDisbursements,
  isDisbursementClientError,
  submitDisbursementApprove,
} from "../services/disbursement-client";
import type {
  LoanDisbursementAddResult,
  LoanDisbursementRow,
} from "../types/disbursement.types";
import { requiresAnotherDisbursementChecker } from "../utils/checker-restriction";

interface Props {
  disbursement: LoanDisbursementRow | null;
  open: boolean;
  onClose: () => void;
  onSuccess: (result: LoanDisbursementAddResult) => void;
  currentUserId?: number | null;
}

export function LmsDisbursementApproveModal({
  disbursement,
  open,
  onClose,
  onSuccess,
  currentUserId,
}: Props) {
  const t = useTranslations("loanModule.screens.disbursement");
  const tContract = useTranslations("disbursementContractUpdate");
  const tCommon = useTranslations("common");
  const format = useFormatter();

  const [remarks, setRemarks] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [uncertainId, setUncertainId] = useState<number | null>(null);
  const [recoveryReviewed, setRecoveryReviewed] = useState(false);
  const [error, setError] = useToastText();
  const inFlightRef = useRef(false);

  if (!disbursement) return null;
  const uncertain = uncertainId === disbursement.disbursement_id;
  const separateChecker = requiresAnotherDisbursementChecker(disbursement, currentUserId);

  const money = (val: number | null | undefined) => {
    if (val == null || !Number.isFinite(val)) return t("detail.dash");
    return format.number(val, { style: "currency", currency: "INR" });
  };

  const handleDecision = async (approve: boolean) => {
    if (inFlightRef.current || uncertain || separateChecker) return;
    setError(null);

    const trimmedRemarks = remarks.trim();
    if (!approve && !trimmedRemarks) {
      setError(t("approve.remarksRequired"));
      return;
    }
    if (trimmedRemarks.length > 200) {
      setError(t("modal.errors.remarksTooLong"));
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);
    try {
      const res = await submitDisbursementApprove({
        disbursement_id: disbursement.disbursement_id,
        approve,
        remarks: trimmedRemarks || undefined,
      });

      setRemarks("");
      onSuccess(res);
      onClose();
    } catch (err: unknown) {
      if (!isDisbursementClientError(err) || err.status === 0 || err.status === 408 || err.status >= 500) {
        setUncertainId(disbursement.disbursement_id);
        setRecoveryReviewed(false);
        setError(tContract("decisionUncertain"));
        return;
      }
      setError(err.message);
    } finally {
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title={t("approve.title", { number: disbursement.disbursement_no })}
      subtitle={t("approve.subtitle", { account: disbursement.loan_account_no })}
      size="lg"
      onClose={() => {
        if (!inFlightRef.current) onClose();
      }}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            {tCommon("cancel")}
          </Button>

          <div className="flex flex-wrap gap-2">
            <Button
              variant="danger"
              icon={XCircle}
              onClick={() => void handleDecision(false)}
              disabled={submitting || uncertain || separateChecker}
              loading={submitting}
            >
              {t("approve.reject")}
            </Button>
            <Button
              variant="primary"
              icon={CheckCircle2}
              onClick={() => void handleDecision(true)}
              disabled={submitting || uncertain || separateChecker}
              loading={submitting}
            >
              {t("approve.confirm")}
            </Button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <PageToast message={error} tone="error" />
        {separateChecker ? <Alert tone="warning">{tContract("awaitingSeparateChecker")}</Alert> : null}
        {uncertain ? <Alert tone="warning"><p>{tContract("decisionUncertain")}</p><Button type="button" size="sm" variant="secondary" loading={submitting} onClick={() => {
          setSubmitting(true);
          void fetchDisbursements({ disbursement_id: disbursement.disbursement_id, page: 1, per_page: 1 }).then((result) => {
            const saved = result.items.find((row) => row.disbursement_id === disbursement.disbursement_id);
            if (saved?.approval_status?.toLowerCase() === "approved") { setUncertainId(null); onSuccess(saved); onClose(); return; }
            setRecoveryReviewed(true);
          }).catch((reason: unknown) => setError(isDisbursementClientError(reason) ? reason.message : tContract("decisionUncertain"))).finally(() => setSubmitting(false));
        }}>{tContract("checkDecision")}</Button>{recoveryReviewed ? <Button type="button" size="sm" variant="secondary" onClick={() => { if (window.confirm(tContract("confirmDecisionReview"))) { setUncertainId(null); setRecoveryReviewed(false); } }}>{tContract("reviewed")}</Button> : null}</Alert> : null}

        <Alert tone="warning">{t("approve.pendingNotice")}</Alert>
        <p className="text-xs text-muted">{tContract("changedDeductions")}</p>

        <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-800/60 dark:bg-amber-950/20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="block text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">
                {t("detail.borrower")}
              </span>
              <p className="text-base font-bold text-foreground">
                {disbursement.member_name}
              </p>
              {disbursement.group_name ? (
                <span className="text-xs text-muted">
                  {disbursement.group_name}
                </span>
              ) : null}
            </div>

            <div className="flex items-center gap-1.5">
              <Badge tone="warning" caps>
                {disbursement.approval_status}
              </Badge>
              <Badge tone={disbursement.is_final ? "success" : "neutral"} caps>
                {disbursement.is_final ? t("tranche.final") : t("tranche.draft")}
              </Badge>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 border-t border-amber-200/60 pt-2 sm:grid-cols-4 dark:border-amber-800/40">
            <div>
              <span className="text-[10px] font-semibold uppercase text-muted">
                {t("detail.gross")}
              </span>
              <p className="text-sm font-bold text-foreground">
                {money(disbursement.gross_amount)}
              </p>
            </div>
            <div>
              <span className="text-[10px] font-semibold uppercase text-muted">
                {t("detail.deductions")}
              </span>
              <p className="text-sm font-bold text-rose-700 dark:text-rose-400">
                {money(
                  (disbursement.charge_deduction || 0) +
                    (disbursement.other_deduction || 0),
                )}
              </p>
            </div>
            <div>
              <span className="text-[10px] font-semibold uppercase text-muted">
                {t("detail.net")}
              </span>
              <p className="text-base font-black text-teal-800 dark:text-teal-300">
                {money(disbursement.net_amount)}
              </p>
            </div>
            <div>
              <span className="text-[10px] font-semibold uppercase text-muted">
                {t("columns.mode")}
              </span>
              <p className="text-sm font-bold text-foreground">
                {disbursement.payment_mode}
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-2 rounded-xl border border-border bg-surface-muted/40 p-3.5 text-xs">
          <div className="flex justify-between gap-2">
            <span className="text-muted">{t("detail.loanAccount")}:</span>
            <span className="font-mono font-bold text-foreground">
              {disbursement.loan_account_no}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-muted">{t("detail.application")}:</span>
            <span className="font-mono text-foreground">
              {disbursement.application_no}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-muted">{t("detail.date")}:</span>
            <span className="font-medium text-foreground">
              {disbursement.disbursement_date}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-muted">{t("detail.branch")}:</span>
            <span className="font-medium text-foreground">
              {disbursement.branch_name}
            </span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-muted">{t("detail.createdBy")}:</span>
            <span className="font-medium text-foreground">
              {disbursement.created_by_name} ({disbursement.created_on})
            </span>
          </div>
          {disbursement.reference_no ? (
            <div className="flex justify-between gap-2">
              <span className="text-muted">{t("detail.reference")}:</span>
              <span className="font-mono font-semibold text-foreground">
                {disbursement.reference_no}
              </span>
            </div>
          ) : null}
          {disbursement.sb_account_no ? (
            <div className="flex justify-between gap-2">
              <span className="text-muted">{t("detail.sbAccount")}:</span>
              <span className="font-mono font-semibold text-foreground">
                {disbursement.sb_account_no}
              </span>
            </div>
          ) : null}
          {disbursement.remarks ? (
            <div className="flex justify-between gap-2">
              <span className="text-muted">{t("detail.remarks")}:</span>
              <span className="text-foreground">{disbursement.remarks}</span>
            </div>
          ) : null}
        </div>

        <div className="space-y-1">
          <TextField
            label={t("approve.remarksLabel")}
            value={remarks}
            maxLength={200}
            placeholder={t("approve.remarksPlaceholder")}
            onChange={setRemarks}
          />
          <p className="text-[11px] text-muted">{t("approve.rejectDeleteHint")}</p>
        </div>
      </div>
    </Modal>
  );
}
