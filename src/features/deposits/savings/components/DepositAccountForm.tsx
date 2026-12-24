"use client";

import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import { ArrowRight, Save } from "lucide-react";
import { useFormatter, useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { CheckboxField } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { PageToast } from "@/components/ui/PageToast";
import { useBusinessDay } from "@/features/auth/hooks/useBusinessDay";
import { bffGet } from "@/lib/client";
import { useDepositCustomerKycCheck } from "../hooks/useDepositCustomerKycCheck";
import { useDepositAccountLookups } from "../hooks/useDepositAccountLookups";
import { useDepositSchemeDetails } from "../hooks/useDepositSchemeDetails";
import {
  CUST_TYPE_GROUP,
  CUST_TYPE_INDIVIDUAL,
  OP_MODE_SINGLE,
  OP_MODE_SIGNATORY,
  PAYMENT_MODE_BANK_TRANSFER,
  PAYMENT_MODE_SB_ACCOUNT,
  SB_PAYMENT_MODES,
  SPECIAL_NORMAL,
  TD_PAYMENT_MODES,
  TD_PROD_RECURRING,
  TERM_DEPOSIT_TYPE,
  UTR_PATTERN,
} from "../deposit-account.constants";
import {
  accountFieldsLocked,
  ageOn,
  custTypeForProduct,
  holderPreview,
  isOpModeAllowed,
  isSpecialAllowed,
  jointVisibility,
  mapApiMessageToField,
  parseYmd,
  savingsFieldsLocked,
} from "../deposit-account.rules";
import {
  nomineeAge,
  nomineeErrorTarget,
  nomineeIssues,
  type NomineeDraft,
} from "../nominee-draft";
import {
  draftFromSignatory,
  emptySignatory,
  signatoryErrorTarget,
  signatoryIssues,
  signatoryLimit,
  signatoryPickerMode,
  type SignatoryDraft,
} from "../signatory-draft";
import {
  fullTermInstallments,
  needsSbCredit,
  takesInstallments,
  termIssues,
  termStartDate,
  type TermDraft,
  type TermIssue,
} from "../term-draft";
import type {
  DepositAccount,
  DepositAccountCreateInput,
  DepositAccountEditInput,
  DepositCustomer,
  DepositProductScheme,
  DepositProductType,
  DepositSignatory,
  DepositNomineeSave,
  DepositSignatorySave,
} from "../types/deposit-account.types";
import {
  buildDepositSubmissionPayload,
  emptyState,
  LAST_STEP,
  stateFromAccount,
  stepForField,
  TERM_FIELD_FOR_SB,
  type FormState,
  type Step,
} from "../utils/deposit-account-payload";
import {
  DepositAccountApplicationStep,
  DepositAccountCustomerStep,
  DepositAccountFormSection,
  DepositAccountHoldersStep,
  DepositAccountProductStep,
} from "./DepositAccountBasicSteps";
import {
  DepositAccountNomineeStep,
  RegisteredNomineeList,
} from "./DepositAccountNomineeStep";
import { DepositAccountSavingsStep } from "./DepositAccountSavingsStep";
import { DepositAccountSignatoryStep } from "./DepositAccountSignatoryStep";
import { DepositAccountSummaryStep } from "./DepositAccountSummaryStep";
import { SavingsOpeningOverview, SavingsOpeningProgress } from "./SavingsOpeningOverview";
import { TermMaturityProjection } from "./TermMaturityProjection";
import { formatDateDMY } from "@/lib/date-format";

const DepositAccountTermDetails = dynamic(
  () =>
    import("./DepositAccountTermDetails").then(
      (mod) => mod.DepositAccountTermDetails,
    ),
  { ssr: false },
);

type DepositAccountFormProps = {
  open: boolean;
  mode: "create" | "edit";
  account: DepositAccount | null;
  /** Posted transactions on the account; locks opening fields in edit mode. */
  transactionCount?: number;
  saving: boolean;
  errorMessage?: string | null;
  /** Dialog keeps the stepper. Page shows every block as a section. */
  layout?: "dialog" | "page";
  depositTypeCd?: number;
  onClose: () => void;
  onSubmit: (
    input: DepositAccountCreateInput | DepositAccountEditInput,
    nominees: DepositNomineeSave,
    signatories: DepositSignatorySave,
  ) => void;
};

export function DepositAccountForm({
  open,
  mode,
  account,
  transactionCount = 0,
  saving,
  errorMessage,
  layout = "dialog",
  depositTypeCd = 1,
  onClose,
  onSubmit,
}: DepositAccountFormProps) {
  const t = useTranslations("deposits.savings");
  const formKey = mode === "edit" ? `edit-${account?.accountId ?? 0}` : "create";
  const body =
    layout === "page" || open ? (
      <DepositAccountFormBody
        key={formKey}
        layout={layout}
        depositTypeCd={depositTypeCd}
        mode={mode}
        account={account}
        transactionCount={transactionCount}
        saving={saving}
        errorMessage={errorMessage}
        onClose={onClose}
        onSubmit={onSubmit}
      />
    ) : null;

  if (layout === "page") return body;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={mode === "create" ? t("form.createTitle") : t("form.editTitle")}
      subtitle={t("form.stepHint")}
      size="lg"
    >
      {body}
    </Modal>
  );
}

