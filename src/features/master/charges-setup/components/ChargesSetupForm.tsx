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
  DEPOSIT_DORMANT_ACTIVATION_TYPE_CODE,
  DEPOSIT_INACTIVE_ACTIVATION_TYPE_CODE,
  FIGURE_FIXED_OPT_CODE,
  FIGURE_PERCENT_OPT_CODE,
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
  taxPercent: string;
  duringCd: string;
  chargesGl: string;
  isRefundable: boolean;
  isActive: boolean;
};

function toFormState(charge: ChargeSetup | null): FormState {
  if (!charge) {
    return {
      chargeName: "",
      chargeRate: "",
      figureCd: "",
      maxAmount: "",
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
  const hideMaxAmount = mode === "create" && Number(form.figureCd) === FIGURE_FIXED_OPT_CODE;
  const selectedTypeCode = chargeType !== "" ? Number(chargeType) : null;
  const isActivationType =
    kind === "deposit" &&
    (selectedTypeCode === DEPOSIT_INACTIVE_ACTIVATION_TYPE_CODE ||
      selectedTypeCode === DEPOSIT_DORMANT_ACTIVATION_TYPE_CODE);
  const hasReadOnlyThresholdData =
    kind === "deposit" &&
    (charge?.minBalance != null || charge?.periodBased != null);

  function resolvedError(key: string): string | undefined {
    if (fieldErrors[key]) return fieldErrors[key];
    if (!dismissedServerErrors[key] && serverFieldErrors[key]) {
      return serverFieldErrors[key];
    }
    return undefined;
  }

  const minBalanceServerError =
    kind === "deposit" ? resolvedError("minBalance") : undefined;
  const periodBasedServerError =
    kind === "deposit" ? resolvedError("periodBased") : undefined;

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

    const payload: ChargeSetupSaveInput = {
      chargeId: mode === "edit" ? charge?.chargeId : undefined,
      chargeName: form.chargeName.trim(),
      ...(kind === "deposit" && (mode === "create" ? chargeType !== "" : chargeTypeChanged)
        ? { chargeType: chargeType !== "" ? Number(chargeType) : null }
        : {}),
      ...(editPricing ? {
        chargeRate: form.chargeRate !== "" ? Number(form.chargeRate) : Number.NaN,
        figureCd: form.figureCd !== "" ? Number(form.figureCd) : 0,
        maxAmount: !hideMaxAmount && form.maxAmount !== "" ? Number(form.maxAmount) : null,
        taxPercent: form.taxPercent !== "" ? Number(form.taxPercent) : 0,
      } : {}),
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
      {kind === "loan" ? <CheckboxField label={t("catalogPricingLabel")} checked={editPricing} onChange={setEditPricing} /> : null}
      {kind === "loan" ? <p className="text-xs text-muted">{t("catalogPricingHint")}</p> : null}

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
              setFieldErrors((current) => ({ ...current, chargeType: "" }));
              setDismissedServerErrors((current) => ({
                ...current,
                chargeType: true,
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
        {!hideMaxAmount ? (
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

      {isActivationType || hasReadOnlyThresholdData || minBalanceServerError || periodBasedServerError ? (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <p className="font-medium">{t("readOnlyThresholdTitle")}</p>
          <p className="mt-0.5 text-amber-800 dark:text-amber-300">
            {t("readOnlyThresholdNotice")}
          </p>
          {hasReadOnlyThresholdData ? (
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-amber-200/80 pt-2 dark:border-amber-900/60">
              <div>
                <span className="text-[11px] opacity-80">{t("fields.minBalance")}: </span>
                <span className="font-mono font-semibold tabular-nums">
                  {charge?.minBalance != null ? charge.minBalance : "—"}
                </span>
              </div>
              <div>
                <span className="text-[11px] opacity-80">{t("fields.periodBased")}: </span>
                <span className="font-mono font-semibold tabular-nums">
                  {charge?.periodBased != null ? charge.periodBased : "—"}
                </span>
              </div>
            </div>
          ) : null}
          {minBalanceServerError ? (
            <p className="mt-1.5 font-medium text-rose-700 dark:text-rose-300" role="alert">
              {minBalanceServerError}
            </p>
          ) : null}
          {periodBasedServerError ? (
            <p className="mt-1 font-medium text-rose-700 dark:text-rose-300" role="alert">
              {periodBasedServerError}
            </p>
          ) : null}
        </div>
      ) : null}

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
          {isAdjustable && selectedLedger?.adjustableEligible === false ? (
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
