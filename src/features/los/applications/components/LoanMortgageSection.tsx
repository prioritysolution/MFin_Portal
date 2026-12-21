"use client";

import { useEffect, useState } from "react";
import { Building, Plus, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { FormField, SelectField, TextField } from "@/components/ui/Form";
import type { LoanApplicationMortgage } from "../../types/los.types";
import { paiseToRupees, parseRupeesToPaise, roundDivHalfUp } from "../utils/loan-calculations";
import { fetchApplOptions, type ApplOption } from "@/features/master/appl-options";

export type PendingMortgageDraft = {
  localId: string;
  collateralTypeCd: number;
  collateralLabel: string;
  description: string;
  ownershipTypeCd?: number;
  marketValue: number | null;
  executionDate: string;
  expiryDate?: string;
};

export function LoanMortgageSection({
  applicationId,
  isMortgageRequired,
  principalAmount,
  persistedMortgages,
  pendingMortgages,
  onAddPendingMortgage,
  onRemovePendingMortgage,
  onAddPersistedMortgage,
  onReleasePersistedMortgage,
  savingChild,
  requirePositiveMarketValue = false,
}: {
  applicationId: number | null;
  isMortgageRequired: boolean | null;
  principalAmount: number;
  persistedMortgages: LoanApplicationMortgage[];
  pendingMortgages: PendingMortgageDraft[];
  onAddPendingMortgage: (draft: PendingMortgageDraft) => void;
  onRemovePendingMortgage: (localId: string) => void;
  onAddPersistedMortgage: (input: {
    collateral_type_cd: number;
    mortgage_description: string;
    ownership_type_cd?: number;
    market_value?: number;
    mortgage_execution_date?: string;
    expiry_date?: string;
  }) => Promise<void>;
  onReleasePersistedMortgage: (mortgageId: number) => Promise<void>;
  savingChild: boolean;
  requirePositiveMarketValue?: boolean;
}) {
  const t = useTranslations("los.applications.workspace.mortgage");
  const format = useFormatter();

  const [collateralTypeCd, setCollateralTypeCd] = useState("");
  const [ownershipTypeCd, setOwnershipTypeCd] = useState("");
  const [options, setOptions] = useState<{ collateral: ApplOption[]; ownership: ApplOption[]; error: boolean } | null>(null);
  const [optionAttempt, setOptionAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    Promise.all([fetchApplOptions(44, false, controller.signal), fetchApplOptions(45, false, controller.signal)])
      .then(([collateral, ownership]) => { if (!controller.signal.aborted) setOptions({ collateral, ownership, error: false }); })
      .catch(() => { if (!controller.signal.aborted) setOptions({ collateral: [], ownership: [], error: true }); });
    return () => controller.abort();
  }, [optionAttempt]);
  const [description, setDescription] = useState("");
  const [marketValue, setMarketValue] = useState("");
  const [executionDate, setExecutionDate] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [error, setError] = useState<string | null>(null);

  const money = (v: number) =>
    format.number(v, {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    });

  const activePersisted = persistedMortgages.filter((m) => !m.release_date);
  const totalValuePaise =
    activePersisted.reduce((sum, m) => sum + parseRupeesToPaise(m.market_value), BigInt(0)) +
    pendingMortgages.reduce((sum, m) => sum + parseRupeesToPaise(m.marketValue), BigInt(0));
  const totalValue = paiseToRupees(totalValuePaise);
  const hasUnknownValue = activePersisted.some((m) => m.market_value == null) || pendingMortgages.some((m) => m.marketValue == null);
  const principalPaise = parseRupeesToPaise(principalAmount);
  const coverageRatio =
    !hasUnknownValue && principalPaise > BigInt(0)
      ? Number(roundDivHalfUp(totalValuePaise * BigInt(100), principalPaise))
      : null;

  const handleAdd = async () => {
    setError(null);
    if (!description.trim() || !options?.collateral.some((item) => String(item.optCode) === collateralTypeCd)) {
      setError(t("errors.descriptionRequired"));
      return;
    }
    const mv = marketValue.trim() ? Number(marketValue) : null;
    if ((requirePositiveMarketValue && (mv == null || mv <= 0)) || (mv != null && (!/^\d+(?:\.\d{1,2})?$/.test(marketValue.trim()) || !Number.isFinite(mv) || mv < 0))) {
      setError(t("errors.invalidValue"));
      return;
    }
    const today = new Date();
    const todayIso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
    if ((executionDate && executionDate > todayIso) || (executionDate && expiryDate && expiryDate <= executionDate)) { setError(t("invalidDates")); return; }

    if (applicationId) {
      try {
        await onAddPersistedMortgage({
          collateral_type_cd: Number(collateralTypeCd),
          mortgage_description: description.trim(),
          ownership_type_cd: ownershipTypeCd ? Number(ownershipTypeCd) : undefined,
          market_value: mv ?? undefined,
          mortgage_execution_date: executionDate || undefined,
          expiry_date: expiryDate || undefined,
        });
        setDescription("");
        setMarketValue("");
        setExecutionDate("");
        setExpiryDate("");
      } catch (err) {
        setError(err instanceof Error ? err.message : t("errors.saveFailed"));
      }
    } else {
      const opt = options.collateral.find((o) => String(o.optCode) === collateralTypeCd);
      onAddPendingMortgage({
        localId: `${collateralTypeCd}-${Date.now()}`,
        collateralTypeCd: Number(collateralTypeCd),
        collateralLabel: opt?.optDescription ?? collateralTypeCd,
        description: description.trim(),
        ownershipTypeCd: ownershipTypeCd ? Number(ownershipTypeCd) : undefined,
        marketValue: mv,
        executionDate,
        expiryDate,
      });
      setDescription("");
      setMarketValue("");
      setExecutionDate("");
      setExpiryDate("");
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Building className="h-4 w-4 text-teal-600" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-foreground">{t("title")}</h3>
              <p className="text-xs text-muted">
                {isMortgageRequired == null ? t("requirementUnknown") : isMortgageRequired ? t("requiredSubtitle") : t("optionalSubtitle")}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={isMortgageRequired ? "warning" : "neutral"}>
              {isMortgageRequired == null ? t("requirementUnknown") : isMortgageRequired ? t("schemeRequired") : t("schemeNotRequired")}
            </Badge>
            <Badge tone="info">
              {t("totalValueBadge", {
                amount: hasUnknownValue ? "—" : money(totalValue),
                coverage: coverageRatio != null ? `${coverageRatio}%` : "—",
              })}
            </Badge>
          </div>
        </div>

        <Alert tone="info">{t("depositFreezeSeparateNote")}</Alert>

        {persistedMortgages.length === 0 && pendingMortgages.length === 0 ? (
          <p className="text-xs text-muted">{t("empty")}</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {persistedMortgages.map((m) => (
              <div
                key={m.mortgage_id}
                className="rounded-lg border border-border bg-surface-muted/30 p-3 text-xs space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="font-mono text-[10px] font-bold uppercase text-teal-700 dark:text-teal-300">
                      {m.mortgage_no}
                    </span>
                    <p className="font-semibold text-foreground">
                      {m.mortgage_description}
                    </p>
                  </div>
                  <Badge tone={m.release_date ? "neutral" : "info"}>
                    {m.release_date ? t("released") : m.collateral_type}
                  </Badge>
                </div>
                <p>
                  {t("marketValue")}:{" "}
                  <span className="font-semibold tabular-nums">
                    {m.market_value == null ? "—" : money(m.market_value)}
                  </span>
                </p>
                {m.ownership_type ? (
                  <p className="text-muted">
                    {t("ownershipLabel")}: {m.ownership_type}
                  </p>
                ) : null}
                {!m.release_date ? (
                  <div className="pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={savingChild}
                      onClick={() => onReleasePersistedMortgage(m.mortgage_id)}
                    >
                      {t("releaseButton")}
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}

            {pendingMortgages.map((m) => (
              <div
                key={m.localId}
                className="rounded-lg border border-dashed border-border bg-surface-muted/30 p-3 text-xs space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-semibold uppercase text-muted">
                      {m.collateralLabel}
                    </span>
                    <p className="font-semibold text-foreground">{m.description}</p>
                  </div>
                  <Badge tone="neutral">{t("queuedBadge")}</Badge>
                </div>
                <p>
                  {t("marketValue")}:{" "}
                  <span className="font-semibold tabular-nums">
                    {m.marketValue == null ? "—" : money(m.marketValue)}
                  </span>
                </p>
                <div className="pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={Trash2}
                    onClick={() => onRemovePendingMortgage(m.localId)}
                  >
                    {t("removeQueued")}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Inline Add Asset Form */}
        <div className="space-y-3 border-t border-border pt-3">
          {error ? <Alert tone="error">{error}</Alert> : null}
          {options?.error ? <Alert tone="warning">{t("optionsUnavailable")} <Button type="button" size="sm" variant="secondary" onClick={() => { setOptions(null); setOptionAttempt((value) => value + 1); }}>{t("retryOptions")}</Button></Alert> : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SelectField
              label={t("collateralType")}
              required
              value={collateralTypeCd}
              disabled={!options || options.error || savingChild}
              options={(options?.collateral ?? []).map((o) => ({
                value: String(o.optCode),
                label: o.optDescription,
              }))}
              onChange={setCollateralTypeCd}
            />
            <SelectField
              label={t("ownershipLabel")}
              value={ownershipTypeCd}
              disabled={!options || options.error || savingChild}
              options={(options?.ownership ?? []).map((o) => ({
                value: String(o.optCode),
                label: o.optDescription,
              }))}
              onChange={setOwnershipTypeCd}
            />
            <TextField
              label={t("marketValue")}
              required={requirePositiveMarketValue}
              value={marketValue}
              restrict="decimal"
              onChange={setMarketValue}
            />
            <FormField label={t("executionDate")}>
              <DatePicker value={executionDate} onChange={setExecutionDate} />
            </FormField>
            <FormField label={t("expiryDate")}><DatePicker value={expiryDate} onChange={setExpiryDate} /></FormField>
          </div>
          <TextField
            label={t("description")}
            required
            value={description}
            placeholder={t("descriptionPlaceholder")}
            onChange={setDescription}
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            icon={Plus}
            disabled={!description.trim() || !collateralTypeCd || !options || options.error || savingChild}
            loading={savingChild}
            onClick={handleAdd}
          >
            {applicationId ? t("addNow") : t("queueAsset")}
          </Button>
        </div>
      </div>
    </div>
  );
}
