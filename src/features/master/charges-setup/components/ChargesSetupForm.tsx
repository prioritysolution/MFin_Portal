"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Save } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { PageToast } from "@/components/ui/PageToast";
import { Button } from "@/components/ui/Button";
import { CheckboxField, SelectField, TextField } from "@/components/ui/Form";
import type { ApplOption } from "@/features/master/appl-options";
import type { AcctLedger } from "@/features/master/acct-ledger/types/acct-ledger.types";
import {
  FIGURE_FIXED_OPT_CODE,
  FIGURE_PERCENT_OPT_CODE,
  isDepositThresholdChargeType,
} from "../constants";
import { chargeSetupSaveInputSchema } from "../schemas/charges-setup.schema";
import type {
  ChargeKind,
  ChargeSetup,
  ChargeSetupSaveInput,
} from "../types/charges-setup.types";

type ChargesSetupFormProps = {
  open: boolean;
  mode: "create" | "edit";
  kind: ChargeKind;
  charge: ChargeSetup | null;
  chargeTypeOptions: ApplOption[];
  chargeTypeError: boolean;
  figureOptions: ApplOption[];
  duringOptions: ApplOption[];
  ledgers: AcctLedger[];
  saving: boolean;
  errorMessage?: string | null;
  serverFieldErrors?: Record<string, string>;
  onClose: () => void;
  onSubmit: (input: ChargeSetupSaveInput) => Promise<void> | void;
};

type FormState = {
  chargeName: string;
  chargeRate: string;
  figureCd: string;
  maxAmount: string;
  minBalance: string;
  periodBased: string;
  taxPercent: string;
  duringCd: string;
  chargesGl: string;
  isRefundable: boolean;
  isActive: boolean;
};

const MIN_BALANCE_MAX = 999999.99;
const PERIOD_DAYS_MAX = 32767;

function sanitizePositiveDecimal(value: string): string {
  const noSign = value.replace(/-/g, "");
  const dotIndex = noSign.indexOf(".");
  if (dotIndex === -1) return noSign;
  const whole = dotIndex === 0 ? "0" : noSign.slice(0, dotIndex);
  const decimals = noSign.slice(dotIndex + 1).replace(/\./g, "").slice(0, 2);
  return `${whole}.${decimals}`;
}

function toFormState(charge: ChargeSetup | null): FormState {
  if (!charge) {
    return {
      chargeName: "",
      chargeRate: "",
      figureCd: "",
      maxAmount: "",
      minBalance: "",
      periodBased: "",
      taxPercent: "",
      duringCd: "",
      chargesGl: "",
      isRefundable: false,
      isActive: true,
    };
  }
  return {
    chargeName: charge.chargeName,
    chargeRate: charge.chargeRate != null ? String(charge.chargeRate) : "",
    figureCd: charge.figureCd != null ? String(charge.figureCd) : "",
    maxAmount: charge.maxAmount != null ? String(charge.maxAmount) : "",
    minBalance: charge.minBalance != null ? String(charge.minBalance) : "",
    periodBased: charge.periodBased != null ? String(charge.periodBased) : "",
    taxPercent: String(charge.taxPercent),
    duringCd: charge.duringCd != null ? String(charge.duringCd) : "",
    chargesGl: charge.chargesGl != null ? String(charge.chargesGl) : "",
    isRefundable: charge.isRefundable,
    isActive: charge.isActive,
  };
}

