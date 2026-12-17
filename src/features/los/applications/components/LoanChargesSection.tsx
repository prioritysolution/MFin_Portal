"use client";

import { useRef, useState } from "react";
import { Plus, Receipt, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Form";
import type { LoanSchemeCharge } from "@/features/master/loan-schemes/types/loan-schemes.types";
import type { LoanApplicationCharge } from "../../types/los.types";
import { paiseToRupees, parseRupeesToPaise, roundDivHalfUp } from "../utils/loan-calculations";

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
  principalAmount,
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

  // Compute expected charge amounts from active scheme charge rules (preview only, zero transactions)
  const previewRows = schemeCharges
    .filter((c) => c.isActive)
    .map((c) => {
      const pPaise = parseRupeesToPaise(principalAmount);
      const isPercent = c.figureCd === 2;
      let calcPaise = isPercent
        ? roundDivHalfUp(
            pPaise * BigInt(Math.round((c.chargeRate ?? 0) * 100)),
            BigInt(10000),
          )
        : parseRupeesToPaise(c.chargeRate ?? 0);
      if (c.maxAmount != null && c.maxAmount > 0) {
        const maxP = parseRupeesToPaise(c.maxAmount);
        if (calcPaise > maxP) calcPaise = maxP;
      }
      const taxPaise = c.taxPercent
        ? roundDivHalfUp(
            calcPaise * BigInt(Math.round(c.taxPercent * 100)),
            BigInt(10000),
          )
        : BigInt(0);
      const totalPaise = calcPaise + taxPaise;
      const net = paiseToRupees(totalPaise);
      const isDeduction = (c.deductDuringDesc ?? "")
        .toLowerCase()
        .includes("disb");
      return {
        charge: c,
        baseAmount: paiseToRupees(calcPaise),
        taxAmount: paiseToRupees(taxPaise),
        netAmount: net,
        isDeduction,
      };
    });

  // Deduplicate: do not double-count charges already attached in persistedCharges
  const attachedChargeNames = new Set(
    persistedCharges.map((c) => c.charge_name.toLowerCase()),
  );
  const availableAddOptions = schemeCharges.filter(
    (c) =>
      c.isActive &&
      c.chargeId != null &&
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
    if (!id) {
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
      const previewMatch = previewRows.find((r) => r.charge.chargeId === id);
      onAddPendingCharge({
        localId: `${id}-${(nextLocalSeqRef.current += 1)}`,
        chargeId: id,
        chargeName: master?.chargeName || `Charge #${id}`,
        chargeAmount: customNum ?? previewMatch?.netAmount ?? master?.chargeRate ?? 0,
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
      <Alert tone="info">{t("previewSafetyNotice")}</Alert>

      {/* Scheme Configured Charges Preview */}
      <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Receipt className="h-4 w-4 text-teal-600" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                {t("schemeChargesTitle")}
              </h3>
              <p className="text-xs text-muted">{t("schemeChargesSubtitle")}</p>
            </div>
          </div>
          <Badge tone="neutral">
            {t("countBadge", { count: previewRows.length })}
          </Badge>
        </div>

        {schemeChargesLoading ? (
          <p className="text-xs text-muted">{t("loading")}</p>
        ) : previewRows.length === 0 ? (
          <p className="text-xs text-muted">{t("noSchemeCharges")}</p>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-start text-xs">
              <thead className="bg-surface-muted text-muted">
                <tr>
                  <th className="p-2.5 text-start">{t("cols.name")}</th>
                  <th className="p-2.5 text-start">{t("cols.basis")}</th>
                  <th className="p-2.5 text-end">{t("cols.rate")}</th>
                  <th className="p-2.5 text-end">{t("cols.calculated")}</th>
                  <th className="p-2.5 text-end">{t("cols.tax")}</th>
                  <th className="p-2.5 text-start">{t("cols.stage")}</th>
                  <th className="p-2.5 text-end">{t("cols.net")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {previewRows.map((r) => (
                  <tr key={r.charge.id} className="hover:bg-surface-muted/40">
                    <td className="p-2.5 font-medium text-foreground">
                      {r.charge.chargeName}
                      {attachedChargeNames.has(r.charge.chargeName.toLowerCase()) ? (
                        <Badge tone="success" className="ms-2">
                          {t("attachedBadge")}
                        </Badge>
                      ) : null}
                    </td>
                    <td className="p-2.5 text-muted">
                      {r.charge.figureDesc || (r.charge.figureCd === 2 ? "%" : "Fixed")}
                    </td>
                    <td className="p-2.5 text-end">
                      {r.charge.figureCd === 2
                        ? `${r.charge.chargeRate ?? 0}%`
                        : money(r.charge.chargeRate ?? 0)}
                    </td>
                    <td className="p-2.5 text-end">{money(r.baseAmount)}</td>
                    <td className="p-2.5 text-end text-muted">{money(r.taxAmount)}</td>
                    <td className="p-2.5 text-muted">{r.charge.deductDuringDesc || "—"}</td>
                    <td className="p-2.5 text-end font-semibold text-foreground">
                      {money(r.netAmount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Attached / Pending Application Charges */}
      <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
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
                    <td className="p-2.5 text-muted">{c.deduct_during}</td>
                    <td className="p-2.5 text-end">{money(c.charge_amount)}</td>
                    <td className="p-2.5 text-end">{money(c.tax_amount)}</td>
                    <td className="p-2.5 text-end text-amber-700 dark:text-amber-300">
                      {money(c.waived_amount)}
                    </td>
                    <td className="p-2.5 text-end font-semibold">{money(c.net_amount)}</td>
                    <td className="p-2.5 text-center">
                      <Badge tone={c.tr_status_cd === 2 ? "success" : "warning"}>
                        {c.tr_status}
                      </Badge>
                    </td>
                    <td className="p-2.5 text-end">
                      {c.tr_status_cd === 1 ? (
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
        <div className="space-y-3 border-t border-border pt-3">
          {error ? <Alert tone="error">{error}</Alert> : null}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            <SelectField
              label={t("selectCharge")}
              value={selectedChargeId}
              disabled={availableAddOptions.length === 0 || savingChild}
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
        </div>
      </div>
    </div>
  );
}
