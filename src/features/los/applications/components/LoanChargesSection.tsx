"use client";

import { useRef, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Form";
import type { LoanSchemeCharge } from "@/features/master/loan-schemes/types/loan-schemes.types";
import type { LoanApplicationCharge } from "../../types/los.types";
import { paiseToRupees, parseRupeesToPaise } from "../utils/loan-calculations";
import type { LoanApplicationQuote } from "../../types/los.types";
import { canModifyLoanFee } from "../../utils/loan-fees";

export type PendingChargeDraft = {
  localId: string;
  chargeId: number;
  chargeName: string;
  chargeAmount: number;
  waivedAmount: number;
  waiverReason: string;
};

export function LoanChargesSection({
  applicationId,
  schemeCharges,
  schemeChargesLoading,
  persistedCharges,
  pendingCharges,
  quotations = [],
  quoteLoading = false,
  expectedQuoteCount = 1,
  onAddPendingCharge,
  onRemovePendingCharge,
  onAddPersistedCharge,
  onDeletePersistedCharge,
  savingChild,
}: {
  applicationId: number | null;
  schemeCharges: LoanSchemeCharge[];
  schemeChargesLoading: boolean;
  persistedCharges: LoanApplicationCharge[];
  pendingCharges: PendingChargeDraft[];
  principalAmount: number;
  quotations?: { label?: string; quote: LoanApplicationQuote }[];
  quoteLoading?: boolean;
  expectedQuoteCount?: number;
  onAddPendingCharge: (draft: PendingChargeDraft) => void;
  onRemovePendingCharge: (localId: string) => void;
  onAddPersistedCharge: (input: {
    charge_id: number;
    charge_amount?: number;
    waived_amount?: number;
    waiver_reason?: string;
  }) => Promise<void>;
  onDeletePersistedCharge: (loanChargeId: number) => Promise<void>;
  savingChild: boolean;
}) {
  const t = useTranslations("los.applications.workspace.charges");
  const tFees = useTranslations("loanFees");
  const format = useFormatter();

  const [selectedChargeId, setSelectedChargeId] = useState("");
  const [customAmt, setCustomAmt] = useState("");
  const [waivedAmt, setWaivedAmt] = useState("");
  const [waiverReason, setWaiverReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const nextLocalSeqRef = useRef(0);

  const money = (v: number) =>
    format.number(v, {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    });

  const quotedChargeIds = new Set(quotations.flatMap(({ quote }) => quote.fees.map((fee) => fee.charge_id)));
  const availableAddOptions = schemeCharges.filter(
    (c, index, charges) =>
      c.isActive &&
      c.chargeId != null &&
      charges.findIndex((other) => other.isActive && other.chargeId === c.chargeId) === index &&
      !quotedChargeIds.has(c.chargeId) &&
      !persistedCharges.some((p) => p.charge_id === c.chargeId) &&
      !pendingCharges.some((p) => p.chargeId === c.chargeId),
  );

  const totalPersistedPaise = persistedCharges.reduce(
    (sum, c) => sum + parseRupeesToPaise(c.net_amount),
    BigInt(0),
  );
  const totalPendingPaise = pendingCharges.reduce(
    (sum, c) =>
      sum +
      (parseRupeesToPaise(c.chargeAmount) > parseRupeesToPaise(c.waivedAmount)
        ? parseRupeesToPaise(c.chargeAmount) - parseRupeesToPaise(c.waivedAmount)
        : BigInt(0)),
    BigInt(0),
  );
  const totalCharges = paiseToRupees(totalPersistedPaise + totalPendingPaise);

  const handleAttach = async () => {
    setError(null);
    const id = Number(selectedChargeId);
    if (!id || !availableAddOptions.some((charge) => charge.chargeId === id)) {
      setError(t("errors.chargeRequired"));
      return;
    }
    const master = schemeCharges.find((c) => c.chargeId === id);
    const customNum = customAmt.trim() ? Number(customAmt) : undefined;
    const waivedNum = waivedAmt.trim() ? Number(waivedAmt) : undefined;

    if (customNum != null && (!Number.isFinite(customNum) || customNum < 0)) {
      setError(t("errors.invalidAmount"));
      return;
    }
    if (waivedNum != null && (!Number.isFinite(waivedNum) || waivedNum < 0)) {
      setError(t("errors.invalidAmount"));
      return;
    }
    if (waivedNum != null && waivedNum > 0 && !waiverReason.trim()) { setError(t("waiverReasonRequired")); return; }

    if (applicationId) {
      try {
        await onAddPersistedCharge({
          charge_id: id,
          charge_amount: customNum,
          waived_amount: waivedNum,
          waiver_reason: waiverReason.trim() || undefined,
        });
        setSelectedChargeId("");
        setCustomAmt("");
        setWaivedAmt("");
        setWaiverReason("");
      } catch (err) {
        setError(err instanceof Error ? err.message : t("errors.saveFailed"));
      }
    } else {
      onAddPendingCharge({
        localId: `${id}-${(nextLocalSeqRef.current += 1)}`,
        chargeId: id,
        chargeName: master?.chargeName || `Charge #${id}`,
        chargeAmount: customNum ?? master?.chargeRate ?? 0,
        waivedAmount: waivedNum ?? 0,
        waiverReason: waiverReason.trim(),
      });
      setSelectedChargeId("");
      setCustomAmt("");
      setWaivedAmt("");
      setWaiverReason("");
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-xl border border-border bg-surface p-4">
        <div>
          <h3 className="text-sm font-semibold text-foreground">{t("slabChargesTitle")}</h3>
          <p className="text-xs text-muted">{t("slabChargesSubtitle")}</p>
        </div>
        {quotations.length > 0 && quotations.length < expectedQuoteCount ? <p className="text-xs text-amber-700 dark:text-amber-300">{t("someQuotesUnavailable")}</p> : null}
        {quoteLoading ? <p role="status" className="text-xs text-muted">{t("loading")}</p> : quotations.length === 0 ? (
          <p className="text-xs text-muted">{t("slabQuoteUnavailable")}</p>
        ) : quotations.map(({ label, quote }, quoteIndex) => (
          <div key={`${quote.slab_id}-${quoteIndex}`} className="space-y-2">
            {label ? <p className="text-sm font-medium">{label}</p> : null}
            {quote.fees.length === 0 ? <p className="text-xs text-muted">{t("noSlabCharges")}</p> : (
              <div className="overflow-x-auto rounded-lg border border-border">
                <table className="w-full text-start text-xs">
                  <thead className="bg-surface-muted text-muted"><tr>
                    <th className="p-2.5 text-start">{t("cols.name")}</th>
                    <th className="p-2.5 text-start">{t("cols.stage")}</th>
                    <th className="p-2.5 text-end">{t("cols.calculated")}</th>
                    <th className="p-2.5 text-end">{t("cols.tax")}</th>
                    <th className="p-2.5 text-end">{t("cols.net")}</th>
                  </tr></thead>
                  <tbody className="divide-y divide-border tabular-nums">
                    {quote.fees.map((fee, index) => <tr key={`${fee.charge_id}-${fee.deduct_during_cd}-${index}`}>
                      <td className="p-2.5 font-medium text-foreground">{fee.charge_name}</td>
                      <td className="p-2.5 text-muted">{fee.deduct_during || (fee.deduct_during_cd === 1 ? t("stageApplication") : fee.deduct_during_cd === 2 || fee.deduct_during_cd === 3 ? t("stageSanction") : t("stageDisbursement"))}</td>
                      <td className="p-2.5 text-end">{money(fee.charge_amount)}</td>
                      <td className="p-2.5 text-end">{money(fee.tax_amount)}</td>
                      <td className="p-2.5 text-end font-semibold">{money(fee.total_charge)}</td>
                    </tr>)}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Attached / Pending Application Charges */}
      {applicationId || pendingCharges.length > 0 ? <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-foreground">
              {t("attachedTitle")}
            </h3>
            <p className="text-xs text-muted">{t("attachedSubtitle")}</p>
          </div>
          <Badge tone="info">
            {t("totalChargesBadge", { amount: money(totalCharges) })}
          </Badge>
        </div>

        {persistedCharges.length === 0 && pendingCharges.length === 0 ? (
          <p className="text-xs text-muted">{t("noAttached")}</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-start text-xs">
              <thead className="bg-surface-muted text-muted">
                <tr>
                  <th className="p-2.5 text-start">{t("cols.name")}</th>
                  <th className="p-2.5 text-start">{t("cols.stage")}</th>
                  <th className="p-2.5 text-end">{t("cols.calculated")}</th>
                  <th className="p-2.5 text-end">{t("cols.tax")}</th>
                  <th className="p-2.5 text-end">{t("cols.waived")}</th>
                  <th className="p-2.5 text-end">{t("cols.net")}</th>
                  <th className="p-2.5 text-center">{t("cols.status")}</th>
                  <th className="p-2.5 text-end">{t("cols.actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {persistedCharges.map((c) => (
                  <tr key={c.loan_charge_id}>
                    <td className="p-2.5 font-medium text-foreground">
                      {c.charge_name}
                      {c.waiver_reason ? (
                        <p className="text-[10px] text-amber-700 dark:text-amber-300">
                          {c.waiver_reason}
                        </p>
                      ) : null}
                    </td>
                    <td className="p-2.5 text-muted">{c.deduct_during}{c.voucher_no ? <div>{c.voucher_no}</div> : null}{c.waiver_reason ? <div>{c.waiver_reason}</div> : null}</td>
                    <td className="p-2.5 text-end">{money(c.charge_amount)}</td>
                    <td className="p-2.5 text-end">{money(c.tax_amount)}</td>
                    <td className="p-2.5 text-end text-amber-700 dark:text-amber-300">
                      {money(c.waived_amount)}
                    </td>
                    <td className="p-2.5 text-end font-semibold">{money(c.net_amount)}</td>
                    <td className="p-2.5 text-center">
                      <Badge tone={c.tr_status_cd === 2 ? "success" : "warning"}>
                        {c.payment_status ? tFees(`status.${c.payment_status}`) : c.tr_status_cd === 1 ? t("pendingStatus") : c.tr_status_cd === 2 ? t("collectedStatus") : c.tr_status}
                      </Badge>
                    </td>
                    <td className="p-2.5 text-end">
                      {canModifyLoanFee(c) ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          icon={Trash2}
                          disabled={savingChild}
                          aria-label={t("deleteCharge")}
                          onClick={() => onDeletePersistedCharge(c.loan_charge_id)}
                        />
                      ) : null}
                    </td>
                  </tr>
                ))}

                {pendingCharges.map((p) => (
                  <tr key={p.localId}>
                    <td className="p-2.5 font-medium text-foreground">
                      {p.chargeName}
                      {p.waiverReason ? (
                        <p className="text-[10px] text-amber-700 dark:text-amber-300">
                          {p.waiverReason}
                        </p>
                      ) : null}
                    </td>
                    <td className="p-2.5 text-muted">—</td>
                    <td className="p-2.5 text-end">{money(p.chargeAmount)}</td>
                    <td className="p-2.5 text-end">{money(0)}</td>
                    <td className="p-2.5 text-end text-amber-700 dark:text-amber-300">
                      {money(p.waivedAmount)}
                    </td>
                    <td className="p-2.5 text-end font-semibold">
                      {money(Math.max(0, p.chargeAmount - p.waivedAmount))}
                    </td>
                    <td className="p-2.5 text-center">
                      <Badge tone="neutral">{t("queuedBadge")}</Badge>
                    </td>
                    <td className="p-2.5 text-end">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        icon={Trash2}
                        aria-label={t("deleteCharge")}
                        onClick={() => onRemovePendingCharge(p.localId)}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Inline Add Charge Form */}
        {applicationId ? <details className="space-y-3 border-t border-border pt-3"><summary className="cursor-pointer text-sm font-medium">{t("additionalCharges")}</summary>
          {error ? <Alert tone="error">{error}</Alert> : null}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <SelectField
              label={t("selectCharge")}
              value={selectedChargeId}
              disabled={schemeChargesLoading || availableAddOptions.length === 0 || savingChild}
              placeholder={
                availableAddOptions.length === 0
                  ? t("noMoreCharges")
                  : t("selectChargePlaceholder")
              }
              options={availableAddOptions.map((c) => ({
                value: String(c.chargeId ?? 0),
                label: `${c.chargeName} (${c.figureCd === 2 ? `${c.chargeRate ?? 0}%` : money(c.chargeRate ?? 0)})`,
              }))}
              onChange={setSelectedChargeId}
            />
            <TextField
              label={t("customAmount")}
              value={customAmt}
              restrict="decimal"
              onChange={setCustomAmt}
            />
            <TextField
              label={t("waivedAmount")}
              value={waivedAmt}
              restrict="decimal"
              onChange={setWaivedAmt}
            />
            <TextField
              label={t("waiverReason")}
              value={waiverReason}
              onChange={setWaiverReason}
            />
          </div>
          <div>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={Plus}
              disabled={!selectedChargeId || savingChild}
              loading={savingChild}
              onClick={handleAttach}
            >
              {applicationId ? t("attachNow") : t("queueCharge")}
            </Button>
          </div>
        </details> : null}
      </div> : null}
    </div>
  );
}
