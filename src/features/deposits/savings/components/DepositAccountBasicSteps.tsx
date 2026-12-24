"use client";

import { useState, type ReactNode } from "react";
import { Banknote, ChevronDown, ChevronUp, TrendingUp, Wallet } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { DateField, FormField, SelectField, TextField } from "@/components/ui/Form";
import { Select } from "@/components/ui/Select";
import { Link } from "@/i18n/navigation";
import { DepositCustomerField } from "@/features/lookups";
import type { ApplOption } from "@/features/master/appl-options";
import {
  CUST_TYPE_GROUP,
  CUST_TYPE_INDIVIDUAL,
  SPECIAL_SENIOR,
} from "../deposit-account.constants";
import { isOpModeAllowed, isSpecialAllowed } from "../deposit-account.rules";
import type {
  DepositAccount,
  DepositCustomer,
  DepositProductScheme,
  DepositProductType,
} from "../types/deposit-account.types";
import type { FormState } from "../utils/deposit-account-payload";

export function DepositAccountFormSection({
  layout,
  id,
  title,
  required = false,
  trailing,
  collapsible = false,
  defaultExpanded = true,
  children,
}: {
  layout: "dialog" | "page";
  id: string;
  title: string;
  required?: boolean;
  trailing?: ReactNode;
  collapsible?: boolean;
  defaultExpanded?: boolean;
  children: ReactNode;
}) {
  const t = useTranslations("deposits.savings.form");
  const [expanded, setExpanded] = useState(defaultExpanded);
  if (layout === "dialog") {
    return (
      <>
        {trailing ? <div className="mb-3">{trailing}</div> : null}
        {children}
      </>
    );
  }
  const toggleLabel = expanded
    ? t("collapseSection", { section: title })
    : t("expandSection", { section: title });
  const headerTrailing = collapsible ? (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      icon={expanded ? ChevronUp : ChevronDown}
      aria-expanded={expanded}
      aria-controls={id}
      aria-label={toggleLabel}
      onClick={() => setExpanded((value) => !value)}
    >
      {expanded ? t("collapse") : t("expand")}
    </Button>
  ) : trailing;
  return (
    <Card
      title={title}
      required={required}
      className={collapsible && !expanded ? "[&>div:first-child]:!mb-0" : undefined}
      trailing={headerTrailing}
    >
      <div
        id={id}
        hidden={collapsible && !expanded}
        className={collapsible && !expanded ? "hidden" : "scroll-mt-24 flex flex-col gap-3"}
      >
        {children}
      </div>
    </Card>
  );
}

function CustomerKycAlerts({
  mode,
  hasCustomer,
  custTypeCd,
  kycStatus,
  kycBlocked,
  missingKycText,
}: {
  mode: "create" | "edit";
  hasCustomer: boolean;
  custTypeCd: number;
  kycStatus: "idle" | "loading" | "allowed" | "blocked";
  kycBlocked: boolean;
  missingKycText: string;
}) {
  const t = useTranslations("deposits.savings");
  return (
    <>
      {mode === "create" && hasCustomer && kycStatus === "loading" ? (
        <Alert tone="info">{t("form.kycChecking")}</Alert>
      ) : null}
      {kycBlocked ? (
        <Alert tone="error" title={t("form.kycNeededTitle")}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{t("form.kycNeeded", { documents: missingKycText })}</span>
            <Link
              href={
                custTypeCd === CUST_TYPE_GROUP
                  ? "/onboarding/group-management"
                  : "/customer-kyc"
              }
              className="font-semibold underline underline-offset-2 hover:opacity-80"
            >
              {t("form.kycCompleteLink")}
            </Link>
          </div>
        </Alert>
      ) : null}
    </>
  );
}

