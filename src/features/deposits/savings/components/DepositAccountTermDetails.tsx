"use client";

import { useFormatter, useTranslations } from "next-intl";
import {
  CheckboxField,
  DateField,
  SelectField,
  TextField,
  TextAreaField,
} from "@/components/ui/Form";
import type { ApplOption } from "@/features/master/appl-options";
import type { DepositSchemeSlab } from "@/features/master/deposit-interest/types/deposit-interest.types";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { formatDateDMY } from "@/lib/date-format";
import { TD_PROD_RECURRING } from "../deposit-account.constants";
import type { TermQuote } from "../term-quote";
import { todayYmd } from "../deposit-account.rules";
import {
  needsSbCredit,
  sbCreditRequired,
  takesInstallments,
  termStartDate,
  type TermDraft,
} from "../term-draft";

type Option = { value: string; label: string };

type DepositAccountTermDetailsProps = {
  draft: TermDraft;
  prodTypeCd: number | null;
  applDate: string;
  schemeId: string;
  slabs: DepositSchemeSlab[];
  slabStatus: "idle" | "loading" | "ready" | "error";
  selectedSlab: DepositSchemeSlab | null;
  validSlab: boolean;
  tenure: string;
  tenureUnit: string;
  interestType: string;
  interestPayout: string;
  quote: TermQuote | null;
  quoteStatus: "idle" | "loading" | "ready" | "error";
  quoteError: string;
  onRetryQuote: () => void;
  onRetrySlabs: () => void;
  onSlabSelect: (slab: DepositSchemeSlab) => void;
  onTenureChange: (value: string, unit: string) => void;
  maturityOptions: ApplOption[];
  paymentModes: ApplOption[];
  sbAccountOptions: Option[];
  sbAccountsLoading: boolean;
  errors: Record<string, string>;
  onChange: (partial: Partial<TermDraft>) => void;
};