export function ChargesSetupForm({
  open,
  mode,
  kind,
  charge,
  chargeTypeOptions,
  chargeTypeError,
  figureOptions,
  duringOptions,
  ledgers,
  saving,
  errorMessage,
  serverFieldErrors,
  onClose,
  onSubmit,
}: ChargesSetupFormProps) {
  const t = useTranslations("master.chargesSetup");
  const formKey =
    mode === "edit" ? `edit-${charge?.chargeId ?? 0}` : `create-${kind}`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === "create" ? t("createTitle") : t("editTitle")}
      size="md"
      footer={
        <>
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={saving}
          >
            {t("cancel")}
          </Button>
          <Button
            type="submit"
            form="charges-setup-form"
            icon={Save}
            disabled={saving}
          >
            {saving ? t("saving") : t("save")}
          </Button>
        </>
      }
    >
      <ChargesSetupFormBody
        key={formKey}
        mode={mode}
        kind={kind}
        charge={charge}
        chargeTypeOptions={chargeTypeOptions}
        chargeTypeError={chargeTypeError}
        figureOptions={figureOptions}
        duringOptions={duringOptions}
        ledgers={ledgers}
        errorMessage={errorMessage}
        serverFieldErrors={serverFieldErrors}
        onSubmit={onSubmit}
      />
    </Modal>
  );
}