export function DepositAccountProductStep({
  mode,
  isTerm,
  locked,
  account,
  form,
  products,
  productsLoading,
  productsError,
  selectedProduct,
  selectedScheme,
  schemeOptions,
  fieldErrors,
  kycStatus,
  kycBlocked,
  missingKycText,
  onRetryProducts,
  onSelectProduct,
  onSelectScheme,
  savingsWorkspace = false,
}: {
  mode: "create" | "edit";
  isTerm: boolean;
  locked: boolean;
  account: DepositAccount | null;
  form: FormState;
  products: DepositProductType[];
  productsLoading: boolean;
  productsError: boolean;
  selectedProduct: DepositProductType | null;
  selectedScheme: DepositProductScheme | null;
  schemeOptions: { value: string; label: string }[];
  fieldErrors: Record<string, string>;
  kycStatus: "idle" | "loading" | "allowed" | "blocked";
  kycBlocked: boolean;
  missingKycText: string;
  onRetryProducts: () => void;
  onSelectProduct: (product: DepositProductType) => void;
  onSelectScheme: (schemeId: string) => void;
  savingsWorkspace?: boolean;
}) {
  const t = useTranslations("deposits.savings");
  const tUi = useTranslations("ui");
  const tCommon = useTranslations("common");
  const format = useFormatter();

  return (
    <div className="flex flex-col gap-4">
      {locked ? <p className="text-xs text-muted">{t("form.lockedHint")}</p> : null}
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
        <FormField label={t("form.productType")} required error={fieldErrors.prodTypeCd}>
          <div className="min-w-0 space-y-2">
            <Select
              aria-label={t("form.productType")}
              aria-invalid={Boolean(fieldErrors.prodTypeCd)}
              disabled={locked || productsLoading || productsError || products.length === 0}
              placeholder={productsLoading ? tUi("loading") : undefined}
              clearable={false}
              value={form.prodTypeCd}
              onChange={(value) => {
                const product = products.find((item) => String(item.prodTypeCd) === value);
                if (product && value !== form.prodTypeCd) onSelectProduct(product);
              }}
              options={[
                ...(form.prodTypeCd && !selectedProduct && account?.prodTypeDesc
                  ? [{ value: form.prodTypeCd, label: account.prodTypeDesc, disabled: true }]
                  : []),
                ...products.map((product) => ({
                  value: String(product.prodTypeCd),
                  label: `${product.prodTypeDesc} · ${
                    product.schemes.length
                      ? t("form.schemeCount", { count: product.schemes.length })
                      : t("form.noActiveScheme")
                  }`,
                  disabled:
                    product.schemes.length === 0 &&
                    form.prodTypeCd !== String(product.prodTypeCd),
                })),
              ]}
            />
            {productsError ? (
              <div className="flex flex-wrap items-center gap-2">
                <Alert tone="error">
                  {isTerm ? t("form.term.productsError") : t("form.productsError")}
                </Alert>
                <Button variant="secondary" size="sm" onClick={onRetryProducts}>
                  {tCommon("retry")}
                </Button>
              </div>
            ) : !productsLoading && products.length === 0 ? (
              <p className="text-sm text-muted">
                {isTerm ? t("form.term.productsEmpty") : t("form.productsEmpty")}
              </p>
            ) : null}
          </div>
        </FormField>
        <SelectField
          label={t("form.scheme")}
          required
          disabled={locked || !form.prodTypeCd}
          value={form.schemeId}
          error={fieldErrors.schemeId}
          placeholder={
            isTerm ? t("form.term.schemePlaceholder") : t("form.schemePlaceholder")
          }
          searchPlaceholder={tUi("selectSearch")}
          emptyMessage={tUi("selectEmpty")}
          hint={form.prodTypeCd ? undefined : t("form.schemeHint")}
          onChange={onSelectScheme}
          options={schemeOptions}
        />
      </div>
      {selectedScheme && isTerm ? (
        <dl className="grid gap-2 rounded-lg border border-border bg-surface-muted p-3 text-sm sm:grid-cols-2"><div><dt className="text-xs text-muted">{t("form.scheme")}</dt><dd className="break-words font-semibold text-foreground">{[selectedScheme.schemeCode, selectedScheme.schemeName].filter(Boolean).join(" · ")}</dd></div><div><dt className="text-xs text-muted">{t("form.productType")}</dt><dd className="font-semibold text-foreground">{selectedProduct?.prodTypeDesc || t("dash")}</dd></div><div className="sm:col-span-2"><dt className="text-xs text-muted">{t("form.schemeInterest")}</dt><dd className="text-foreground">{[selectedScheme.inttTypeDesc, selectedScheme.inttPayoutDesc].filter(Boolean).join(" · ") || t("dash")}</dd></div></dl>
      ) : selectedScheme && savingsWorkspace ? (
        <div className="space-y-2"><dl className="grid gap-2 sm:grid-cols-3">
          <div className="rounded-lg bg-violet-50 p-3 dark:bg-violet-950/40"><dt className="flex items-center gap-1 text-xs text-muted"><TrendingUp className="h-4 w-4" aria-hidden />{t("form.sb.roi")}</dt><dd className="mt-1 font-semibold tabular-nums text-violet-800 dark:text-violet-200">{selectedScheme.roiPercent != null ? `${format.number(selectedScheme.roiPercent, { maximumFractionDigits: 2 })}%` : t("dash")}</dd></div>
          <div className="rounded-lg bg-cyan-50 p-3 dark:bg-cyan-950/40"><dt className="flex items-center gap-1 text-xs text-muted"><Wallet className="h-4 w-4" aria-hidden />{t("form.schemeMinBalance")}</dt><dd className="mt-1 font-semibold tabular-nums text-cyan-800 dark:text-cyan-200">{selectedScheme.minBalance != null ? format.number(selectedScheme.minBalance, { style: "currency", currency: "INR", minimumFractionDigits: 2 }) : t("dash")}</dd></div>
          <div className={`rounded-lg p-3 ${selectedScheme.withdAllow ? "bg-emerald-50 dark:bg-emerald-950/40" : "bg-amber-50 dark:bg-amber-950/40"}`}><dt className="flex items-center gap-1 text-xs text-muted"><Banknote className="h-4 w-4" aria-hidden />{t("form.schemeWithdrawal")}</dt><dd className="mt-1 font-semibold text-foreground">{selectedScheme.withdAllow ? t("form.withdrawalAllowed") : t("form.withdrawalBlocked")}</dd></div>
        </dl><p className="text-xs text-muted">{[selectedScheme.inttTypeDesc, selectedScheme.inttPayoutDesc].filter(Boolean).join(" · ") || t("dash")}</p></div>
      ) : selectedScheme ? (
        <dl className="grid gap-2 rounded-xl border border-border bg-surface-muted p-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs font-semibold text-slate-600">
              {t("form.schemeInterest")}
            </dt>
            <dd className="text-slate-800">
              {[selectedScheme.inttTypeDesc, selectedScheme.inttPayoutDesc]
                .filter(Boolean)
                .join(" · ") || t("dash")}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-600">
              {t("form.schemeMinBalance")}
            </dt>
            <dd className="tabular-nums text-slate-800">
              {selectedScheme.minBalance != null
                ? format.number(selectedScheme.minBalance, {
                    style: "currency",
                    currency: "INR",
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })
                : t("dash")}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-600">
              {t("form.schemeWithdrawal")}
            </dt>
            <dd className="text-slate-800">
              {selectedScheme.withdAllow
                ? t("form.withdrawalAllowed")
                : t("form.withdrawalBlocked")}
            </dd>
          </div>
        </dl>
      ) : null}
      <CustomerKycAlerts
        mode={mode}
        hasCustomer={Boolean(form.customer)}
        custTypeCd={form.custTypeCd}
        kycStatus={kycStatus}
        kycBlocked={kycBlocked}
        missingKycText={missingKycText}
      />
    </div>
  );
}