export function DepositAccountTermDetails({
  draft,
  prodTypeCd,
  applDate,
  schemeId, slabs, slabStatus, selectedSlab, validSlab, tenure, tenureUnit,
  interestType, interestPayout, onRetrySlabs, onSlabSelect, onTenureChange,
  quote, quoteStatus, quoteError, onRetryQuote,
  maturityOptions,
  paymentModes,
  sbAccountOptions,
  sbAccountsLoading,
  errors,
  onChange,
}: DepositAccountTermDetailsProps) {
  const t = useTranslations("deposits.savings.form.term");
  const tUi = useTranslations("ui");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const installments = takesInstallments(prodTypeCd);
  const recurring = prodTypeCd === TD_PROD_RECURRING;
  const recurringMax =
    (Number(draft.periodYy) || 0) * 12 + (Number(draft.periodMm) || 0);
  const instNoHint = recurring
    ? recurringMax > 0
      ? t("instNoMax", { max: recurringMax })
      : undefined
    : t("instNoDailyHint");
  const showSbCredit = needsSbCredit(draft.matuInsCd);
  const money = (amount: string) => format.number(Number(amount), { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const unitOptions = Array.from(new Map(slabs.map((slab) => [slab.termCd, {
    value: String(slab.termCd), label: slab.termDesc || String(slab.termCd),
  }])).values());

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <DateField
          label={t("startDate")}
          required
          value={termStartDate(draft, applDate)}
          min={applDate || undefined}
          max={todayYmd()}
          error={errors.tdStartDate}
          onChange={(startDate) => onChange({ startDate, startTouched: true })}
        />
        <SelectField
          label={t("slab")}
          required
          value={selectedSlab ? String(selectedSlab.id) : ""}
          error={errors.tdSlab}
          disabled={!schemeId || slabStatus !== "ready" || slabs.length === 0}
          searchable={false}
          placeholder={t("slabPlaceholder")}
          onChange={(id) => { const slab = slabs.find((item) => String(item.id) === id); if (slab) onSlabSelect(slab); }}
          options={slabs.map((slab) => ({ value: String(slab.id), label: `${slab.minDuration}–${slab.maxDuration} ${slab.termDesc} · ${format.number(slab.roi, { maximumFractionDigits: 2 })}%` }))}
        />
      </div>
      {schemeId && slabStatus === "loading" ? <p className="text-sm text-muted" role="status">{t("slabLoading")}</p> : null}
      {schemeId && slabStatus === "error" ? <div className="flex items-center gap-2 text-sm text-rose-600" role="alert">{t("slabLoadError")} <Button size="sm" variant="secondary" onClick={onRetrySlabs}>{tCommon("retry")}</Button></div> : null}
      {schemeId && slabStatus === "ready" && slabs.length === 0 ? <p className="text-sm text-amber-700" role="status">{t("slabEmpty")}</p> : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField label={t("period")} required value={tenure} restrict="digits" inputMode="numeric" maxLength={3} disabled={!selectedSlab} error={errors.tdPeriod || (tenure && !validSlab ? t("slabRange") : undefined)} onChange={(value) => onTenureChange(value, tenureUnit)} inputClassName="pe-36" trailing={<Select aria-label={t("tenureUnit")} value={tenureUnit} onChange={(unit) => onTenureChange(tenure, unit)} options={unitOptions} placeholder={t("tenureUnit")} disabled={!selectedSlab} searchable={false} clearable={false} size="sm" className="w-28 border-s border-border ps-1 [&_button[aria-haspopup=listbox]]:border-0 [&_button[aria-haspopup=listbox]]:shadow-none" />} />
        <TextField
          label={installments ? t("installmentAmount") : t("depositAmount")}
          required
          restrict="decimal"
          inputMode="decimal"
          value={draft.instAmount}
          error={errors.tdInstAmount}
          placeholder="0.00"
          onChange={(instAmount) => onChange({ instAmount })}
        />
        {installments ? (
          <TextField
            label={t("instNo")}
            restrict="digits"
            inputMode="numeric"
            maxLength={5}
            value={draft.instNo}
            error={errors.tdInstNo}
            placeholder={t("instNoPlaceholder")}
            hint={instNoHint}
            onChange={(instNo) => onChange({ instNo })}
          />
        ) : null}
        <SelectField
          label={t("maturityInstruction")}
          value={draft.matuInsCd}
          error={errors.tdMatuInsCd}
          searchable={false}
          placeholder={t("maturityPlaceholder")}
          searchPlaceholder={tUi("selectSearch")}
          emptyMessage={tUi("selectEmpty")}
          onChange={(matuInsCd) =>
            onChange({
              matuInsCd,
              sbCreditAcId: needsSbCredit(matuInsCd) ? draft.sbCreditAcId : "",
            })
          }
          options={[...maturityOptions]
            .sort((left, right) => left.optCode - right.optCode)
            .map((option) => ({
              value: String(option.optCode),
              label: option.optDescription,
            }))}
        />
        {showSbCredit ? (
          <SelectField
            label={t("sbCredit")}
            required={sbCreditRequired(draft.matuInsCd)}
            value={draft.sbCreditAcId}
            error={errors.tdSbCreditAcId}
            disabled={sbAccountsLoading || sbAccountOptions.length === 0}
            placeholder={sbAccountsLoading ? tUi("loading") : t("sbCreditPlaceholder")}
            searchPlaceholder={tUi("selectSearch")}
            emptyMessage={tUi("selectEmpty")}
            hint={
              !sbAccountsLoading && sbAccountOptions.length === 0
                ? t("sbCreditEmpty")
                : undefined
            }
            onChange={(sbCreditAcId) => onChange({ sbCreditAcId })}
            options={sbAccountOptions}
          />
        ) : null}
        <TextField
          label={t("refAcNo")}
          value={draft.refAcNo}
          maxLength={15}
          error={errors.tdRefAcNo}
          onChange={(refAcNo) => onChange({ refAcNo: refAcNo.toUpperCase() })}
        />
      </div>

      <CheckboxField
        label={t("tdsDeduct")}
        checked={draft.tdsDeduct}
        onChange={(tdsDeduct) => onChange({ tdsDeduct })}
      />
      <div className="space-y-3 rounded-xl border border-border p-4">
        <CheckboxField label={t("collectNow")} checked={draft.collectDeposit} onChange={(collectDeposit) => onChange({ collectDeposit })} />
        {draft.collectDeposit ? <>
          <p className="text-xs text-muted">{t("collectNowHint")}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField label={t("collectPaymentMode")} required value={draft.paymentModeCd} onChange={(paymentModeCd) => onChange({ paymentModeCd })} options={paymentModes.filter((option) => option.isActive && [1, 2, 3].includes(option.optCode)).map((option) => ({ value: String(option.optCode), label: option.optDescription }))} error={errors.tdPaymentMode} />
            <TextField label={t("collectAmount")} readOnly value={draft.instAmount} />
          </div>
          <TextAreaField label={t("collectRemarks")} value={draft.remarks} onChange={(remarks) => onChange({ remarks })} maxLength={250} />
        </> : null}
      </div>
      <section className="space-y-3 rounded-xl border border-border bg-surface-muted p-4" aria-label={t("calculationTitle")}>
        <h3 className="text-sm font-semibold text-slate-900">{t("calculationTitle")}</h3>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField label={t("roi")} readOnly value={quote ? quote.interest_rate : ""} placeholder={t("roiPlaceholder")} />
          <TextField label={t("maturityDatePreview")} readOnly value={quote ? formatDateDMY(quote.maturity_date) : ""} />
          <TextField label={t("maturityAmountPreview")} readOnly value={quote ? money(quote.maturity_amount) : ""} />
          {quote ? <TextField label={t("totalInterestQuote")} readOnly value={money(quote.total_interest)} /> : null}
          {quote && quote.payout_count > 0 ? <TextField label={t("interestPerPayoutQuote")} readOnly value={quote.interest_per_payout != null ? money(quote.interest_per_payout) : t("payoutVaries")} /> : null}
        </div>
        {quoteStatus === "loading" ? <p className="text-sm text-muted" role="status">{t("quoteLoading")}</p> : null}
        {quoteStatus === "error" ? <div className="flex flex-wrap items-center gap-2 text-sm text-rose-600" role="alert">{quoteError || t("quoteFailed")} <Button size="sm" variant="secondary" onClick={onRetryQuote}>{tCommon("retry")}</Button></div> : null}
        {errors.tdQuote && !quote ? <p className="text-xs text-rose-600" role="alert">{errors.tdQuote}</p> : null}
        {quote ? <div className="space-y-2 text-sm">
          <p className="text-xs text-muted">{t("quoteConfirmedHint")} {quote.interest_type_desc || interestType || "—"} · {quote.interest_payout_desc || interestPayout || "—"}</p>
          {quote.payouts.length > 0 ? <div><p className="font-semibold">{t("payoutSchedule")}</p><ul className="mt-2 max-h-48 space-y-1 overflow-y-auto">{quote.payouts.map((payout, index) => <li key={`${payout.due_date}-${index}`} className="flex justify-between gap-4"><span>{formatDateDMY(payout.due_date)}</span><span className="font-medium tabular-nums">{money(payout.amount)}</span></li>)}</ul></div> : null}
          <p className="text-xs text-muted">{t("interestAtMaturity", { amount: money(quote.interest_at_maturity) })}</p>
        </div> : null}
      </section>
    </div>
  );
}
