"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { formatDateDMY } from "@/lib/date-format";
import {
  finalizeLoanDrafts,
  isOpeningLoanClientError,
} from "./services/opening-loan-client";
import {
  loanFinalizeInputSchema,
  type LoanDraft,
  type LoanFinalizeResult,
} from "./services/opening-loan.schemas";
import { openingDateToInput } from "./services/opening-date";

type MissingKey = "disbDate" | "repaymentTerms" | "openingPrincipal" | "paidUpTo";

function draftMissingRequirements(row: LoanDraft): MissingKey[] {
  const missing: MissingKey[] = [];
  if (!openingDateToInput(row.disb_date)) missing.push("disbDate");
  if (
    row.repay_type_cd == null ||
    row.repay_schedule_cd == null ||
    row.loan_duration == null ||
    row.duration_cd == null
  ) {
    missing.push("repaymentTerms");
  }
  if (row.opening_balance_prn == null || row.opening_balance_prn.trim() === "") {
    missing.push("openingPrincipal");
  }
  if (!openingDateToInput(row.intt_paid_upto)) missing.push("paidUpTo");
  return missing;
}

export function LoanFinalizeModal({
  open,
  drafts,
  branchId,
  onClose,
  onFinalized,
}: {
  open: boolean;
  drafts: LoanDraft[];
  branchId?: number;
  onClose: () => void;
  onFinalized: (result: LoanFinalizeResult) => void;
}) {
  const t = useTranslations("legacyOpening.loanFinalize");
  const tAct = useTranslations("legacyOpening.actions");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [affectedOpeningId, setAffectedOpeningId] = useState<number | null>(null);
  const [seenOpen, setSeenOpen] = useState(false);

  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) {
      setError("");
      setAffectedOpeningId(null);
    }
  }

  const readinessIssues = useMemo(
    () =>
      drafts
        .map((draft) => ({ draft, missing: draftMissingRequirements(draft) }))
        .filter((entry) => entry.missing.length > 0),
    [drafts],
  );

  function formatMissing(keys: MissingKey[]) {
    return keys.map((key) => t(`missingItems.${key}`)).join(", ");
  }

  async function submit() {
    if (busy || drafts.length === 0) return;
    setError("");
    setAffectedOpeningId(null);

    if (readinessIssues.length > 0) {
      const first = readinessIssues[0]!;
      const ref = first.draft.ref_ac_no || t("draftRefFallback", { id: first.draft.opening_id });
      setAffectedOpeningId(first.draft.opening_id);
      setError(t("errDraftIncomplete", { ref, items: formatMissing(first.missing) }));
      return;
    }

    const parsed = loanFinalizeInputSchema.safeParse({
      opening_ids: drafts.map((d) => d.opening_id),
      ...(branchId != null ? { branch_id: branchId } : {}),
    });

    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || t("errInvalidParams"));
      return;
    }

    setBusy(true);
    try {
      const result = await finalizeLoanDrafts(parsed.data);
      onFinalized(result);
    } catch (err) {
      if (isOpeningLoanClientError(err)) {
        setAffectedOpeningId(err.affectedOpeningId);
        const affectedDraft =
          err.affectedOpeningId != null
            ? drafts.find((d) => d.opening_id === err.affectedOpeningId)
            : null;
        if (affectedDraft) {
          const ref =
            affectedDraft.ref_ac_no || t("draftRefFallback", { id: affectedDraft.opening_id });
          setError(`${ref}: ${err.message}`);
        } else if (err.affectedOpeningId != null) {
          setError(`${t("draftRefFallback", { id: err.affectedOpeningId })}: ${err.message}`);
        } else {
          setError(err.message);
        }
      } else {
        setError(err instanceof Error ? err.message : t("errFinalizeFailed"));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onClose();
      }}
      confirmOnClose={false}
      confirmOnSave={false}
      size="lg"
      title={t("title", { count: drafts.length })}
      subtitle={t("subtitle")}
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            {tAct("cancel")}
          </Button>
          <Button
            type="button"
            icon={Check}
            loading={busy}
            disabled={drafts.length === 0 || readinessIssues.length > 0}
            onClick={() => void submit()}
          >
            {t("submitButton", { count: drafts.length })}
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="rounded-xl border border-border bg-surface-muted/50 p-3 text-xs text-muted">
          <p className="font-medium text-slate-800">{t("beforeFinalizingTitle")}</p>
          <p className="mt-1">{t("beforeFinalizingBody")}</p>
        </div>

        {readinessIssues.length > 0 ? (
          <Alert tone="warning">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <div className="space-y-1">
                <p className="font-medium">{t("incompleteTitle", { count: readinessIssues.length })}</p>
                <p className="text-xs">{t("incompleteBody")}</p>
                <ul className="list-disc space-y-0.5 pl-4 text-xs">
                  {readinessIssues.map(({ draft, missing }) => (
                    <li key={draft.opening_id}>
                      {t("errDraftIncomplete", {
                        ref: draft.ref_ac_no || t("draftRefFallback", { id: draft.opening_id }),
                        items: formatMissing(missing),
                      })}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Alert>
        ) : null}

        {error ? <Alert tone="error">{error}</Alert> : null}

        <div className="max-h-[26rem] space-y-2.5 overflow-y-auto pr-1">
          {drafts.map((draft) => {
            const missing = draftMissingRequirements(draft);
            const disbIso = openingDateToInput(draft.disb_date);
            const paidIso = openingDateToInput(draft.intt_paid_upto);
            const isAffected = affectedOpeningId === draft.opening_id;

            return (
              <div
                key={draft.opening_id}
                className={`rounded-xl border p-3.5 ${
                  isAffected
                    ? "border-rose-300 bg-rose-50/40"
                    : "border-border bg-surface"
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {draft.ref_ac_no || t("draftRefFallback", { id: draft.opening_id })}
                    </span>
                    <span className="font-medium text-slate-900">
                      {draft.customer_name || "—"}
                    </span>
                    {draft.customer_code ? (
                      <span className="font-mono text-xs text-muted">{draft.customer_code}</span>
                    ) : null}
                    {isAffected ? (
                      <Badge tone="danger" caps={false}>
                        {t("affectedBadge")}
                      </Badge>
                    ) : missing.length > 0 ? (
                      <Badge tone="warning" caps={false}>
                        {t("missingPrefix", { items: formatMissing(missing) })}
                      </Badge>
                    ) : (
                      <Badge tone="success" caps={false}>
                        {t("readyBadge")}
                      </Badge>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {draft.scheme_name || draft.scheme_code || "—"}
                    {" · "}
                    {t("draftSummaryDisb", { amount: draft.loan_amount ?? "—" })}
                    {disbIso ? t("draftSummaryOnDate", { date: formatDateDMY(disbIso) }) : ""}
                    {draft.repay_type_cd === 1 && draft.intt_amount && Number(draft.intt_amount) > 0
                      ? ` · ${t("draftSummaryInttAmt", { amount: draft.intt_amount })}`
                      : ""}
                    {" · "}
                    {t("draftSummaryPrincipal", { amount: draft.opening_balance_prn ?? "—" })}
                    {" · "}
                    {t("draftSummaryInterest", { amount: draft.opening_balance_intt ?? "0.00" })}
                    {" · "}
                    {t("draftSummaryPaidUpTo", {
                      date: paidIso ? formatDateDMY(paidIso) : "—",
                    })}
                    {draft.opening_od_intt && Number(draft.opening_od_intt) > 0
                      ? ` · ${t("draftSummaryOd", { amount: draft.opening_od_intt })}`
                      : ""}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}