function ChargesSetupFormBody({
  mode,
  kind,
  charge,
  chargeTypeOptions,
  chargeTypeError,
  figureOptions,
  duringOptions,
  ledgers,
  errorMessage,
  serverFieldErrors = {},
  onSubmit,
}: {
  mode: "create" | "edit";
  kind: ChargeKind;
  charge: ChargeSetup | null;
  chargeTypeOptions: ApplOption[];
  chargeTypeError: boolean;
  figureOptions: ApplOption[];
  duringOptions: ApplOption[];
  ledgers: AcctLedger[];
  errorMessage?: string | null;
  serverFieldErrors?: Record<string, string>;
  onSubmit: (input: ChargeSetupSaveInput) => Promise<void> | void;
}) {
  const t = useTranslations("master.chargesSetup");
  const tUi = useTranslations("ui");
  const [form, setForm] = useState<FormState>(() => toFormState(charge));
  const [editPricing, setEditPricing] = useState(kind === "deposit");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [dismissedServerErrors, setDismissedServerErrors] = useState<
    Record<string, boolean>
  >({});
  const [chargeType, setChargeType] = useState(
    () => charge?.chargeType != null ? String(charge.chargeType) : "",
  );
  const [chargeTypeChanged, setChargeTypeChanged] = useState(false);
  const [isAdjustable, setIsAdjustable] = useState(() => charge?.isAdjustable === true);
  const [adjustableChanged, setAdjustableChanged] = useState(false);
  const selectedLedger = ledgers.find((ledger) => String(ledger.ledgerId) === form.chargesGl);
  const adjustableEligible = selectedLedger?.adjustableEligible === true;
  const duringLabel =
    kind === "loan" ? t("fields.deductDuringCd") : t("fields.chargesDuringCd");
  const selectedTypeCode = chargeType !== "" ? Number(chargeType) : null;
  const isActivationType =
    kind === "deposit" && isDepositThresholdChargeType(selectedTypeCode);
  const showLoanMaxAmount = kind === "loan";

  function resolvedError(key: string): string | undefined {
    if (fieldErrors[key]) return fieldErrors[key];
    if (!dismissedServerErrors[key] && serverFieldErrors[key]) {
      return serverFieldErrors[key];
    }
    return undefined;
  }

  function updateField<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setFieldErrors((current) => ({ ...current, [key]: "" }));
    setDismissedServerErrors((current) => ({ ...current, [key]: true }));
  }

  const figureSelectOptions = useMemo(() => {
    const options = figureOptions.map((option) => ({
      value: String(option.optCode),
      label: option.optDescription,
    }));
    if (
      form.figureCd &&
      !options.some((option) => option.value === form.figureCd)
    ) {
      options.push({
        value: form.figureCd,
        label: charge?.figureDesc || form.figureCd,
      });
    }
    return options;
  }, [charge?.figureDesc, figureOptions, form.figureCd]);

  const duringSelectOptions = useMemo(() => {
    const options = duringOptions.map((option) => ({
      value: String(option.optCode),
      label: option.optDescription,
    }));
    if (
      form.duringCd &&
      !options.some((option) => option.value === form.duringCd)
    ) {
      options.push({
        value: form.duringCd,
        label: charge?.duringDesc || form.duringCd,
      });
    }
    return options;
  }, [charge?.duringDesc, duringOptions, form.duringCd]);

  const ledgerSelectOptions = useMemo(() => {
    const options = [
      { value: "", label: t("placeholders.ledgerNone") },
      ...ledgers.map((ledger) => ({
        value: String(ledger.ledgerId),
        label: `${ledger.ledgerName} (${ledger.ledgerCode})`,
      })),
    ];
    if (
      charge?.chargesGl &&
      !options.some((option) => option.value === String(charge.chargesGl))
    ) {
      options.push({
        value: String(charge.chargesGl),
        label: charge.chargesGlName
          ? `${charge.chargesGlName}${charge.chargesGlCode ? ` (${charge.chargesGlCode})` : ""}`
          : String(charge.chargesGl),
        ...(kind === "deposit" ? { disabled: true } : {}),
      });
    }
    return options;
  }, [charge, ledgers, t, kind]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFieldErrors({});
    setDismissedServerErrors({});
    if (kind === "loan" && isAdjustable && !adjustableEligible) {
      setFieldErrors({ chargesGl: t("adjustableIneligible") });
      return;
    }

    const payload: ChargeSetupSaveInput = {
      chargeId: mode === "edit" ? charge?.chargeId : undefined,
      chargeName: form.chargeName.trim(),
      ...(kind === "deposit" && (mode === "create" ? chargeType !== "" : chargeTypeChanged)
        ? { chargeType: chargeType !== "" ? Number(chargeType) : null }
        : {}),
      ...(editPricing ? {
        chargeRate: form.chargeRate !== "" ? Number(form.chargeRate) : Number.NaN,
        figureCd: form.figureCd !== "" ? Number(form.figureCd) : 0,
        ...(kind === "loan"
          ? { maxAmount: showLoanMaxAmount && form.maxAmount !== "" ? Number(form.maxAmount) : null }
          : {}),
        taxPercent: form.taxPercent !== "" ? Number(form.taxPercent) : 0,
      } : {}),
      ...(isActivationType
        ? {
            minBalance: form.minBalance.trim() !== "" ? Number(form.minBalance) : Number.NaN,
            periodBased: form.periodBased.trim() !== "" ? Number(form.periodBased) : Number.NaN,
          }
        : {}),
      duringCd: form.duringCd !== "" ? Number(form.duringCd) : 0,
      chargesGl: form.chargesGl !== "" ? Number(form.chargesGl) : null,
      ...(kind === "loan" ? { isRefundable: form.isRefundable } : {}),
      ...(kind === "loan" && (mode === "create" ? isAdjustable : adjustableChanged)
        ? { isAdjustable }
        : {}),
      isActive: form.isActive,
    };

    const parsed = chargeSetupSaveInputSchema.safeParse(payload);
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      const percentTooHigh =
        Number(form.figureCd) === FIGURE_PERCENT_OPT_CODE &&
        Number(form.chargeRate) > 100;
      const maxBelowRate =
        kind === "loan" &&
        Number(form.figureCd) === FIGURE_FIXED_OPT_CODE &&
        form.maxAmount !== "" &&
        Number(form.maxAmount) < Number(form.chargeRate);
      setFieldErrors({
        chargeName: flat.chargeName ? t("errors.chargeName") : "",
        chargeRate: flat.chargeRate
          ? percentTooHigh
            ? t("errors.chargeRatePercent")
            : t("errors.chargeRate")
          : "",
        figureCd: flat.figureCd ? t("errors.figureCd") : "",
        maxAmount: flat.maxAmount
          ? maxBelowRate
            ? t("errors.maxAmountBelowRate")
            : t("errors.maxAmount")
          : "",
        minBalance: flat.minBalance ? t("errors.minBalance") : "",
        periodBased: flat.periodBased ? t("errors.periodBased") : "",
        taxPercent: flat.taxPercent ? t("errors.taxPercent") : "",
        duringCd: flat.duringCd ? t("errors.chargesDuringCd") : "",
        chargesGl: flat.chargesGl ? t("errors.chargesGl") : "",
      });
      return;
    }

    await onSubmit(parsed.data);
  }

  return (
    <form autoComplete="off"
      id="charges-setup-form"
      className="space-y-4"
      onSubmit={(event) => void handleSubmit(event)}
    >
      <PageToast message={errorMessage ?? null} tone="error" />
      {kind === "loan" ? <div className="rounded-lg border border-border bg-surface-muted/40 p-3">
        <CheckboxField label={t("catalogPricingLabel")} checked={editPricing} onChange={setEditPricing} />
        <p className="mt-1 text-xs text-muted">{t("catalogPricingHint")}</p>
      </div> : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <TextField
          label={t("fields.chargeName")}
          value={form.chargeName}
          required
          maxLength={100}
          placeholder={t("placeholders.chargeName")}
          error={resolvedError("chargeName")}
          onChange={(value) => updateField("chargeName", value)}
        />
        {kind === "deposit" ? (
          <SelectField
            label={t("chargeTypeLabel")}
            value={chargeType}
            searchable
            clearable
            placeholder={t("chargeTypeLabel")}
            searchPlaceholder={tUi("selectSearch")}
            emptyMessage={tUi("selectEmpty")}
            error={
              chargeTypeError
                ? t("chargeTypeLoadError")
                : resolvedError("chargeType")
            }
            options={[
              { value: "", label: t("placeholders.ledgerNone") },
              ...chargeTypeOptions.map((option) => ({
                value: String(option.optCode),
                label: option.optDescription,
              })),
              ...(chargeType && !chargeTypeOptions.some((option) => String(option.optCode) === chargeType)
                ? [{ value: chargeType, label: charge?.chargeTypeDesc || chargeType }]
                : []),
            ]}
            onChange={(value) => {
              setChargeType(value);
              setChargeTypeChanged(value !== (charge?.chargeType != null ? String(charge.chargeType) : ""));
              setFieldErrors((current) => ({
                ...current,
                chargeType: "",
                maxAmount: "",
                minBalance: "",
                periodBased: "",
              }));
              setDismissedServerErrors((current) => ({
                ...current,
                chargeType: true,
                maxAmount: true,
                minBalance: true,
                periodBased: true,
              }));
            }}
          />
        ) : null}
        {editPricing ? <>
        <TextField
          label={t("fields.chargeRate")}
          value={form.chargeRate}
          type="number"
          min={0}
          max={999999.99}
          step="0.01"
          required
          showRange={false}
          placeholder={t("placeholders.chargeRate")}
          error={resolvedError("chargeRate")}
          onChange={(value) => updateField("chargeRate", value)}
        />
        <SelectField
          label={t("fields.figureCd")}
          value={form.figureCd}
          required
          placeholder={t("placeholders.selectFigure")}
          searchPlaceholder={tUi("selectSearch")}
          emptyMessage={tUi("selectEmpty")}
          error={resolvedError("figureCd")}
          options={figureSelectOptions}
          onChange={(value) => updateField("figureCd", value)}
        />
        {isActivationType ? (
          <>
            <TextField
              label={t("fields.minBalance")}
              value={form.minBalance}
              type="text"
              inputMode="decimal"
              restrict="decimal"
              maxLength={9}
              required
              inputClassName="tabular-nums"
              trailing={<span className="pointer-events-none text-xs font-semibold text-muted">₹</span>}
              placeholder={t("placeholders.minBalance")}
              error={resolvedError("minBalance")}
              validate={(value, final) => {
                const trimmed = value.trim();
                if (!trimmed) return final ? t("errors.minBalance") : undefined;
                if (final && !/^\d+(\.\d{1,2})?$/.test(trimmed)) return t("errors.minBalance");
                if (!final && !/^\d*(\.\d{0,2})?$/.test(trimmed)) return t("errors.minBalance");
                const numeric = Number(trimmed);
                if (!Number.isFinite(numeric) || numeric < 0 || numeric > MIN_BALANCE_MAX) {
                  return t("errors.minBalance");
                }
                return undefined;
              }}
              onChange={(value) => updateField("minBalance", sanitizePositiveDecimal(value))}
            />
            <TextField
              label={t("fields.periodBased")}
              value={form.periodBased}
              type="text"
              inputMode="numeric"
              restrict="digits"
              maxLength={5}
              required
              inputClassName="tabular-nums pe-14"
              trailing={<span className="pointer-events-none text-xs font-semibold text-muted">{t("daysUnit")}</span>}
              placeholder={t("placeholders.periodBased")}
              error={resolvedError("periodBased")}
              validate={(value, final) => {
                const trimmed = value.trim();
                if (!trimmed) return final ? t("errors.periodBased") : undefined;
                if (!/^\d+$/.test(trimmed)) return t("errors.periodBased");
                const days = Number(trimmed);
                if (!Number.isInteger(days) || days < 1 || days > PERIOD_DAYS_MAX) {
                  return t("errors.periodBased");
                }
                return undefined;
              }}
              onChange={(value) => updateField("periodBased", value)}
            />
          </>
        ) : showLoanMaxAmount ? (
          <TextField
            label={t("fields.maxAmount")}
            value={form.maxAmount}
            type="number"
            min={0}
            max={999999.99}
            step="0.01"
            showRange={false}
            placeholder={t("placeholders.maxAmount")}
            error={resolvedError("maxAmount")}
            onChange={(value) => updateField("maxAmount", value)}
          />
        ) : null}
        <TextField
          label={t("fields.taxPercent")}
          value={form.taxPercent}
          type="number"
          min={0}
          max={100}
          step="0.01"
          showRange={false}
          placeholder={t("placeholders.taxPercent")}
          error={resolvedError("taxPercent")}
          onChange={(value) => updateField("taxPercent", value)}
        />
        </> : null}
        <SelectField
          label={duringLabel}
          value={form.duringCd}
          required
          placeholder={t("placeholders.selectDuring")}
          searchPlaceholder={tUi("selectSearch")}
          emptyMessage={tUi("selectEmpty")}
          error={resolvedError("duringCd")}
          options={duringSelectOptions}
          onChange={(value) => updateField("duringCd", value)}
        />
        <div className="sm:col-span-2">
          <SelectField
            label={t("fields.chargesGl")}
            value={form.chargesGl}
            placeholder={t("placeholders.selectLedger")}
            searchPlaceholder={tUi("selectSearch")}
            emptyMessage={tUi("selectEmpty")}
            error={resolvedError("chargesGl")}
            options={ledgerSelectOptions}
            onChange={(value) => updateField("chargesGl", value)}
          />
        </div>
      </div>

      {kind === "loan" ? (
        <div className="space-y-1">
          <CheckboxField
            label={t("fields.isRefundable")}
            checked={form.isRefundable}
            onChange={(checked) => updateField("isRefundable", checked)}
          />
          <p className="text-xs text-muted">{t("refundableHint")}</p>
        </div>
      ) : null}

      {kind === "loan" && (adjustableEligible || isAdjustable) ? (
        <div className="space-y-1">
          <CheckboxField
            label={t("adjustableLabel")}
            checked={isAdjustable}
            onChange={(checked) => {
              setIsAdjustable(checked);
              setAdjustableChanged(checked !== (charge?.isAdjustable === true));
            }}
          />
          {isAdjustable && !adjustableEligible ? (
            <p className="text-xs text-rose-700" role="alert">{t("adjustableIneligible")}</p>
          ) : null}
        </div>
      ) : null}

      <CheckboxField
        label={t("fields.isActive")}
        checked={form.isActive}
        onChange={(checked) => updateField("isActive", checked)}
      />
    </form>
  );
}