function DepositAccountFormBody({
  layout = "dialog",
  depositTypeCd = 1,
  mode,
  account,
  transactionCount = 0,
  saving,
  errorMessage,
  onClose,
  onSubmit,
}: Omit<DepositAccountFormProps, "open">) {
  const t = useTranslations("deposits.savings");
  const tUi = useTranslations("ui");
  const tCommon = useTranslations("common");
  const tErrors = useTranslations("errors");
  const tSi = useTranslations("rdMandate");
  const format = useFormatter();
  const locale = useLocale();
  const { businessDate } = useBusinessDay();
  const isTerm = depositTypeCd === TERM_DEPOSIT_TYPE;
  const [siEnabled, setSiEnabled] = useState(false);
  useEffect(() => {
    if (!isTerm || mode !== "create") return;
    const controller = new AbortController();
    void bffGet<{ rd_si_collections: boolean }>("/api/auth/financial-capabilities", { signal: controller.signal, dedupeKey: "auth:financial-capabilities", ttlMs: 0, scope: "auth" })
      .then((capabilities) => { if (!controller.signal.aborted) setSiEnabled(capabilities.rd_si_collections === true); })
      .catch(() => { if (!controller.signal.aborted) setSiEnabled(false); });
    return () => controller.abort();
  }, [isTerm, mode]);

  const [form, setForm] = useState<FormState>(() =>
    account ? stateFromAccount(account, businessDate) : emptyState(businessDate),
  );
  const prevBusinessDateRef = useRef(businessDate);
  useEffect(() => {
    const prev = prevBusinessDateRef.current;
    if (prev === businessDate) return;
    prevBusinessDateRef.current = businessDate;
    setForm((current) =>
      !current.applDateTouched && current.applDate === prev
        ? { ...current, applDate: businessDate }
        : current,
    );
  }, [businessDate]);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [nominees, setNominees] = useState<NomineeDraft[]>([]);
  const [deactivateIds, setDeactivateIds] = useState<number[]>([]);
  const nomineesRef = useRef(nominees);
  const [signatories, setSignatories] = useState<SignatoryDraft[]>([]);
  const [savedSignatories, setSavedSignatories] = useState<DepositSignatory[]>([]);
  const [signatoryDeactivateIds, setSignatoryDeactivateIds] = useState<number[]>([]);
  const signatoriesRef = useRef(signatories);
  useEffect(() => {
    nomineesRef.current = nominees;
  }, [nominees]);
  useEffect(() => {
    signatoriesRef.current = signatories;
  }, [signatories]);
  const formRef = useRef<HTMLFormElement>(null);

  const effectiveBranchId = form.branchId
    ? Number(form.branchId)
    : (form.customer?.branchId ?? account?.branchId ?? null);

  const onEditNomineesLoaded = useCallback((drafts: NomineeDraft[]) => {
    setNominees(drafts);
    setDeactivateIds([]);
  }, []);

  const onEditSignatoriesLoaded = useCallback(
    (active: DepositSignatory[], drafts: SignatoryDraft[]) => {
      setSavedSignatories(active);
      setSignatories(drafts);
      setSignatoryDeactivateIds([]);
    },
    [],
  );

  const nomineeLoadErrorText = t("form.nominees.loadError");
  const memberRequiredText = t("form.nominees.memberRequired");
  const signatoryLoadErrorText = t("form.signatories.loadError");
  const nomineeSectionActive =
    layout === "page" || form.step === 6 || form.step === 8;

  const {
    relations,
    products,
    productsLoading,
    productsError,
    retryProducts,
    optionLoadError,
    retryOptions,
    custTypes,
    opModes,
    categories,
    branches,
    finYearStart,
    paymentModes,
    maturityOptions,
    officers,
    listedNominees,
    setListedNominees,
    nomineesLoading,
    setNomineesLoading,
    nomineesListError,
    setNomineesListError,
  } = useDepositAccountLookups({
    depositTypeCd,
    isTerm,
    mode,
    account,
    custTypeCd: form.custTypeCd,
    customerId: form.customer?.id ?? null,
    effectiveBranchId,
    nomRegd: form.nomRegd,
    nomineeSectionActive,
    foId: form.foId,
    nomineeLoadErrorText,
    memberRequiredText,
    signatoryLoadErrorText,
    setFieldErrors,
    onEditNomineesLoaded,
    onEditSignatoriesLoaded,
  });

  const branchCustomer = form.customer;
  const branchOptions = useMemo(() => {
    const opts = branches.map((branch) => ({
      value: String(branch.branchId),
      label: branch.branchCode
        ? `${branch.branchCode} · ${branch.branchName}`
        : branch.branchName,
    }));
    if (account?.branchId && account.branchName) {
      const idStr = String(account.branchId);
      if (!opts.some((opt) => opt.value === idStr)) {
        opts.unshift({
          value: idStr,
          label: account.branchCode
            ? `${account.branchCode} · ${account.branchName}`
            : account.branchName,
        });
      }
    }
    if (branchCustomer?.branchId && branchCustomer.branchName) {
      const idStr = String(branchCustomer.branchId);
      if (!opts.some((opt) => opt.value === idStr)) {
        opts.unshift({
          value: idStr,
          label: branchCustomer.branchCode
            ? `${branchCustomer.branchCode} · ${branchCustomer.branchName}`
            : branchCustomer.branchName,
        });
      }
    }
    return opts;
  }, [branches, account, branchCustomer]);

  const locked = mode === "edit" && accountFieldsLocked(account, transactionCount);
  const sbLocked = mode === "edit" && savingsFieldsLocked(account, transactionCount);
  const joints = jointVisibility(form.custTypeCd, Number(form.opModeCd) || 0);
  const signatoryMode = signatoryPickerMode(form.custTypeCd, Number(form.opModeCd) || 0);
  const selectedHolderCount = new Set(
    [form.customer?.id, form.joint1?.id, form.joint2?.id].filter(
      (id): id is number => id != null,
    ),
  ).size;
  const maxSignatories = signatoryLimit(
    Number(form.opModeCd),
    signatoryMode === "holders" ? selectedHolderCount : undefined,
  );
  const prodTypeCd = form.prodTypeCd ? Number(form.prodTypeCd) : null;

  const effectiveMinStart = (touched: boolean) => {
    if (mode === "edit" && !touched && account?.startDate) {
      return !finYearStart || account.startDate < finYearStart
        ? account.startDate
        : finYearStart;
    }
    return finYearStart ?? undefined;
  };
  const sbMinStartDate = effectiveMinStart(form.sbStartTouched);
  const tdMinStartDate = effectiveMinStart(form.term.startTouched);
  const termStart = termStartDate(form.term, form.applDate);

  const genericErrorText = tErrors("generic");
  const quoteServerErrorText = t("form.term.quoteServerError");
  const formatSbCreditLabel = useCallback(
    (accountLabel: string, schemeLabelText: string) =>
      t("form.term.sbCreditOption", {
        account: accountLabel,
        scheme: schemeLabelText,
      }),
    [t],
  );
  const onDailyInstNoComputed = useCallback((nextInst: string) => {
    setForm((current) =>
      current.term.instNo === nextInst
        ? current
        : { ...current, term: { ...current.term, instNo: nextInst } },
    );
  }, []);
  const onFundingValidClearError = useCallback(() => {
    setFieldErrors((current) => {
      if (!current.tdSbDebitAcId) return current;
      const next = { ...current };
      delete next.tdSbDebitAcId;
      return next;
    });
  }, []);

  const {
    termSlabs,
    termSlabStatus,
    retryTermSlabs,
    setTermSlab,
    selectedTermSlab,
    validTermSlab,
    termTenure,
    setTermTenure,
    termUnit,
    setTermUnit,
    quoteKey,
    activeQuote,
    setQuoteResult,
    quoteStatus,
    setQuoteStatus,
    quoteError,
    setQuoteError,
    retryQuote,
    sbAccountOptions,
    sbAccountsLoading,
    fundingAccounts,
    fundingLoading,
    fundingError,
  } = useDepositSchemeDetails({
    isTerm,
    mode,
    schemeId: form.schemeId,
    prodTypeCd,
    custTypeCd: form.custTypeCd,
    customerId: form.customer?.id ?? null,
    effectiveBranchId,
    applDate: form.applDate,
    tdMinStartDate,
    termStart,
    term: form.term,
    genericErrorText,
    quoteServerErrorText,
    formatSbCreditLabel,
    onDailyInstNoComputed,
    onFundingValidClearError,
  });

  const requiredCustType = isTerm ? null : custTypeForProduct(prodTypeCd);
  const selectedProduct =
    products.find((product) => product.prodTypeCd === prodTypeCd) ?? null;
  const schemes = useMemo(
    () => selectedProduct?.schemes ?? [],
    [selectedProduct],
  );

  const schemeOptions = useMemo(() => {
    const schemeLabel = (scheme: DepositProductScheme) =>
      [
        scheme.schemeCode,
        scheme.schemeName,
        scheme.roiPercent != null
          ? t("roiPercent", {
              value: format.number(scheme.roiPercent, {
                maximumFractionDigits: 2,
              }),
            })
          : "",
        scheme.minBalance != null
          ? t("form.minBalanceShort", {
              amount: format.number(scheme.minBalance, {
                style: "currency",
                currency: "INR",
                maximumFractionDigits: 2,
              }),
            })
          : "",
      ]
        .filter(Boolean)
        .join(" · ");

    const list = schemes.map((scheme) => ({
      value: String(scheme.schemeId),
      label: schemeLabel(scheme),
    }));
    if (
      account &&
      form.schemeId &&
      !list.some((option) => option.value === form.schemeId)
    ) {
      list.unshift({
        value: form.schemeId,
        label: [account.schemeCode, account.schemeName].filter(Boolean).join(" · "),
      });
    }
    return list;
  }, [account, format, form.schemeId, schemes, t]);

  const selectedScheme =
    schemes.find((scheme) => String(scheme.schemeId) === form.schemeId) ?? null;

  const kycCheck = useDepositCustomerKycCheck({
    enabled: mode === "create",
    customer: form.customer,
    custTypeCd: form.custTypeCd,
  });
  const kycBlocked =
    mode === "create" && Boolean(form.customer) && kycCheck.status === "blocked";
  const kycGateBlocking =
    mode === "create" &&
    Boolean(form.customer) &&
    (kycCheck.status === "loading" || kycCheck.status === "blocked");
  const missingKycText = kycCheck.missingCodes
    .map((code) => t(`form.kycDocLabels.${code}`))
    .join(", ");

  const age =
    form.customer?.dateOfBirth != null
      ? ageOn(form.customer.dateOfBirth, form.applDate || businessDate)
      : null;
  const preview = holderPreview(
    form.customer?.name ?? "",
    joints.joint1 ? (form.joint1?.name ?? "") : "",
    joints.joint2 ? (form.joint2?.name ?? "") : "",
  );
  const shownHolder = form.holderNameManual ? form.holderName : preview;
  const anchorDate = form.customer?.anchorDate
    ? parseYmd(form.customer.anchorDate)
    : null;
  const anchorLabel = anchorDate ? formatDateDMY(form.customer?.anchorDate) : t("dash");

  useEffect(() => {
    if (!errorMessage) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      if (isTerm && /quote|slab/i.test(errorMessage)) {
        setQuoteResult(null);
        setQuoteStatus("error");
        setQuoteError(errorMessage);
        setFieldErrors((current) => ({ ...current, tdQuote: errorMessage }));
        setForm((current) => ({ ...current, step: 4 }));
        return;
      }
      const field = mapApiMessageToField(errorMessage);
      if (!field || field === "toast" || field === "close") return;
      if (field === "nominees") {
        const targeted = nomineeErrorTarget(
          errorMessage,
          nomineesRef.current.filter((draft) => draft.nomineeId == null),
        );
        setFieldErrors((current) => ({
          ...current,
          ...(targeted ?? { nominees: errorMessage }),
        }));
        setForm((current) => ({ ...current, step: 6 }));
        return;
      }
      if (field === "signatories") {
        const targeted = signatoryErrorTarget(
          errorMessage,
          signatoriesRef.current.filter((draft) => draft.signatoryId == null),
        );
        setFieldErrors((current) => ({
          ...current,
          ...(targeted ?? { signatories: errorMessage }),
        }));
        setForm((current) => ({ ...current, step: 7 }));
        return;
      }
      const target = isTerm ? (TERM_FIELD_FOR_SB[field] ?? field) : field;
      setFieldErrors((current) => ({ ...current, [target]: errorMessage }));
      setForm((current) => ({ ...current, step: stepForField(target) }));
    });
    return () => {
      cancelled = true;
    };
  }, [errorMessage, isTerm, setQuoteError, setQuoteResult, setQuoteStatus]);

  const lastStepRef = useRef(form.step);
  useEffect(() => {
    const prevStep = lastStepRef.current;
    lastStepRef.current = form.step;
    if (prevStep === form.step) return;
    if (layout === "page") {
      document
        .getElementById(`deposit-account-section-${form.step}`)
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const scroller = formRef.current?.closest(".overflow-y-auto");
    if (scroller instanceof HTMLElement) scroller.scrollTop = 0;
  }, [form.step, layout]);

  const detailsStepLabel = isTerm ? t("form.term.stepTerm") : t("form.stepSavings");
  const steps = [
    { id: 1 as const, label: t("form.stepProduct") },
    { id: 2 as const, label: t("form.stepCustomer") },
    { id: 3 as const, label: t("form.stepHolders") },
    { id: 4 as const, label: detailsStepLabel },
    { id: 5 as const, label: t("form.stepApplication") },
    { id: 6 as const, label: t("form.stepNominees") },
    { id: 7 as const, label: t("form.stepSignatories") },
    { id: 8 as const, label: t("form.stepSummary") },
  ];

  function termError(issue: TermIssue): string {
    return t(`form.term.errors.${issue}`);
  }

  function patch(partial: Partial<FormState>) {
    const resolved: Partial<FormState> = { ...partial };
    if (
      "sbStartDate" in partial &&
      partial.sbStartDate &&
      !form.applDateTouched &&
      partial.sbStartDate < form.applDate &&
      (!form.customer?.anchorDate || partial.sbStartDate >= form.customer.anchorDate)
    ) {
      resolved.applDate = partial.sbStartDate;
    }
    setForm((current) => ({ ...current, ...resolved }));
    const nextForm = { ...form, ...resolved };
    const changed = Object.keys(resolved);
    setFieldErrors((current) => {
      const next = { ...current };
      const check = (key: string, invalid: boolean, message: string) => {
        if (!current[key]) return;
        if (invalid) next[key] = message;
        else delete next[key];
      };
      if (changed.includes("applDate")) {
        check(
          "applDate",
          !nextForm.applDate ||
            nextForm.applDate > businessDate ||
            Boolean(
              nextForm.customer?.anchorDate &&
                nextForm.applDate < nextForm.customer.anchorDate,
            ),
          t("form.errors.applDate"),
        );
        if (isTerm && current.tdStartDate) {
          const issue = termIssues(
            nextForm.term,
            nextForm.applDate,
            prodTypeCd,
            tdMinStartDate,
          ).tdStartDate;
          if (issue) next.tdStartDate = termError(issue);
          else delete next.tdStartDate;
        }
      }
      if (changed.includes("sbStartDate") || changed.includes("applDate")) {
        const start = nextForm.sbStartTouched
          ? nextForm.sbStartDate
          : nextForm.applDate;
        check(
          "sbStartDate",
          !start ||
            Boolean(sbMinStartDate && start < sbMinStartDate) ||
            start > businessDate,
          t("form.errors.sbStart"),
        );
      }
      if (changed.includes("sbOpening")) {
        const value = Number(nextForm.sbOpening);
        const minBal = selectedScheme?.minBalance;
        const openingUnchanged =
          mode === "edit" &&
          account?.openingDeposit != null &&
          value === account.openingDeposit;
        if (Boolean(nextForm.sbOpening.trim()) && (!Number.isFinite(value) || value < 0)) {
          next.sbOpening = t("form.errors.sbOpening");
        } else if (
          minBal != null &&
          minBal > 0 &&
          !openingUnchanged &&
          (nextForm.sbOpening.trim() ? value : 0) < minBal
        ) {
          next.sbOpening = t("form.errors.sbOpeningMin", {
            amount: format.number(minBal, {
              style: "currency",
              currency: "INR",
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            }),
          });
        } else {
          delete next.sbOpening;
        }
        if (!(value > 0)) delete next.sbUtrNo;
      }
      if (
        changed.includes("sbPaymentModeCd") &&
        Number(nextForm.sbPaymentModeCd) !== PAYMENT_MODE_BANK_TRANSFER
      ) {
        delete next.sbUtrNo;
      }
      if (changed.includes("sbUtrNo")) {
        check(
          "sbUtrNo",
          Boolean(nextForm.sbUtrNo.trim()) &&
            !UTR_PATTERN.test(nextForm.sbUtrNo.trim()),
          t("form.errors.sbUtr"),
        );
      }
      if (changed.includes("sbAccountNo")) {
        const value = Number(nextForm.sbAccountNo);
        check(
          "sbAccountNo",
          Boolean(nextForm.sbAccountNo.trim()) &&
            (!Number.isInteger(value) || value < 1 || value > 32767),
          t("form.errors.sbAccount"),
        );
      }
      if (changed.includes("sbRoi")) {
        const value = Number(nextForm.sbRoi);
        check(
          "sbRoi",
          Boolean(nextForm.sbRoi.trim()) &&
            (!Number.isFinite(value) || value < 0 || value > 100),
          t("form.errors.sbRoi"),
        );
      }
      if (changed.includes("sbRefAcNo"))
        check("sbRefAcNo", nextForm.sbRefAcNo.trim().length > 15, t("form.errors.sbRef"));
      if (changed.includes("sbCbsAcNo"))
        check("sbCbsAcNo", nextForm.sbCbsAcNo.trim().length > 25, t("form.errors.sbCbs"));
      if (changed.includes("sbRemarks"))
        check(
          "sbRemarks",
          nextForm.sbRemarks.trim().length > 250,
          t("form.errors.sbRemarks"),
        );
      if (changed.includes("applNo"))
        check("applNo", nextForm.applNo.trim().length > 25, t("form.errors.applNo"));
      if (changed.includes("holderName") || changed.includes("holderNameManual"))
        check(
          "holderName",
          nextForm.holderNameManual && nextForm.holderName.trim().length > 300,
          t("form.errors.holderName"),
        );
      return next;
    });
  }

  function patchTerm(partial: Partial<TermDraft>) {
    const syncTermInstNo =
      !("instNo" in partial) &&
      ("periodYy" in partial ||
        "periodMm" in partial ||
        "periodDd" in partial ||
        "startDate" in partial ||
        "startTouched" in partial);
    const nextApplDate =
      "startDate" in partial &&
      partial.startDate &&
      !form.applDateTouched &&
      partial.startDate < form.applDate &&
      (!form.customer?.anchorDate || partial.startDate >= form.customer.anchorDate)
        ? partial.startDate
        : form.applDate;
    const withInstNo = (base: TermDraft, appl: string): TermDraft => {
      const merged = { ...base, ...partial };
      if (!syncTermInstNo) return merged;
      const computed = fullTermInstallments(
        merged,
        prodTypeCd,
        termStartDate(merged, appl),
      );
      return { ...merged, instNo: computed != null ? String(computed) : "" };
    };
    setForm((current) => ({
      ...current,
      ...(nextApplDate !== current.applDate ? { applDate: nextApplDate } : {}),
      term: withInstNo(current.term, nextApplDate),
    }));
    const updated = withInstNo(form.term, nextApplDate);
    const issues = termIssues(updated, nextApplDate, prodTypeCd, tdMinStartDate);
    const affected = new Set<string>();
    if ("startDate" in partial || "startTouched" in partial) affected.add("tdStartDate");
    if ("refAcNo" in partial) affected.add("tdRefAcNo");
    if ("periodYy" in partial || "periodMm" in partial || "periodDd" in partial) {
      affected.add("tdPeriod");
      affected.add("tdInstNo");
    }
    if ("instAmount" in partial) affected.add("tdInstAmount");
    if ("instNo" in partial) affected.add("tdInstNo");
    if ("matuInsCd" in partial || "sbCreditAcId" in partial) {
      affected.add("tdSbCreditAcId");
      affected.add("tdMatuInsCd");
    }
    if ("paymentModeCd" in partial || "collectDeposit" in partial) {
      const allowedTermModes = mode === "create" ? TD_PAYMENT_MODES : SB_PAYMENT_MODES;
      setFieldErrors((current) => {
        const next = { ...current };
        if (
          !updated.collectDeposit ||
          paymentModes.some(
            (option) =>
              option.isActive &&
              allowedTermModes.some((code) => code === option.optCode) &&
              String(option.optCode) === updated.paymentModeCd,
          )
        ) {
          delete next.tdPaymentMode;
        }
        if (Number(updated.paymentModeCd) !== PAYMENT_MODE_BANK_TRANSFER) {
          delete next.tdUtrNo;
        }
        if (Number(updated.paymentModeCd) !== PAYMENT_MODE_SB_ACCOUNT) {
          delete next.tdSbDebitAcId;
        }
        return next;
      });
    }
    if ("utrNo" in partial) affected.add("tdUtrNo");
    if ("sbDebitAcId" in partial) affected.add("tdSbDebitAcId");
    setFieldErrors((current) => {
      const next = { ...current };
      for (const field of affected) {
        if (!current[field]) continue;
        const issue = issues[field as keyof typeof issues];
        if (issue) next[field] = termError(issue);
        else delete next[field];
      }
      return next;
    });
  }

  function changeTermTenure(value: string, unit: string) {
    setTermTenure(value);
    setTermUnit(unit);
    const duration = /^\d+$/.test(value) ? Number(value) : 0;
    patchTerm({
      periodYy: unit === "4" ? value : "",
      periodMm: unit === "3" ? value : "",
      periodDd:
        unit === "1"
          ? value
          : unit === "2" && Number.isSafeInteger(duration)
            ? String(duration * 7)
            : "",
    });
    setFieldErrors((current) => {
      if (!current.tdSlab) return current;
      const next = { ...current };
      if (
        selectedTermSlab &&
        String(selectedTermSlab.termCd) === unit &&
        /^\d+$/.test(value) &&
        duration >= selectedTermSlab.minDuration &&
        duration <= selectedTermSlab.maxDuration
      ) {
        delete next.tdSlab;
      }
      return next;
    });
  }

  function selectCustomer(customer: DepositCustomer | null) {
    patch({
      customer,
      branchId:
        customer?.branchId != null ? String(customer.branchId) : form.branchId,
      joint1:
        form.joint1 && customer && form.joint1.id === customer.id
          ? null
          : form.joint1,
      joint2:
        form.joint2 && customer && form.joint2.id === customer.id
          ? null
          : form.joint2,
      foId: customer?.foId != null ? String(customer.foId) : form.foId,
      ...(isTerm && (form.term.sbDebitAcId || form.term.sbCreditAcId || form.term.autoDebit)
        ? { term: { ...form.term, sbDebitAcId: "", sbCreditAcId: "", autoDebit: false } }
        : {}),
    });
    setFieldErrors((current) => ({
      ...current,
      custIdPrimary: "",
      branchId: "",
      tdSbDebitAcId: "",
    }));
  }

  function selectProduct(product: DepositProductType) {
    const nextCustType = isTerm ? null : custTypeForProduct(product.prodTypeCd);
    const computedInst = isTerm
      ? fullTermInstallments(
          form.term,
          product.prodTypeCd,
          termStartDate(form.term, form.applDate),
        )
      : null;
    patch({
      prodTypeCd: String(product.prodTypeCd),
      schemeId: "",
      sbRoi: form.sbRoiTouched ? form.sbRoi : "",
      ...(isTerm
        ? {
            term: {
              ...form.term,
              autoDebit: false,
              instNo: computedInst != null ? String(computedInst) : "",
              ...(mode === "create" && takesInstallments(product.prodTypeCd) && ["1", "2"].includes(form.term.matuInsCd)
                ? { matuInsCd: "", sbCreditAcId: "" }
                : {}),
            },
          }
        : {}),
    });
    setFieldErrors((current) => ({ ...current, prodTypeCd: "", schemeId: "" }));
    if (nextCustType != null && nextCustType !== form.custTypeCd) {
      selectCustType(nextCustType);
    }
  }

  function selectScheme(schemeId: string) {
    const scheme = schemes.find((item) => String(item.schemeId) === schemeId);
    patch({
      schemeId,
      sbRoi:
        form.sbRoiTouched || scheme?.roiPercent == null
          ? form.sbRoi
          : String(scheme.roiPercent),
    });
    setFieldErrors((current) => ({ ...current, schemeId: "" }));
  }

  function selectCustType(custTypeCd: number) {
    const next: Partial<FormState> = {
      custTypeCd,
      customer: null,
      joint1: null,
      joint2: null,
      nomRegd: false,
      ...(isTerm && (form.term.sbDebitAcId || form.term.sbCreditAcId || form.term.autoDebit)
        ? { term: { ...form.term, sbDebitAcId: "", sbCreditAcId: "", autoDebit: false } }
        : {}),
    };
    if (custTypeCd === CUST_TYPE_GROUP) {
      setNominees([]);
      if (!isOpModeAllowed(CUST_TYPE_GROUP, Number(form.opModeCd))) {
        next.opModeCd = "5";
      }
      if (!isSpecialAllowed(CUST_TYPE_GROUP, Number(form.specialCatgCd), null)) {
        next.specialCatgCd = String(SPECIAL_NORMAL);
      }
    }
    patch(next);
  }

  const switchingToSingle =
    mode === "edit" &&
    account != null &&
    account.opModeCd !== OP_MODE_SINGLE &&
    Number(form.opModeCd) === OP_MODE_SINGLE;
  const groupMultiSignatorySwitch =
    switchingToSingle &&
    form.custTypeCd === CUST_TYPE_GROUP &&
    savedSignatories.length > 1;
  const singleSignatoryOptions = savedSignatories.map((item) => ({
    value: String(item.signatoryId),
    label: [item.custName, item.custRefCode, item.signatoryRole]
      .filter(Boolean)
      .join(" · "),
  }));

  function selectMode(opModeCd: string) {
    const visibility = jointVisibility(form.custTypeCd, Number(opModeCd));
    const enteringSingle =
      mode === "edit" &&
      account != null &&
      account.opModeCd !== OP_MODE_SINGLE &&
      Number(opModeCd) === OP_MODE_SINGLE;
    let nextSingleSignatoryId = "";
    if (enteringSingle) {
      if (form.custTypeCd === CUST_TYPE_INDIVIDUAL && form.customer) {
        const primaryExisting = savedSignatories.find(
          (item) => item.custId === form.customer?.id,
        );
        setSignatories([
          primaryExisting
            ? draftFromSignatory(primaryExisting)
            : { ...emptySignatory(), member: form.customer },
        ]);
        setSignatoryDeactivateIds([]);
      } else if (form.custTypeCd === CUST_TYPE_GROUP) {
        setSignatoryDeactivateIds([]);
        if (savedSignatories.length === 1) {
          nextSingleSignatoryId = String(savedSignatories[0].signatoryId);
          setSignatories([draftFromSignatory(savedSignatories[0])]);
        } else if (savedSignatories.length > 1) {
          const retained = savedSignatories.find(
            (item) => String(item.signatoryId) === form.singleSignatoryId,
          );
          if (retained) {
            nextSingleSignatoryId = String(retained.signatoryId);
            setSignatories([draftFromSignatory(retained)]);
          } else {
            setSignatories([]);
          }
        }
      }
    } else if (switchingToSingle) {
      setSignatories(savedSignatories.map(draftFromSignatory));
      setSignatoryDeactivateIds([]);
    }
    patch({
      opModeCd,
      singleSignatoryId: nextSingleSignatoryId,
      joint1: visibility.joint1 ? form.joint1 : null,
      joint2: visibility.joint2 ? form.joint2 : null,
    });
    setFieldErrors((current) => ({
      ...current,
      opModeCd: "",
      singleSignatoryId: "",
      signatories: "",
    }));
  }

  function selectSingleSignatory(singleSignatoryId: string) {
    patch({ singleSignatoryId });
    const chosen = savedSignatories.find(
      (item) => String(item.signatoryId) === singleSignatoryId,
    );
    if (chosen) {
      setSignatories([draftFromSignatory(chosen)]);
    }
    setSignatoryDeactivateIds([]);
    setFieldErrors((current) => ({
      ...current,
      singleSignatoryId: "",
      signatories: "",
    }));
  }

  function nomineeError(field: string): string {
    if (field === "member") return t("form.errors.nomineeMember");
    if (field === "nomName") return t("form.errors.nomineeName");
    if (field === "relationCd") return t("form.errors.nomineeRelation");
    if (field === "birthDate" || field === "age") return t("form.errors.nomineeBirth");
    if (field === "guardianName") return t("form.errors.nomineeGuardian");
    if (field === "contactNo") return t("form.errors.nomineeContact");
    if (field === "address") return t("form.errors.nomineeAddress");
    if (field === "sharePercent" || field === "total") return t("form.errors.nomineeShare");
    return t("form.errors.nomineeLimit");
  }

  function signatoryError(field: string): string {
    if (field === "signFileNm" || field === "photoFileNm") {
      return t("form.errors.signatoryFile");
    }
    if (field === "limit")
      return Number(form.opModeCd) === OP_MODE_SINGLE
        ? t("form.signatories.singleLimit")
        : signatoryMode === "holders"
          ? t("form.signatories.holderLimit", { count: maxSignatories })
          : t("form.errors.signatoryLimit");
    return t("form.errors.signatoryMember");
  }

  function getStepErrors(step: Step): Record<string, string> {
    const next: Record<string, string> = {};
    if (step === 1 && !locked) {
      if (!form.prodTypeCd) next.prodTypeCd = t("form.errors.productType");
      if (!form.schemeId) next.schemeId = t("form.errors.scheme");
    }
    if (step === 2) {
      if (!form.customer) next.custIdPrimary = t("form.errors.customer");
      if (!locked && requiredCustType != null && form.custTypeCd !== requiredCustType) {
        next.custIdPrimary = t("form.errors.customerType");
      }
      if (kycGateBlocking) {
        next.custIdPrimary = kycBlocked
          ? t("form.kycNeededTitle")
          : t("form.kycChecking");
      }
    }
    if (step === 4 && isTerm && mode === "create") {
      if (form.term.autoDebit && (!siEnabled || prodTypeCd !== TD_PROD_RECURRING || Number(form.term.matuInsCd) !== 4 || !sbAccountOptions.some((option) => option.value === form.term.sbCreditAcId))) {
        next.tdSbCreditAcId = tSi("eligibleRequired");
      }
      const issues = termIssues(form.term, form.applDate, prodTypeCd, tdMinStartDate);
      for (const [field, issue] of Object.entries(issues)) {
        if (issue) next[field] = termError(issue);
      }
      if (!validTermSlab) next.tdSlab = t("form.term.slabRequired");
      else if (mode === "create" && !activeQuote) next.tdQuote = t("form.term.quoteRequired");
      const allowedTermModes = mode === "create" ? TD_PAYMENT_MODES : SB_PAYMENT_MODES;
      if (
        !paymentModes.some(
          (option) =>
            option.isActive &&
            allowedTermModes.some((code) => code === option.optCode) &&
            String(option.optCode) === form.term.paymentModeCd,
        )
      ) {
        next.tdPaymentMode = t("form.term.collectModeRequired");
      } else if (
        mode === "create" &&
        Number(form.term.paymentModeCd) === PAYMENT_MODE_SB_ACCOUNT
      ) {
        if (fundingLoading) {
          next.tdSbDebitAcId = tUi("loading");
        } else if (!form.term.sbDebitAcId) {
          next.tdSbDebitAcId = t("form.term.errors.sbDebit");
        } else {
          const chosenFunding = fundingAccounts.find(
            (item) => String(item.accountId) === form.term.sbDebitAcId,
          );
          if (!chosenFunding || chosenFunding.canFund !== true) {
            next.tdSbDebitAcId = t("form.term.errors.sbDebitInsufficient");
          }
        }
      }
    }
    if (step === 4 && !isTerm) {
      const start = form.sbStartTouched ? form.sbStartDate : form.applDate;
      if (!start || (sbMinStartDate && start < sbMinStartDate) || start > businessDate) {
        next.sbStartDate = t("form.errors.sbStart");
      }
      if (form.sbAccountNo.trim()) {
        const accountNo = Number(form.sbAccountNo);
        if (!Number.isInteger(accountNo) || accountNo < 1 || accountNo > 32767) {
          next.sbAccountNo = t("form.errors.sbAccount");
        }
      }
      if (form.sbRefAcNo.trim().length > 15) next.sbRefAcNo = t("form.errors.sbRef");
      if (form.sbCbsAcNo.trim().length > 25) next.sbCbsAcNo = t("form.errors.sbCbs");
      if (form.sbRoi.trim()) {
        const roi = Number(form.sbRoi);
        if (!Number.isFinite(roi) || roi < 0 || roi > 100) next.sbRoi = t("form.errors.sbRoi");
      }
      const opening = form.sbOpening.trim() ? Number(form.sbOpening) : 0;
      const minBal = selectedScheme?.minBalance;
      const openingUnchanged =
        mode === "edit" &&
        account?.openingDeposit != null &&
        opening === account.openingDeposit;
      if (form.sbOpening.trim() && (!Number.isFinite(opening) || opening < 0)) {
        next.sbOpening = t("form.errors.sbOpening");
      } else if (
        !sbLocked &&
        minBal != null &&
        minBal > 0 &&
        !openingUnchanged &&
        opening < minBal
      ) {
        next.sbOpening = t("form.errors.sbOpeningMin", {
          amount: format.number(minBal, {
            style: "currency",
            currency: "INR",
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }),
        });
      }
      if (
        !sbLocked &&
        opening > 0 &&
        Number(form.sbPaymentModeCd) === PAYMENT_MODE_BANK_TRANSFER &&
        !UTR_PATTERN.test(form.sbUtrNo.trim())
      ) {
        next.sbUtrNo = t("form.errors.sbUtr");
      }
      if (form.sbRemarks.trim().length > 250) next.sbRemarks = t("form.errors.sbRemarks");
    }
    if (step === 5 && form.applDate) {
      if (form.applDate > businessDate) next.applDate = t("form.errors.applDate");
      if (form.customer?.anchorDate && form.applDate < form.customer.anchorDate) {
        next.applDate = t("form.errors.applDate");
      }
    }
    if (step === 3) {
      if (!form.opModeCd) next.opModeCd = t("form.errors.opMode");
      if (groupMultiSignatorySwitch && !form.singleSignatoryId) {
        next.singleSignatoryId = t("form.errors.singleSignatory");
      }
      if (joints.joint1 && !form.joint1) next.custIdJoint1 = t("form.errors.joint1");
      if (joints.joint2Required && !form.joint2) {
        next.custIdJoint2 = t("form.errors.joint2");
      }
      if (form.holderNameManual && form.holderName.trim().length > 300) {
        next.holderName = t("form.errors.holderName");
      }
    }
    if (step === 5) {
      if (!form.applDate) next.applDate = t("form.errors.applDate");
      if (form.applNo.trim().length > 25) next.applNo = t("form.errors.applNo");
    }
    if (step === 7) {
      if (signatories.length === 0) {
        next.signatories = t("form.errors.signatoryRequired");
      }
      const holderIds = [form.customer?.id, form.joint1?.id, form.joint2?.id].filter(
        (id): id is number => id != null,
      );
      for (const issue of signatoryIssues(
        signatories,
        holderIds,
        signatoryPickerMode(form.custTypeCd, Number(form.opModeCd) || 0) === "holders",
        maxSignatories,
      )) {
        const fieldKey = issue.field === "limit" ? "signatories" : `${issue.key}.${issue.field}`;
        next[fieldKey] = signatoryError(issue.field);
      }
    }
    if (
      step === 6 &&
      form.custTypeCd === CUST_TYPE_INDIVIDUAL &&
      listedNominees.length === 0
    ) {
      const holderIds = [form.customer?.id, form.joint1?.id, form.joint2?.id].filter(
        (id): id is number => id != null,
      );
      for (const issue of nomineeIssues(nominees, holderIds, 0, 0)) {
        const fieldKey =
          issue.field === "total" || issue.field === "limit"
            ? "nominees"
            : `${issue.key}.${issue.field}`;
        next[fieldKey] = nomineeError(issue.field);
      }
    }
    return next;
  }

  function validateStep(step: Step): boolean {
    const next = getStepErrors(step);
    setFieldErrors((current) => {
      const owned =
        step === 6
          ? new Set(nominees.map((draft) => draft.key))
          : step === 7
            ? new Set(signatories.map((draft) => draft.key))
            : null;
      const bucket = step === 6 ? "nominees" : step === 7 ? "signatories" : "";
      const base = owned
        ? Object.fromEntries(
            Object.entries(current).filter(([key]) => {
              if (key === bucket) return false;
              return !owned.has(key.split(".")[0] ?? "");
            }),
          )
        : Object.fromEntries(
            Object.entries(current).filter(
              ([key]) => key.includes(".") || stepForField(key) !== step,
            ),
          );
      return { ...base, ...next };
    });
    return Object.keys(next).length === 0;
  }

  function changeNominees(nextDrafts: NomineeDraft[]) {
    const holderIds = [form.customer?.id, form.joint1?.id, form.joint2?.id].filter(
      (id): id is number => id != null,
    );
    const issues = nomineeIssues(nextDrafts, holderIds, 0, 0);
    const nextErrors: Record<string, string> = {};
    for (const issue of issues) {
      const key =
        issue.field === "total" || issue.field === "limit"
          ? "nominees"
          : `${issue.key}.${issue.field}`;
      nextErrors[key] = nomineeError(issue.field);
    }
    const keys = new Set([...nominees, ...nextDrafts].map((draft) => draft.key));
    setFieldErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(current)) {
        if (key !== "nominees" && !keys.has(key.split(".")[0] ?? "")) continue;
        if (nextErrors[key]) next[key] = nextErrors[key];
        else delete next[key];
      }
      return next;
    });
    setNominees(nextDrafts);
  }

  function changeSignatories(nextDrafts: SignatoryDraft[]) {
    const holderIds = [form.customer?.id, form.joint1?.id, form.joint2?.id].filter(
      (id): id is number => id != null,
    );
    const issues = signatoryIssues(
      nextDrafts,
      holderIds,
      signatoryMode === "holders",
      maxSignatories,
    );
    const nextErrors: Record<string, string> = {};
    if (nextDrafts.length === 0) {
      nextErrors.signatories = t("form.errors.signatoryRequired");
    }
    for (const issue of issues) {
      const key = issue.field === "limit" ? "signatories" : `${issue.key}.${issue.field}`;
      nextErrors[key] = signatoryError(issue.field);
    }
    const keys = new Set([...signatories, ...nextDrafts].map((draft) => draft.key));
    setFieldErrors((current) => {
      const next = { ...current };
      for (const key of Object.keys(current)) {
        if (key !== "signatories" && !keys.has(key.split(".")[0] ?? "")) continue;
        if (nextErrors[key]) next[key] = nextErrors[key];
        else delete next[key];
      }
      return next;
    });
    setSignatories(nextDrafts);
  }

  function goNext(event: MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (!validateStep(form.step)) return;
    patch({ step: Math.min(LAST_STEP, form.step + 1) as Step });
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
  }

  function saveAccount() {
    if (layout === "dialog" && form.step !== LAST_STEP) return;
    for (const step of [1, 2, 3, 4, 5, 6, 7] as const) {
      if (!validateStep(step)) {
        patch({ step });
        return;
      }
    }
    if (!form.customer || !form.schemeId) return;
    const { input, nomineePayload, signatoryPayload } = buildDepositSubmissionPayload({
      mode,
      account,
      form,
      isTerm,
      prodTypeCd,
      effectiveBranchId,
      activeQuote,
      switchingToSingle,
      nominees,
      deactivateIds,
      listedNomineesCount: listedNominees.length,
      signatories,
      savedSignatoriesCount: savedSignatories.length,
      signatoryDeactivateIds,
    });
    onSubmit(input, nomineePayload, signatoryPayload);
  }

  const show = (step: Step) =>
    layout === "page" ? !kycGateBlocking || step <= 2 : form.step === step;

  const showSummary = show(8);
  const applDateLabel = parseYmd(form.applDate) ? formatDateDMY(form.applDate) : t("dash");
  const termPeriodLabel = ([
    [Number(form.term.periodYy), "year"],
    [Number(form.term.periodMm), "month"],
    [Number(form.term.periodDd), "day"],
  ] as const).filter(([value]) => value > 0).map(([value, unit]) => new Intl.NumberFormat(locale, { style: "unit", unit, unitDisplay: "long" }).format(value)).join(", ") || t("dash");
  const officerLabel =
    officers.find((officer) => officer.value === form.foId)?.label ||
    form.customer?.foName ||
    t("dash");
  const termAmount = Number(form.term.instAmount);
  const openingAmount = Number(form.sbOpening);
  const paymentModeLabel =
    paymentModes.find((option) => String(option.optCode) === form.sbPaymentModeCd)
      ?.optDescription || t("form.sb.cash");

  const summarySections = showSummary
    ? [
        {
          title: t("form.stepProduct"),
          rows: [
            {
              label: t("form.productType"),
              value: selectedProduct?.prodTypeDesc || account?.prodTypeDesc || t("dash"),
            },
            {
              label: t("form.scheme"),
              value:
                schemeOptions.find((option) => option.value === form.schemeId)?.label ||
                t("dash"),
            },
          ],
        },
        {
          title: t("form.stepCustomer"),
          rows: [
            {
              label: t("form.customerType"),
              value:
                form.custTypeCd === CUST_TYPE_GROUP
                  ? t("form.group")
                  : t("form.individual"),
            },
            {
              label: t("form.customer"),
              value: form.customer
                ? [form.customer.name, form.customer.refCode].filter(Boolean).join(" · ")
                : t("dash"),
            },
            {
              label: t("form.branch"),
              value: form.customer?.branchName || t("dash"),
            },
          ],
        },
        {
          title: t("form.stepHolders"),
          rows: [
            {
              label: t("form.operationMode"),
              value:
                opModes.find((option) => String(option.optCode) === form.opModeCd)
                  ?.optDescription || t("dash"),
            },
            ...(groupMultiSignatorySwitch && form.singleSignatoryId
              ? [
                  {
                    label: t("form.singleSignatory"),
                    value:
                      singleSignatoryOptions.find(
                        (option) => option.value === form.singleSignatoryId,
                      )?.label || t("dash"),
                  },
                ]
              : []),
            { label: t("form.holderName"), value: shownHolder || t("dash") },
            {
              label: t("form.specialCategory"),
              value:
                categories.find((option) => String(option.optCode) === form.specialCatgCd)
                  ?.optDescription || t("dash"),
            },
            ...(form.joint1 ? [{ label: t("form.joint1"), value: form.joint1.name }] : []),
            ...(form.joint2 ? [{ label: t("form.joint2"), value: form.joint2.name }] : []),
          ],
        },
        isTerm
          ? {
              title: t("form.term.stepTerm"),
              rows: [
                {
                  label: t("form.term.roi"),
                  value: activeQuote
                    ? t("roiPercent", {
                        value: format.number(Number(activeQuote.interest_rate), {
                          maximumFractionDigits: 2,
                        }),
                      })
                    : mode === "edit" && account?.td?.roi != null
                      ? t("roiPercent", { value: format.number(account.td.roi, { maximumFractionDigits: 2 }) })
                      : t("form.term.roiPlaceholder"),
                },
                {
                  label: t("form.term.period"),
                  value: termPeriodLabel,
                },
                { label: t("form.term.slab"), value: selectedTermSlab ? `${selectedTermSlab.minDuration}–${selectedTermSlab.maxDuration} ${selectedTermSlab.termDesc} · ${selectedTermSlab.roi}%` : t("dash") },
                {
                  label: takesInstallments(prodTypeCd)
                    ? t("form.term.installmentAmount")
                    : t("form.term.depositAmount"),
                  value:
                    Number.isFinite(termAmount) && termAmount > 0
                      ? format.number(termAmount, {
                          style: "currency",
                          currency: "INR",
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })
                      : t("dash"),
                },
                ...(takesInstallments(prodTypeCd)
                  ? [
                      {
                        label: t("form.term.instNo"),
                        value:
                          form.term.instNo.trim() ||
                          (activeQuote ? String(activeQuote.inst_no) : "") ||
                          t("dash"),
                      },
                    ]
                  : []),
                {
                  label: t("form.term.maturityInstruction"),
                  value:
                    maturityOptions.find(
                      (option) => String(option.optCode) === form.term.matuInsCd,
                    )?.optDescription || account?.td?.maturityInstruction || t("dash"),
                },
                ...(needsSbCredit(form.term.matuInsCd)
                  ? [
                      {
                        label: t("form.term.sbCredit"),
                        value:
                          sbAccountOptions.find(
                            (option) => option.value === form.term.sbCreditAcId,
                          )?.label || t("dash"),
                      },
                    ]
                  : []),
                ...(mode === "create" || account?.td?.confirmedTerms?.tds_deduct != null ? [{
                  label: t("form.term.tdsDeduct"),
                  value: form.term.tdsDeduct ? tCommon("yes") : tCommon("no"),
                }] : []),
                ...(mode === "create" ? [{
                  label: t("form.term.collectPaymentMode"),
                  value:
                    paymentModes.find(
                      (option) => String(option.optCode) === form.term.paymentModeCd,
                    )?.optDescription || t("dash"),
                }] : []),
                ...(Number(form.term.paymentModeCd) === PAYMENT_MODE_BANK_TRANSFER &&
                form.term.utrNo.trim()
                  ? [
                      {
                        label: t("form.term.utr"),
                        value: form.term.utrNo.trim().toUpperCase(),
                      },
                    ]
                  : []),
                ...(Number(form.term.paymentModeCd) === PAYMENT_MODE_SB_ACCOUNT
                  ? [
                      {
                        label: t("form.term.sbDebit"),
                        value: (() => {
                          const chosen = fundingAccounts.find(
                            (item) => String(item.accountId) === form.term.sbDebitAcId,
                          );
                          if (!chosen) return t("dash");
                          const bal = format.number(Number(chosen.availableBalance), {
                            style: "currency",
                            currency: "INR",
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          });
                          return t("form.term.sbDebitOption", {
                            account: [chosen.fullAccountNo, chosen.schemeName]
                              .filter(Boolean)
                              .join(" · "),
                            balance: bal,
                          });
                        })(),
                      },
                    ]
                  : []),
              ],
            }
          : {
              title: t("form.stepSavings"),
              rows: [
                ...(mode === "edit" && account?.fullAccountNo
                  ? [{ label: t("form.sb.accountNo"), value: account.fullAccountNo }]
                  : []),
                {
                  label: t("form.sb.roi"),
                  value: form.sbRoi.trim()
                    ? t("roiPercent", { value: form.sbRoi.trim() })
                    : t("dash"),
                },
                {
                  label: t("form.sb.opening"),
                  value:
                    Number.isFinite(openingAmount) && openingAmount > 0
                      ? t("form.summary.opening", {
                          amount: format.number(openingAmount, {
                            style: "currency",
                            currency: "INR",
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          }),
                          mode: paymentModeLabel,
                        })
                      : t("form.summary.none"),
                },
                ...(Number.isFinite(openingAmount) &&
                openingAmount > 0 &&
                Number(form.sbPaymentModeCd) === PAYMENT_MODE_BANK_TRANSFER &&
                form.sbUtrNo.trim()
                  ? [
                      {
                        label: t("form.sb.utr"),
                        value: form.sbUtrNo.trim().toUpperCase(),
                      },
                    ]
                  : []),
              ],
            },
        {
          title: t("form.stepApplication"),
          rows: [
            { label: t("form.applDate"), value: applDateLabel },
            {
              label: t("form.applNo"),
              value: form.applNo.trim() || t("form.applNoPlaceholder"),
            },
            {
              label: t("form.branch"),
              value:
                branchOptions.find((b) => b.value === String(effectiveBranchId))
                  ?.label ||
                form.customer?.branchName ||
                t("dash"),
            },
            { label: t("form.fieldOfficer"), value: officerLabel },
          ],
        },
        {
          title: t("form.stepNominees"),
          rows:
            form.custTypeCd === CUST_TYPE_GROUP
              ? [
                  {
                    label: t("form.stepNominees"),
                    value: t("form.summary.notApplicable"),
                  },
                ]
              : form.nomRegd && listedNominees.length > 0
                ? listedNominees.map((nominee, index) => ({
                    label: t("form.nominees.block", { number: index + 1 }),
                    value: [
                      nominee.nomName || t("dash"),
                      nominee.relationDesc,
                      nominee.age != null
                        ? t("form.nominees.ageValue", { age: nominee.age })
                        : "",
                      nominee.sharePercent != null
                        ? t("form.nominees.shareValue", {
                            percent: nominee.sharePercent,
                          })
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" · "),
                  }))
                : nominees.length === 0
                  ? [{ label: t("form.stepNominees"), value: t("form.summary.none") }]
                  : nominees.map((draft, index) => {
                      const ageValue = nomineeAge(draft);
                      return {
                        label: t("form.nominees.block", { number: index + 1 }),
                        value: [
                          draft.nomName || draft.member?.name || t("dash"),
                          relations.find(
                            (option) => String(option.optCode) === draft.relationCd,
                          )?.optDescription,
                          ageValue != null
                            ? t("form.nominees.ageValue", { age: ageValue })
                            : "",
                          draft.sharePercent
                            ? t("form.nominees.shareValue", {
                                percent: draft.sharePercent,
                              })
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" · "),
                      };
                    }),
        },
        {
          title: t("form.stepSignatories"),
          rows:
            signatories.length === 0
              ? [{ label: t("form.stepSignatories"), value: t("form.summary.none") }]
              : signatories.map((draft, index) => ({
                  label: t("form.signatories.block", { number: index + 1 }),
                  value:
                    [draft.member?.name, draft.role].filter(Boolean).join(" · ") ||
                    t("dash"),
                })),
        },
      ]
    : [];

  const savingsWorkspace = layout === "page" && !isTerm;
  const termWorkspace = layout === "page" && isTerm;
  const openingWorkspace = savingsWorkspace || termWorkspace;
  const readiness = openingWorkspace
    ? ([1, 2, 3, 4, 5, 6, 7] as const).map((id) => ({
        id,
        label: steps.find((step) => step.id === id)?.label ?? "",
        ready: Object.keys(getStepErrors(id)).length === 0 &&
          (id === 1 ? Boolean((selectedProduct && selectedScheme) || (mode === "edit" && account && String(account.schemeId) === form.schemeId && String(account.prodTypeCd) === form.prodTypeCd)) : true) &&
          (id === 2 ? !kycGateBlocking : true) &&
          (id === 3 ? Boolean(form.customer && shownHolder) : true) &&
          (id === 4 ? Boolean(selectedScheme || (mode === "edit" && account && String(account.schemeId) === form.schemeId)) : true) &&
          (id === 5 ? Boolean(form.customer && effectiveBranchId) : true),
      }))
    : [];
  const progress = openingWorkspace ? [
    { id: 1, label: t("form.stepProduct"), ready: readiness[0].ready },
    { id: 2, label: t("form.openingWorkspace.customerHolders"), ready: readiness[1].ready && readiness[2].ready },
    { id: 4, label: termWorkspace ? t("form.term.stepTerm") : t("form.openingWorkspace.accountDetails"), ready: readiness.slice(3, 5).every((item) => item.ready) },
    { id: 6, label: t("form.openingWorkspace.review"), ready: readiness.slice(5).every((item) => item.ready) && readiness.slice(0, 5).every((item) => item.ready) },
  ] : [];
  const termOverviewLabels = new Set([t("form.productType"), t("form.scheme"), t("form.customer"), t("form.operationMode"), t("form.holderName"), t("form.term.period"), t("form.term.slab"), t("form.term.roi"), t("form.term.maturityInstruction"), t("form.term.tdsDeduct"), t("form.term.collectPaymentMode")]);
  const termOverviewRows = termWorkspace ? [
    ...summarySections.flatMap((section) => section.rows).filter((row) => termOverviewLabels.has(row.label)),
    ...(summarySections.find((section) => section.title === t("form.stepApplication"))?.rows.filter((row) => row.label === t("form.branch")) ?? []),
    { label: t("form.stepNominees"), value: String(form.nomRegd && listedNominees.length ? listedNominees.length : nominees.length) },
    { label: t("form.stepSignatories"), value: String(signatories.length) },
  ] : undefined;

  return (
    <form
      autoComplete="off"
      ref={formRef}
      className={layout === "page" ? "flex flex-col gap-5" : "flex flex-col gap-4"}
      onSubmit={handleSubmit}
    >
      {layout === "dialog" ? (
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {steps.map((step) => {
            const active = form.step === step.id;
            const done = form.step > step.id;
            return (
              <li key={step.id}>
                <button
                  type="button"
                  disabled={!done && !active}
                  onClick={() => {
                    if (done) patch({ step: step.id });
                  }}
                  className={`w-full rounded-xl border px-3 py-2 text-start text-xs font-semibold ${
                    active
                      ? "border-brand bg-brand-soft text-brand-ink"
                      : "border-border bg-surface text-slate-600"
                  } disabled:cursor-default`}
                  aria-current={active ? "step" : undefined}
                >
                  {t("form.stepLabel", { current: step.id, total: steps.length })}
                  <span className="mt-0.5 block font-medium">{step.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      ) : null}

      <PageToast message={errorMessage ?? null} tone="error" />
      {optionLoadError && (
        <div className="flex flex-wrap items-center gap-2">
          <Alert tone="error">{t("form.optionsLoadError")}</Alert>
          <Button size="sm" variant="secondary" onClick={retryOptions}>
            {tCommon("retry")}
          </Button>
        </div>
      )}

      {openingWorkspace && <SavingsOpeningProgress items={progress} />}
      <div className={openingWorkspace ? "grid min-w-0 gap-4 xl:grid-cols-12 xl:items-start" : "contents"}>
      <div className={openingWorkspace ? "flex min-w-0 flex-col gap-3 xl:col-span-8" : "contents"}>

      {show(1) ? (
        <DepositAccountFormSection
          layout={layout}
          id="deposit-account-section-1"
          title={t("form.stepProduct")}
        >
          <DepositAccountProductStep
            mode={mode}
            isTerm={isTerm}
            locked={locked}
            account={account}
            form={form}
            products={products}
            productsLoading={productsLoading}
            productsError={productsError}
            selectedProduct={selectedProduct}
            selectedScheme={selectedScheme}
            schemeOptions={schemeOptions}
            fieldErrors={fieldErrors}
            kycStatus={kycCheck.status}
            kycBlocked={kycBlocked}
            missingKycText={missingKycText}
            onRetryProducts={retryProducts}
            onSelectProduct={selectProduct}
            onSelectScheme={selectScheme}
            savingsWorkspace={savingsWorkspace}
          />
        </DepositAccountFormSection>
      ) : null}

      {show(2) ? (
        <DepositAccountFormSection
          layout={layout}
          id="deposit-account-section-2"
          title={t("form.stepCustomer")}
        >
          <DepositAccountCustomerStep
            mode={mode}
            isTerm={isTerm}
            locked={locked}
            requiredCustType={requiredCustType}
            custTypes={custTypes}
            form={form}
            anchorLabel={anchorLabel}
            fieldErrors={fieldErrors}
            kycStatus={kycCheck.status}
            kycBlocked={kycBlocked}
            missingKycText={missingKycText}
            onSelectCustType={selectCustType}
            onSelectCustomer={selectCustomer}
            savingsWorkspace={openingWorkspace}
          />
        </DepositAccountFormSection>
      ) : null}

      {show(3) ? (
        <div
          id={layout === "page" ? "deposit-account-section-3" : undefined}
          className="scroll-mt-4 flex flex-col gap-5"
        >
          <DepositAccountFormSection
            layout={layout}
            id="deposit-account-holders"
            title={t("form.stepHolders")}
          >
            <DepositAccountHoldersStep
              form={form}
              opModes={opModes}
              categories={categories}
              age={age}
              groupMultiSignatorySwitch={groupMultiSignatorySwitch}
              singleSignatoryOptions={singleSignatoryOptions}
              joints={joints}
              shownHolder={shownHolder}
              fieldErrors={fieldErrors}
              onPatch={patch}
              onSelectMode={selectMode}
              onSelectSingleSignatory={selectSingleSignatory}
              onClearJointError={(field) =>
                setFieldErrors((current) => ({ ...current, [field]: "" }))
              }
            />
          </DepositAccountFormSection>
        </div>
      ) : null}

      {show(4) ? (
        <DepositAccountFormSection
          layout={layout}
          id="deposit-account-section-4"
          title={detailsStepLabel}
        >
          {isTerm && mode === "edit" ? (
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[
                [t("form.term.startDate"), account?.td?.startDate ? formatDateDMY(account.td.startDate) : t("dash")],
                [t("form.term.period"), termPeriodLabel],
                [t("form.term.roi"), account?.td?.roi == null ? t("dash") : `${format.number(account.td.roi, { maximumFractionDigits: 2 })}%`],
                [t("form.term.depositAmount"), account?.td?.instAmount == null ? t("dash") : format.number(account.td.instAmount, { style: "currency", currency: "INR", minimumFractionDigits: 2 })],
                [t("form.term.maturityDatePreview"), account?.td?.maturityDate ? formatDateDMY(account.td.maturityDate) : t("dash")],
                [t("form.term.maturityAmountPreview"), account?.td?.maturityAmount == null ? t("dash") : format.number(account.td.maturityAmount, { style: "currency", currency: "INR", minimumFractionDigits: 2 })],
              ].map(([label, value]) => <div key={label} className="min-w-0"><dt className="text-xs text-muted">{label}</dt><dd className="mt-1 break-words text-sm font-semibold tabular-nums text-foreground">{value}</dd></div>)}
            </dl>
          ) : isTerm ? (
            <DepositAccountTermDetails
              draft={form.term}
              prodTypeCd={prodTypeCd}
              applDate={form.applDate}
              minStartDate={tdMinStartDate}
              schemeId={form.schemeId}
              slabs={termSlabs}
              slabStatus={termSlabStatus}
              selectedSlab={selectedTermSlab}
              validSlab={validTermSlab}
              tenure={termTenure}
              tenureUnit={termUnit}
              interestType={selectedScheme?.inttTypeDesc ?? ""}
              interestPayout={selectedScheme?.inttPayoutDesc ?? ""}
              quote={activeQuote}
              quoteStatus={quoteKey ? quoteStatus : "idle"}
              quoteError={quoteError}
              onRetryQuote={retryQuote}
              onRetrySlabs={retryTermSlabs}
              onSlabSelect={(slab) => {
                setTermSlab({ slab, schemeId: form.schemeId, startDate: termStart });
                changeTermTenure(String(slab.minDuration), String(slab.termCd));
                setFieldErrors((current) => {
                  const next = { ...current };
                  delete next.tdSlab;
                  return next;
                });
              }}
              onTenureChange={changeTermTenure}
              maturityOptions={maturityOptions}
              paymentModes={paymentModes}
              fundingAccounts={fundingAccounts}
              fundingLoading={fundingLoading}
              fundingError={fundingError}
              allowSbDebit={mode === "create"}
              externalProjection={termWorkspace}
              siEnabled={siEnabled && mode === "create"}
              sbAccountOptions={sbAccountOptions}
              sbAccountsLoading={sbAccountsLoading}
              errors={fieldErrors}
              onChange={patchTerm}
            />
          ) : (
            <DepositAccountSavingsStep
              form={form}
              minStartDate={sbMinStartDate}
              locked={sbLocked}
              showAccountNo={false}
              scheme={selectedScheme}
              paymentModes={paymentModes}
              errors={fieldErrors}
              onChange={patch}
              savingsWorkspace={savingsWorkspace}
            />
          )}
        </DepositAccountFormSection>
      ) : null}

      {show(5) ? (
        <DepositAccountFormSection
          layout={layout}
          id="deposit-account-section-5"
          title={t("form.stepApplication")}
        >
          <DepositAccountApplicationStep
            locked={locked}
            businessDate={businessDate}
            form={form}
            effectiveBranchId={effectiveBranchId}
            branchOptions={branchOptions}
            officers={officers}
            fieldErrors={fieldErrors}
            onPatch={patch}
            onBranchChange={(branchId) => {
              patch({
                branchId,
                foId: "",
                ...(form.term.sbDebitAcId
                  ? { term: { ...form.term, sbDebitAcId: "" } }
                  : {}),
              });
              setFieldErrors((current) => ({
                ...current,
                branchId: "",
                tdSbDebitAcId: "",
              }));
            }}
          />
        </DepositAccountFormSection>
      ) : null}

      {show(6) ? (
        <DepositAccountFormSection
          layout={layout}
          id="deposit-account-section-6"
          title={t("form.stepNominees")}
          trailing={
            form.custTypeCd === CUST_TYPE_INDIVIDUAL ? (
              <CheckboxField
                label={t("form.nominee")}
                checked={form.nomRegd}
                onChange={(nomRegd) => {
                  patch({ nomRegd });
                  if (nomRegd) {
                    setNomineesLoading(Boolean(form.customer?.id));
                    setNomineesListError(null);
                    return;
                  }
                  setListedNominees([]);
                  setNomineesListError(null);
                  setNomineesLoading(false);
                }}
              />
            ) : undefined
          }
        >
          {form.custTypeCd === CUST_TYPE_INDIVIDUAL &&
          form.nomRegd &&
          (nomineesLoading || nomineesListError || listedNominees.length > 0) ? (
            <RegisteredNomineeList
              nominees={listedNominees}
              loading={nomineesLoading}
              error={nomineesListError}
            />
          ) : (
            <DepositAccountNomineeStep
              drafts={nominees}
              holderIds={[form.customer?.id, form.joint1?.id, form.joint2?.id].filter(
                (id): id is number => id != null,
              )}
              reservedShare={0}
              reservedCount={0}
              onDeactivate={(nomineeId) => {
                setDeactivateIds((ids) =>
                  ids.includes(nomineeId) ? ids : [...ids, nomineeId],
                );
                changeNominees(
                  nominees.filter((row) => row.nomineeId !== nomineeId),
                );
              }}
              groupAccount={form.custTypeCd === CUST_TYPE_GROUP}
              relations={relations}
              branchId={effectiveBranchId}
              errors={fieldErrors}
              onChange={changeNominees}
            />
          )}
        </DepositAccountFormSection>
      ) : null}

      {show(7) ? (
        <DepositAccountFormSection
          layout={layout}
          id="deposit-account-section-7"
          title={t("form.stepSignatories")}
          required
        >
          <DepositAccountSignatoryStep
            drafts={signatories}
            maxSignatories={maxSignatories}
            isSingle={Number(form.opModeCd) === OP_MODE_SINGLE}
            mode={signatoryMode}
            holders={[form.customer, form.joint1, form.joint2].filter(
              (holder): holder is DepositCustomer => holder != null,
            )}
            groupId={
              form.custTypeCd === CUST_TYPE_GROUP ? (form.customer?.id ?? null) : null
            }
            branchId={effectiveBranchId}
            authorisedEmpty={
              Number(form.opModeCd) === OP_MODE_SIGNATORY && signatories.length === 0
            }
            errors={fieldErrors}
            savingsWorkspace={openingWorkspace}
            onChange={changeSignatories}
            onDeactivate={(signatoryId) => {
              setSignatoryDeactivateIds((ids) =>
                ids.includes(signatoryId) ? ids : [...ids, signatoryId],
              );
              changeSignatories(
                signatories.filter((row) => row.signatoryId !== signatoryId),
              );
            }}
          />
        </DepositAccountFormSection>
      ) : null}

      </div>
      {openingWorkspace && <SavingsOpeningOverview amount={openingAmount} rate={form.sbRoi} minimum={selectedScheme?.minBalance ?? null} items={readiness} sections={summarySections} overviewRows={termOverviewRows} hideOpeningMetrics={termWorkspace} projection={termWorkspace && mode === "create" ? <TermMaturityProjection quote={activeQuote} status={quoteKey ? quoteStatus : "idle"} error={quoteError} onRetry={retryQuote} /> : undefined} />}
      </div>

      {showSummary && !openingWorkspace ? (
        <DepositAccountFormSection
          layout={layout}
          id="deposit-account-section-8"
          title={t("form.stepSummary")}
          collapsible
          defaultExpanded={false}
        >
          <DepositAccountSummaryStep sections={summarySections} />
        </DepositAccountFormSection>
      ) : null}

      <div className={openingWorkspace ? "sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-3 shadow-[var(--shadow-card)]" : "flex flex-wrap justify-end gap-2 border-t border-border pt-4"}>
        {openingWorkspace && <div className="min-w-0"><p className="text-xs text-muted">{termWorkspace ? t(mode === "edit" ? "form.term.depositAmount" : "form.term.collectAmount") : t("form.sb.opening")}</p><p className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">{termWorkspace && (!form.term.instAmount.trim() || !Number.isFinite(termAmount) || termAmount <= 0) ? t("dash") : format.number(termWorkspace ? termAmount : Number.isFinite(openingAmount) && openingAmount >= 0 ? openingAmount : 0, { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p><p className="text-xs text-muted">{t(readiness.every((item) => item.ready) ? "form.openingWorkspace.ready" : "form.openingWorkspace.incomplete")}</p></div>}
        <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
          {t("form.cancel")}
        </Button>
        {layout === "dialog" && form.step > 1 ? (
          <Button
            type="button"
            variant="secondary"
            disabled={saving}
            onClick={() => patch({ step: (form.step - 1) as Step })}
          >
            {t("form.back")}
          </Button>
        ) : null}
        {layout === "dialog" && form.step < LAST_STEP ? (
          <Button
            type="button"
            icon={ArrowRight}
            disabled={form.step === 2 && kycGateBlocking}
            onClick={goNext}
          >
            {t("form.next")}
          </Button>
        ) : (
          <Button
            type="button"
            icon={Save}
            loading={saving}
            disabled={saving || kycGateBlocking}
            onClick={saveAccount}
          >
            {saving ? t("form.saving") : mode === "edit" ? tCommon("save") : t("form.submit")}
          </Button>
        )}
        </div>
      </div>
    </form>
  );
}