export function DepositAccountCustomerStep({
  mode,
  isTerm,
  locked,
  requiredCustType,
  custTypes,
  form,
  anchorLabel,
  fieldErrors,
  kycStatus,
  kycBlocked,
  missingKycText,
  onSelectCustType,
  onSelectCustomer,
  savingsWorkspace = false,
}: {
  mode: "create" | "edit";
  isTerm: boolean;
  locked: boolean;
  requiredCustType: number | null;
  custTypes: ApplOption[];
  form: FormState;
  anchorLabel: string;
  fieldErrors: Record<string, string>;
  kycStatus: "idle" | "loading" | "allowed" | "blocked";
  kycBlocked: boolean;
  missingKycText: string;
  onSelectCustType: (custTypeCd: number) => void;
  onSelectCustomer: (customer: DepositCustomer | null) => void;
  savingsWorkspace?: boolean;
}) {
  const t = useTranslations("deposits.savings");

  return (
    <div className="flex flex-col gap-4">
      {requiredCustType == null && form.prodTypeCd ? (
        <fieldset disabled={locked}>
          <legend className="mb-2 text-xs font-semibold text-slate-600">
            {t("form.customerType")}
          </legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {(custTypes.length > 0
              ? [...custTypes].sort((left, right) => right.optCode - left.optCode)
              : [
                  { optCode: CUST_TYPE_INDIVIDUAL, optDescription: t("form.individual") },
                  { optCode: CUST_TYPE_GROUP, optDescription: t("form.group") },
                ]
            ).map((option) => (
              <label
                key={option.optCode}
                className="inline-flex cursor-pointer items-center gap-2 text-sm text-slate-800"
              >
                <input
                  autoComplete="off"
                  type="radio"
                  name="customer-type"
                  checked={form.custTypeCd === option.optCode}
                  onChange={() => onSelectCustType(option.optCode)}
                />
                {option.optDescription}
              </label>
            ))}
          </div>
        </fieldset>
      ) : (
        <p className="text-xs text-muted">
          {form.prodTypeCd
            ? t("form.customerTypeFixed", {
                type:
                  form.custTypeCd === CUST_TYPE_GROUP
                    ? t("form.group")
                    : t("form.individual"),
              })
            : t("form.customerAfterProduct")}
        </p>
      )}
      {locked ? <p className="text-xs text-muted">{t("form.lockedHint")}</p> : null}
      <DepositCustomerField
        kind={form.custTypeCd === CUST_TYPE_GROUP ? "group" : "member"}
        savingsSchemeId={mode === "create" && !isTerm && form.custTypeCd === CUST_TYPE_INDIVIDUAL && form.schemeId ? Number(form.schemeId) : undefined}
        termSchemeId={mode === "create" && isTerm && form.custTypeCd === CUST_TYPE_INDIVIDUAL && form.schemeId ? Number(form.schemeId) : undefined}
        label={t("form.customer")}
        customer={form.customer}
        disabled={locked || !form.prodTypeCd || (mode === "create" && form.custTypeCd === CUST_TYPE_INDIVIDUAL && !form.schemeId)}
        error={fieldErrors.custIdPrimary}
        onChange={onSelectCustomer}
      />
      {form.customer ? (
        <dl className="grid gap-2 rounded-xl border border-border bg-surface-muted p-3 text-sm sm:grid-cols-3">
          {savingsWorkspace && <div className="min-w-0 sm:col-span-3"><dt className="text-xs text-muted">{t("form.customer")}</dt><dd className="break-words font-semibold text-foreground">{form.customer.name}{form.customer.refCode ? ` · ${form.customer.refCode}` : ""} <span className="font-normal text-muted">· {form.custTypeCd === CUST_TYPE_GROUP ? t("form.group") : t("form.individual")}</span></dd></div>}
          <div>
            <dt className="text-xs font-semibold text-slate-600">
              {t("form.customerCardBranch")}
            </dt>
            <dd className="text-slate-800">{form.customer.branchName || t("dash")}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-600">
              {t("form.customerCardFo")}
            </dt>
            <dd className="text-slate-800">{form.customer.foName || t("dash")}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold text-slate-600">
              {form.custTypeCd === CUST_TYPE_GROUP
                ? t("form.formationDate")
                : t("form.joiningDate")}
            </dt>
            <dd className="text-slate-800">{anchorLabel}</dd>
          </div>
        </dl>
      ) : null}
      <CustomerKycAlerts
        mode={mode}
        hasCustomer={Boolean(form.customer)}
        custTypeCd={form.custTypeCd}
        kycStatus={kycStatus}
        kycBlocked={kycBlocked}
        missingKycText={missingKycText}
      />
    </div>
  );
}

