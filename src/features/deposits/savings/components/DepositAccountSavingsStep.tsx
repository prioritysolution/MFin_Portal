"use client";

import { Info } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { DateField, SelectField, TextAreaField, TextField } from "@/components/ui/Form";
import type { ApplOption } from "@/features/master/appl-options";
import { useBusinessDay } from "@/features/auth/hooks/useBusinessDay";
import {
  PAYMENT_MODE_BANK_TRANSFER,
  PAYMENT_MODE_CASH,
  SB_PAYMENT_MODES,
} from "../deposit-account.constants";
import type { DepositProductScheme } from "../types/deposit-account.types";
import type { FormState } from "../utils/deposit-account-payload";

export function DepositAccountSavingsStep({
  form,
  minStartDate,
  locked,
  showAccountNo,
  scheme,
  paymentModes,
  errors,
  onChange,
  savingsWorkspace = false,
}: {
  form: FormState;
  minStartDate?: string;
  locked: boolean;
  showAccountNo: boolean;
  scheme: DepositProductScheme | null;
  paymentModes: ApplOption[];
  errors: Record<string, string>;
  onChange: (partial: Partial<FormState>) => void;
  savingsWorkspace?: boolean;
}) {
  const t = useTranslations("deposits.savings");
  const tUi = useTranslations("ui");
  const format = useFormatter();
  const { businessDate } = useBusinessDay();
  const startDate = form.sbStartTouched ? form.sbStartDate : form.applDate;
  const minBalanceHint =
    scheme?.minBalance != null
      ? t("form.sb.minBalance", {
          amount: format.number(scheme.minBalance, {
            style: "currency",
            currency: "INR",
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }),
        })
      : undefined;
  const hasOpening = Number(form.sbOpening) > 0;

  return (
    <div className="flex flex-col gap-4">
      {locked ? <p className="text-xs text-muted">{t("form.sb.locked")}</p> : null}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <DateField
          label={t("form.sb.startDate")}
          required
          value={startDate}
          min={minStartDate || undefined}
          max={businessDate}
          disabled={locked}
          error={errors.sbStartDate}
          onChange={(sbStartDate) => onChange({ sbStartDate, sbStartTouched: true })}
        />
        <TextField
          label={t("form.sb.roi")}
          inputClassName={savingsWorkspace ? "bg-violet-50 font-semibold tabular-nums text-violet-800 dark:bg-violet-950/40 dark:text-violet-200" : undefined}
          restrict="decimal"
          readOnly
          value={form.sbRoi}
          error={errors.sbRoi}
          placeholder={t("form.sb.roiPlaceholder")}
          onChange={(sbRoi) => onChange({ sbRoi, sbRoiTouched: true })}
        />
        {showAccountNo ? (
          <TextField
            label={t("form.sb.accountNo")}
            restrict="digits"
            value={form.sbAccountNo}
            maxLength={5}
            disabled={locked}
            error={errors.sbAccountNo}
            placeholder={t("form.sb.accountNoPlaceholder")}
            hint={t("form.sb.accountNoHint")}
            onChange={(sbAccountNo) => onChange({ sbAccountNo })}
          />
        ) : null}
        <TextField
          label={t("form.sb.refAcNo")}
          value={form.sbRefAcNo}
          maxLength={15}
          error={errors.sbRefAcNo}
          onChange={(sbRefAcNo) => onChange({ sbRefAcNo: sbRefAcNo.toUpperCase() })}
        />
        <TextField
          label={t("form.sb.cbsAcNo")}
          value={form.sbCbsAcNo}
          maxLength={25}
          error={errors.sbCbsAcNo}
          onChange={(sbCbsAcNo) => onChange({ sbCbsAcNo: sbCbsAcNo.toUpperCase() })}
        />
      </div>
      <fieldset className={`flex flex-col gap-4 rounded-xl border p-4 ${savingsWorkspace ? "border-emerald-200 bg-emerald-50/40 dark:border-emerald-900 dark:bg-emerald-950/20" : "border-border"}`} disabled={locked}>
        <legend className="px-1 text-xs font-semibold text-slate-600">
          {t("form.sb.openingSection")}
        </legend>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <TextField
            label={t("form.sb.opening")}
            inputClassName={savingsWorkspace ? "font-semibold tabular-nums text-emerald-800 dark:text-emerald-200" : undefined}
            restrict="decimal"
            value={form.sbOpening}
            error={errors.sbOpening}
            placeholder="0"
            hint={minBalanceHint}
            onChange={(sbOpening) => onChange({ sbOpening })}
          />
          <SelectField
            label={t("form.sb.paymentMode")}
            value={form.sbPaymentModeCd}
            searchable={false}
            disabled={locked || !hasOpening}
            placeholder={t("form.sb.paymentMode")}
            searchPlaceholder={tUi("selectSearch")}
            emptyMessage={tUi("selectEmpty")}
            onChange={(sbPaymentModeCd) =>
              onChange({
                sbPaymentModeCd,
                sbUtrNo:
                  Number(sbPaymentModeCd) === PAYMENT_MODE_BANK_TRANSFER
                    ? form.sbUtrNo
                    : "",
              })
            }
            options={
              paymentModes.length > 0
                ? [...paymentModes]
                    .filter(
                      (option) =>
                        option.isActive &&
                        SB_PAYMENT_MODES.some((code) => code === option.optCode),
                    )
                    .sort((left, right) => left.optCode - right.optCode)
                    .map((option) => ({
                      value: String(option.optCode),
                      label: option.optDescription,
                    }))
                : [{ value: String(PAYMENT_MODE_CASH), label: t("form.sb.cash") }]
            }
          />
          {hasOpening && Number(form.sbPaymentModeCd) === PAYMENT_MODE_BANK_TRANSFER ? (
            <div className="sm:col-span-2">
              <TextField
                label={t("form.sb.utr")}
                required
                value={form.sbUtrNo}
                maxLength={25}
                disabled={locked}
                error={errors.sbUtrNo}
                placeholder={t("form.sb.utrPlaceholder")}
                hint={t("form.sb.utrHint")}
                onChange={(sbUtrNo) => onChange({ sbUtrNo: sbUtrNo.toUpperCase() })}
              />
            </div>
          ) : null}
          <TextAreaField
            className="sm:col-span-2"
            label={t("form.sb.remarks")}
            value={form.sbRemarks}
            maxLength={250}
            rows={2}
            disabled={locked || !hasOpening}
            error={errors.sbRemarks}
            placeholder={t("form.sb.remarksPlaceholder")}
            onChange={(sbRemarks) => onChange({ sbRemarks })}
          />
        </div>
        <p className={savingsWorkspace ? "flex items-start gap-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800 dark:bg-amber-950/40 dark:text-amber-200" : "text-xs text-muted"}>{savingsWorkspace && <Info className="h-4 w-4 shrink-0" aria-hidden />}{t("form.sb.openingHint")}</p>
      </fieldset>
    </div>
  );
}