export function DepositAccountHoldersStep({
  form,
  opModes,
  categories,
  age,
  groupMultiSignatorySwitch,
  singleSignatoryOptions,
  joints,
  shownHolder,
  fieldErrors,
  onPatch,
  onSelectMode,
  onSelectSingleSignatory,
  onClearJointError,
}: {
  form: FormState;
  opModes: ApplOption[];
  categories: ApplOption[];
  age: number | null;
  groupMultiSignatorySwitch: boolean;
  singleSignatoryOptions: { value: string; label: string }[];
  joints: { joint1: boolean; joint2: boolean; joint2Required: boolean };
  shownHolder: string;
  fieldErrors: Record<string, string>;
  onPatch: (partial: Partial<FormState>) => void;
  onSelectMode: (opModeCd: string) => void;
  onSelectSingleSignatory: (singleSignatoryId: string) => void;
  onClearJointError: (field: "custIdJoint1" | "custIdJoint2") => void;
}) {
  const t = useTranslations("deposits.savings");
  const tUi = useTranslations("ui");

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <SelectField
          label={t("form.operationMode")}
          required
          value={form.opModeCd}
          error={fieldErrors.opModeCd}
          placeholder={t("form.operationMode")}
          searchPlaceholder={tUi("selectSearch")}
          emptyMessage={tUi("selectEmpty")}
          onChange={onSelectMode}
          options={opModes.map((option) => ({
            value: String(option.optCode),
            label: option.optDescription,
            disabled: !isOpModeAllowed(form.custTypeCd, option.optCode),
          }))}
        />
        <SelectField
          label={t("form.specialCategory")}
          value={form.specialCatgCd}
          error={fieldErrors.specialCatgCd}
          placeholder={t("form.specialCategory")}
          searchPlaceholder={tUi("selectSearch")}
          emptyMessage={tUi("selectEmpty")}
          onChange={(specialCatgCd) => onPatch({ specialCatgCd })}
          options={categories.map((option) => {
            const seniorBlocked =
              option.optCode === SPECIAL_SENIOR && age != null && age < 60;
            return {
              value: String(option.optCode),
              label: seniorBlocked
                ? `${option.optDescription} · ${t("form.seniorHint")}`
                : option.optDescription,
              disabled: !isSpecialAllowed(form.custTypeCd, option.optCode, age),
            };
          })}
        />
      </div>
      {groupMultiSignatorySwitch ? (
        <SelectField
          label={t("form.singleSignatory")}
          required
          searchable={false}
          value={form.singleSignatoryId}
          error={fieldErrors.singleSignatoryId}
          hint={t("form.singleSignatoryHint")}
          placeholder={t("form.singleSignatoryPlaceholder")}
          searchPlaceholder={tUi("selectSearch")}
          emptyMessage={tUi("selectEmpty")}
          onChange={onSelectSingleSignatory}
          options={singleSignatoryOptions}
        />
      ) : null}
      {joints.joint1 ? (
        <DepositCustomerField
          kind="member"
          label={t("form.joint1")}
          required
          customer={form.joint1}
          excludeIds={[form.customer?.id, form.joint2?.id].filter(
            (id): id is number => id != null,
          )}
          error={fieldErrors.custIdJoint1}
          onChange={(joint1) => {
            onPatch({
              joint1,
              joint2: joint1 && form.joint2?.id === joint1.id ? null : form.joint2,
            });
            onClearJointError("custIdJoint1");
          }}
        />
      ) : null}
      {joints.joint2 ? (
        <DepositCustomerField
          kind="member"
          label={t("form.joint2")}
          required={joints.joint2Required}
          customer={form.joint2}
          excludeIds={[form.customer?.id, form.joint1?.id].filter(
            (id): id is number => id != null,
          )}
          error={fieldErrors.custIdJoint2}
          onChange={(joint2) => {
            onPatch({ joint2 });
            onClearJointError("custIdJoint2");
          }}
        />
      ) : null}
      <TextField
        label={t("form.holderName")}
        value={shownHolder}
        maxLength={300}
        readOnly
        error={fieldErrors.holderName}
        hint={t("form.holderNameHint")}
      />
    </div>
  );
}

export function DepositAccountApplicationStep({
  locked,
  businessDate,
  form,
  effectiveBranchId,
  branchOptions,
  officers,
  fieldErrors,
  onPatch,
  onBranchChange,
}: {
  locked: boolean;
  businessDate: string;
  form: FormState;
  effectiveBranchId: number | null;
  branchOptions: { value: string; label: string }[];
  officers: { value: string; label: string }[];
  fieldErrors: Record<string, string>;
  onPatch: (partial: Partial<FormState>) => void;
  onBranchChange: (branchId: string) => void;
}) {
  const t = useTranslations("deposits.savings");
  const tUi = useTranslations("ui");

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <DateField
        label={t("form.applDate")}
        required
        value={form.applDate}
        min={form.customer?.anchorDate || undefined}
        max={businessDate}
        error={fieldErrors.applDate}
        onChange={(applDate) => onPatch({ applDate, applDateTouched: true })}
      />
      <SelectField
        label={t("form.branch")}
        required
        value={effectiveBranchId != null ? String(effectiveBranchId) : ""}
        error={fieldErrors.branchId}
        placeholder={t("form.branchPlaceholder")}
        searchPlaceholder={tUi("selectSearch")}
        emptyMessage={tUi("selectEmpty")}
        disabled={locked}
        onChange={onBranchChange}
        options={branchOptions}
      />
      <SelectField
        label={t("form.fieldOfficer")}
        value={form.foId}
        error={fieldErrors.foId}
        placeholder={t("form.fieldOfficerPlaceholder")}
        searchPlaceholder={tUi("selectSearch")}
        emptyMessage={tUi("selectEmpty")}
        disabled={effectiveBranchId == null}
        onChange={(foId) => onPatch({ foId })}
        options={[{ value: "", label: t("form.fieldOfficerPlaceholder") }, ...officers]}
      />
    </div>
  );
}
