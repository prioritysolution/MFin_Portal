"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  CalendarCheck,
  Clock,
  Calculator,
  CircleX,
  ClipboardCheck,
  LogOut,
  ReceiptText,
  RefreshCw,
  Save,
  Send,
  ShieldCheck,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/Badge";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { CheckboxField, DateField, SelectField, TextAreaField, TextField } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { showToast } from "@/components/ui/toast";
import { calculateSettlement, isFdSettlementClientError } from "../services/fd-settlement-client";
import { useBusinessDay } from "@/features/auth/hooks/useBusinessDay";
import { fetchApplOptions } from "@/features/master/appl-options/services/appl-options-client";
import { PAY_MODE_CD } from "../mappers/fd-settlement.mapper";
import {
  CustomerPanel,
  DepositPanel,
  FinancialSummary,
  Fact,
  MisPanel,
  Panel,
  QuoteBreakdown,
  useSettlementFormat,
} from "./SettlementPanels";
import type {
  PaymentMode,
  ReasonCode,
  SettlementAccount,
  SettlementDraft,
  SettlementQuote,
  SettlementRequest,
} from "../types/fd-settlement.types";

export type SettlementSaveRequest = {
  draft: SettlementDraft;
  quote: SettlementQuote | null;
  document: File | null;
  submit: boolean;
};

type SettlementWorkspaceProps = {
  account: SettlementAccount;
  renewal: boolean;
  request: SettlementRequest | null;
  busy: boolean;
  writesEnabled: boolean;
  onBack: () => void;
  onSave: (request: SettlementSaveRequest) => Promise<void>;
  onReject: () => void;
  onPost: () => void;
  onReceipt: () => void;
};

function blankDraft(account: SettlementAccount, request: SettlementRequest | null, renewal: boolean): SettlementDraft {
  return {
    savingsAccountId: String(request?.savingsAccountId ?? account.linkedAccount?.accountId ?? ""),
    penaltyRateOverride: request?.penaltyRateOverride == null ? "" : String(request.penaltyRateOverride),
    settlementType: request?.settlementType ?? (renewal && account.isRenewable ? "renewal" : account.defaultSettlementDate && account.maturityDate ? (account.defaultSettlementDate < account.maturityDate ? "premature" : "maturity") : ""),
    settlementDate: request?.settlementDate || account.defaultSettlementDate || "",
    reason: request?.reason ?? "",
    remarks: request?.remarks ?? "",
    paymentMode: request && ((request.status !== "draft" && request.status !== "rejected") || request.paymentMode === "cash" || request.paymentMode === "savings") ? request.paymentMode : "",
    beneficiaryAccount: request?.beneficiaryAccount || account.linkedAccount?.accountNo || "",
    beneficiaryName: request?.beneficiaryName || account.linkedAccount?.name || account.customerName,
    ifsc: request?.ifsc ?? "",
    chequeRef: request?.chequeRef ?? "",
    verified: request != null && request.status !== "draft" && request.status !== "rejected",
    documentName: request?.documentName ?? "",
  };
}

export function SettlementWorkspace({
  account,
  renewal,
  request,
  busy,
  writesEnabled,
  onBack,
  onSave,
  onReject,
  onPost,
  onReceipt,
}: SettlementWorkspaceProps) {
  const t = useTranslations("deposits.fdSettlement");
  const { businessDay } = useBusinessDay();
  const { money, dateLabel } = useSettlementFormat();
  const locked = request != null && request.status !== "draft" && request.status !== "rejected";
  const [draft, setDraft] = useState<SettlementDraft>(() => blankDraft(account, request, renewal));
  const [quote, setQuote] = useState<SettlementQuote | null>(request?.quote ?? null);
  const [quoteReady, setQuoteReady] = useState(locked && request?.quote != null);
  const [quotedOnce, setQuotedOnce] = useState(request?.quote != null);
  const [calculating, setCalculating] = useState(false);
  const [saving, setSaving] = useState<"draft" | "submit" | null>(null);
  const [apiError, setApiError] = useToastText();
  const [reviewOpen, setReviewOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [paymentLabels, setPaymentLabels] = useState<Record<number, string>>({});
  const quoteGeneration = useRef(0);
  const calculationController = useRef<AbortController | null>(null);
  useEffect(() => () => calculationController.current?.abort(), []);
  const savingRef = useRef(false);
  const dateEdited = useRef(false);
  const initialPreview = useRef({ accountId: account.id, draft: blankDraft(account, request, renewal), maturityDate: account.maturityDate, skip: Boolean(request) || !account.eligible || !writesEnabled || renewal });
  const previewStarted = useRef(false);
  const isRenewal = draft.settlementType === "renewal";
  const savingsAccounts = account.payoutSavingsAccounts;
  const branchBusinessDate = businessDay && businessDay.branchId != null && businessDay.branchId === account.branchId
    ? businessDay.businessDate
    : null;

  const maxDate = branchBusinessDate || account.defaultSettlementDate || undefined;
  const usableQuote = quoteReady && quote != null && (!quote.expiresOn || !maxDate || quote.expiresOn >= maxDate);
  const payoutRequired = !isRenewal || (usableQuote && quote.renewal != null && quote.renewal.payout > 0);
  const noPayout = isRenewal && usableQuote && quote.renewal?.payout === 0;
  const adminPostingRequired = request?.status === "approved" && (
    (request.penaltyRateOverride != null && !account.canOverridePenaltyRate) ||
    (request.settlementType === "premature" && Boolean(account.lockEndDate) && request.settlementDate < (account.lockEndDate ?? "") && !account.canSettleDuringLock)
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetchApplOptions(41, false, controller.signal).then((options) => {
      if (!controller.signal.aborted) setPaymentLabels(Object.fromEntries(options.filter((option) => option.isActive).map((option) => [option.optCode, option.optDescription])));
    }).catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!branchBusinessDate || request || locked || dateEdited.current) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled || dateEdited.current || initialPreview.current.draft.settlementDate === branchBusinessDate) return;
      quoteGeneration.current += 1;
      calculationController.current?.abort();
      setCalculating(false);
      setQuoteReady(false);
      setDraft((current) => ({
        ...current,
        settlementDate: branchBusinessDate,
        settlementType: current.settlementType === "renewal" ? "renewal" : account.maturityDate ? (branchBusinessDate < account.maturityDate ? "premature" : "maturity") : "",
      }));
    });
    return () => { cancelled = true; };
  }, [branchBusinessDate, account.maturityDate, locked, request]);

  useEffect(() => {
    const invalidate = () => { quoteGeneration.current += 1; calculationController.current?.abort(); setCalculating(false); setQuoteReady(false); };
    window.addEventListener("mfin:settlement-policy-changed", invalidate);
    return () => window.removeEventListener("mfin:settlement-policy-changed", invalidate);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let controller: AbortController | null = null;
    queueMicrotask(() => {
      const initial = initialPreview.current;
      const { settlementType, settlementDate } = initial.draft;
      if (cancelled || previewStarted.current || initial.skip || quoteGeneration.current !== 0 || !settlementType || !settlementDate || (settlementType === "renewal" && initial.maturityDate && settlementDate < initial.maturityDate)) return;
      previewStarted.current = true;
      controller = new AbortController();
      calculationController.current = controller;
      const generation = ++quoteGeneration.current;
      setCalculating(true);
      void calculateSettlement({ accountId: initial.accountId, settlementType, settlementDate }, controller.signal).then((result) => {
        if (controller?.signal.aborted || generation !== quoteGeneration.current) return;
        setQuote(result);
        setQuoteReady(true);
        setQuotedOnce(true);
      }).catch((error: unknown) => {
        if (!controller?.signal.aborted && generation === quoteGeneration.current) setApiError(isFdSettlementClientError(error) ? error.message : t("notices.calculateFailed"));
      }).finally(() => {
        if (!controller?.signal.aborted && generation === quoteGeneration.current) setCalculating(false);
      });
    });
    return () => { cancelled = true; controller?.abort(); };
  }, [setApiError, t]);

  function patch(partial: Partial<SettlementDraft>, affectsQuote = false) {
    setDraft((current) => ({ ...current, ...partial }));
    if (affectsQuote && !locked) { quoteGeneration.current += 1; calculationController.current?.abort(); setCalculating(false); setQuoteReady(false); }
  }

  function showErrors(messages: string[]) {
    for (const message of messages) showToast(message, "error");
  }

  function requestLeave() {
    const dirty =
      !locked &&
      (quoteReady ||
        draft.settlementType !== "" ||
        draft.settlementDate !== "" ||
        draft.reason !== "" ||
        draft.remarks !== "" ||
        draft.documentName !== "");
    if (dirty) {
      setLeaveOpen(true);
      return;
    }
    onBack();
  }

  async function calculate() {
    if (!writesEnabled || isRenewal) return;
    const next: string[] = [];
    if (!draft.settlementType) next.push(t("validation.type"));
    if ((!draft.settlementDate && !isRenewal) || (draft.settlementDate && maxDate && draft.settlementDate > maxDate)) next.push(t("validation.date"));
    if (isRenewal && draft.settlementDate && account.maturityDate && draft.settlementDate < account.maturityDate) next.push(t("renewalDateError"));
    showErrors(next);
    if (next.length > 0 || !draft.settlementType) return;
    setQuoteReady(false);
    const generation = ++quoteGeneration.current;
    calculationController.current?.abort();
    const controller = new AbortController();
    calculationController.current = controller;
    setCalculating(true);
    try {
      const result = await calculateSettlement({
        accountId: account.id,
        settlementType: draft.settlementType,
        settlementDate: draft.settlementDate || undefined,
        penaltyRateOverride: draft.settlementType === "premature" && draft.penaltyRateOverride !== "" ? Number(draft.penaltyRateOverride) : undefined,
      }, controller.signal);
      if (generation !== quoteGeneration.current) return;
      if (result.settlementDate) setDraft((current) => ({ ...current, settlementDate: result.settlementDate }));
      setQuote(result);
      setQuoteReady(true);
      setQuotedOnce(true);
    } catch (error) {
      if (!controller.signal.aborted && generation === quoteGeneration.current) setApiError(isFdSettlementClientError(error) ? error.message : t("notices.calculateFailed"));
    } finally {
      if (generation === quoteGeneration.current) setCalculating(false);
    }
  }

  async function save(submit: boolean) {
    if (savingRef.current) return;
    savingRef.current = true;
    setSaving(submit ? "submit" : "draft");
    try {
      await onSave({ draft, quote: usableQuote ? quote : null, document: null, submit });
    } catch (error) {
      if (isFdSettlementClientError(error)) {
        const fields = (error.details as { fieldErrors?: Record<string, string[]> } | null)?.fieldErrors ?? {};
        if (fields.net_payable || fields.account_id || fields.quote_id) setQuoteReady(false);
      }
      setApiError(isFdSettlementClientError(error) ? error.message : t("notices.saveFailed"));
    } finally {
      savingRef.current = false;
      setSaving(null);
    }
  }

  function validatePayout(): string[] {
    const next: string[] = [];
    if (!usableQuote) next.push(t("validation.quote"));
    if (!draft.reason) next.push(t("validation.reason"));
    if (payoutRequired) {
      if (!modeOptions.some((option) => option.value === draft.paymentMode)) next.push(t("validation.payment"));
      if (draft.paymentMode === "savings" && !savingsAccounts.some((entry) => String(entry.accountId) === draft.savingsAccountId)) next.push(t("validation.beneficiary"));
      if (draft.paymentMode === "neft" && !draft.beneficiaryAccount.trim()) next.push(t("validation.beneficiary"));
      if (draft.paymentMode === "neft" && !draft.ifsc.trim()) next.push(t("validation.ifsc"));
      if (draft.paymentMode === "cheque" && !draft.chequeRef.trim()) next.push(t("validation.cheque"));
    }
    if (!draft.verified) next.push(t("validation.declaration"));
    return next;
  }

  function openReview() {
    const next = validatePayout();
    showErrors(next);
    if (next.length > 0) return;
    setConfirmed(false);
    setReviewOpen(true);
  }

  function submitReview() {
    if (!confirmed) {
      showErrors([t("validation.confirm")]);
      return;
    }
    const errors = validatePayout();
    if (errors.length) { showErrors(errors); return; }
    setReviewOpen(false);
    void save(true);
  }

  const allowedTypes = new Set(account.permittedTypes);
  if (account.isRenewable && (renewal || isRenewal)) allowedTypes.add("renewal");
  if (account.isRenewable && (renewal || isRenewal)) allowedTypes.add("maturity");
  const typeOptions = [...allowedTypes].map((value) => ({
    value,
    label: value === "renewal" ? t("renewalTab") : t(`workspace.types.${value}`),
  }));
  const reasonOptions = (["customer", "financial", "other"] as const).map((value) => ({
    value,
    label: t(`workspace.reasons.${value}`),
  }));
  const availableModes = account.paymentMethods.length
    ? account.paymentMethods
    : (Object.keys(PAY_MODE_CD) as PaymentMode[]).filter((mode) => paymentLabels[PAY_MODE_CD[mode]]);
  const modeOptions = availableModes
    .filter((mode) => mode === "cash" || mode === "savings" || (locked && mode === draft.paymentMode))
    .filter((mode) => mode !== "savings" || locked || savingsAccounts.length > 0)
    .map((value) => ({
      value,
      label: paymentLabels[PAY_MODE_CD[value]] ?? t(`workspace.modes.${value}`),
    }));
  if (locked && draft.paymentMode && !modeOptions.some((option) => option.value === draft.paymentMode)) {
    modeOptions.push({ value: draft.paymentMode, label: paymentLabels[PAY_MODE_CD[draft.paymentMode]] ?? t(`workspace.modes.${draft.paymentMode}`) });
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {(isRenewal || request) && <div className="flex flex-wrap items-center gap-2">
        {isRenewal && <Badge tone="violet" caps={false}>{t("renewalTab")}</Badge>}
        {request && <Badge tone={request.status === "rejected" ? "danger" : request.status === "settled" ? "success" : "warning"} caps={false}>
          {t(`requestStatuses.${request.status}`)}
        </Badge>}
      </div>}

      <PageToast message={apiError} tone="error" />
      {(!writesEnabled || isRenewal) && <Alert tone="warning">{t("writesUnavailable")}</Alert>}
      <PageToast message={request?.rejectionReason || null} tone="error" />
      {adminPostingRequired && <Alert tone="warning">{t("adminPostingRequired")}</Alert>}

      <CustomerPanel account={account} />
      <FinancialSummary account={account} />
      <DepositPanel account={account} businessDate={branchBusinessDate} quote={usableQuote ? quote : null} />
      <MisPanel account={account} />

          <Panel title={t("workspace.request")}>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2">
              <fieldset className="min-w-0 sm:col-span-2" disabled={locked}>
                <legend className="mb-2 text-xs font-semibold text-foreground">{t("workspace.type")} <span className="text-danger">*</span></legend>
                <div className={`grid gap-2 ${typeOptions.length > 1 ? "sm:grid-cols-3" : "sm:max-w-xs"}`}>
                  {typeOptions.map((option) => {
                    const Icon = option.value === "renewal" ? RefreshCw : option.value === "premature" ? Clock : CalendarCheck;
                    const selected = draft.settlementType === option.value;
                    const tone = option.value === "renewal" ? "border-violet-400 bg-violet-50 text-violet-800 dark:bg-violet-950/40 dark:text-violet-200" : option.value === "premature" ? "border-orange-400 bg-orange-50 text-orange-800 dark:bg-orange-950/40 dark:text-orange-200" : "border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200";
                    return <label key={option.value} className={`flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm font-medium focus-within:ring-2 focus-within:ring-brand/50 ${selected ? tone : "border-border bg-surface text-foreground"} ${locked ? "cursor-not-allowed opacity-70" : ""}`}>
                      <input type="radio" name="settlement-type" value={option.value} checked={selected} onChange={() => patch({ settlementType: option.value }, true)} className="accent-current" />
                      <Icon className="h-4 w-4 shrink-0" aria-hidden /> <span className="break-words">{option.label}</span>
                    </label>;
                  })}
                </div>
              </fieldset>
              <DateField
                label={t("workspace.date")}
                value={draft.settlementDate}
                min={isRenewal ? account.maturityDate || undefined : undefined}
                max={maxDate}
                required
                disabled={locked}
                onChange={(value) => {
                  dateEdited.current = true;
                  patch({
                    settlementDate: value,
                    settlementType: isRenewal ? "renewal" : value && account.maturityDate ? (value < account.maturityDate ? "premature" : "maturity") : "",
                  }, true);
                }}
              />
              <SelectField
                label={t("workspace.reason")}
                value={draft.reason}
                required
                disabled={locked}
                options={reasonOptions}
                placeholder={t("workspace.choose")}
                onChange={(value) => patch({ reason: value as ReasonCode }, true)}
              />
            </div>
            <TextAreaField
              label={t("workspace.remarks")}
              value={draft.remarks}
              disabled={locked}
              onChange={(value) => patch({ remarks: value })}
            />
            {locked || !writesEnabled || isRenewal ? null : (
              <Button type="button" size="sm" className="w-full sm:w-auto sm:self-end" icon={Calculator} onClick={calculate} loading={calculating}>
                {calculating ? t("actions.calculating") : t("actions.calculate")}
              </Button>
            )}
          </Panel>
      <div className="grid min-w-0 items-start gap-4 xl:grid-cols-12">
        <div className="min-w-0 xl:col-span-7">
          <Panel title={t("workspace.payout")}>
            {noPayout ? (
              <Alert tone="success">{t("renewalNoPayout")}</Alert>
            ) : !usableQuote && !locked ? (
              <p className="text-sm text-muted">{t(isRenewal ? "renewalQuoteFirst" : "workspace.quoteEmpty")}</p>
            ) : modeOptions.length === 0 ? (
              <p className="text-sm text-muted">{t("workspace.noPaymentMethods")}</p>
            ) : (
              <>
                <SelectField
                  label={t("workspace.mode")}
                  value={draft.paymentMode}
                  required
                  disabled={locked}
                  options={modeOptions}
                  placeholder={t("workspace.choose")}
                  onChange={(value) => {
                    const mode = value as PaymentMode;
                    const linked = savingsAccounts.find((entry) => String(entry.accountId) === draft.savingsAccountId);
                    patch({
                      paymentMode: mode,
                      beneficiaryAccount: mode === "savings" ? linked?.accountNo ?? "" : draft.paymentMode === "savings" ? "" : draft.beneficiaryAccount,
                      beneficiaryName: mode === "savings" ? linked?.name || account.customerName : account.customerName,
                    });
                  }}
                />
                {draft.paymentMode === "savings" ? (
                  <SelectField
                    label={t("workspace.beneficiaryAccount")}
                    value={draft.savingsAccountId}
                    required
                    disabled={locked}
                    options={savingsAccounts.map((entry) => ({ value: String(entry.accountId), label: entry.accountNo || `#${entry.accountId}` }))}
                    onChange={(value) => {
                      const entry = savingsAccounts.find((item) => String(item.accountId) === value);
                      patch({ savingsAccountId: value, beneficiaryAccount: entry?.accountNo ?? "", beneficiaryName: entry?.name || account.customerName });
                    }}
                  />
                ) : null}
                {draft.paymentMode === "neft" ? (
                  <>
                    <TextField label={t("workspace.beneficiaryAccount")} value={draft.beneficiaryAccount} disabled={locked} onChange={(value) => patch({ beneficiaryAccount: value })} />
                    <TextField label={t("workspace.ifsc")} value={draft.ifsc} disabled={locked} onChange={(value) => patch({ ifsc: value })} />
                  </>
                ) : null}
                {draft.paymentMode === "cheque" ? (
                  <TextField label={t("workspace.chequeRef")} value={draft.chequeRef} disabled={locked} onChange={(value) => patch({ chequeRef: value })} />
                ) : null}
                {draft.paymentMode ? (
                  <div className="space-y-2 rounded-lg bg-surface-muted p-3">
                    <Fact label={t("workspace.beneficiaryName")} value={draft.beneficiaryName || t("dash")} />
                    <div className="flex justify-between gap-3 text-sm"><span className="text-muted">{t("workspace.amount")}</span><span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-300">{usableQuote ? money(quote.renewal?.payout ?? quote.netPayable) : t("dash")}</span></div>
                  </div>
                ) : null}
              </>
            )}
          </Panel>

        </div>
        <div className="min-w-0 xl:sticky xl:top-4 xl:col-span-5">
          <Panel title={t("workspace.calculation")} icon={Calculator}>
            {calculating ? <div className="space-y-3" role="status" aria-label={t("actions.calculating")}><div className="h-4 w-2/3 rounded bg-surface-muted" /><div className="h-4 w-full rounded bg-surface-muted" /><div className="h-12 rounded bg-surface-muted" /></div> : usableQuote ? (
              <QuoteBreakdown quote={quote} />
            ) : (
              <p className="text-sm text-muted">{quotedOnce ? t("workspace.quoteStale") : t("workspace.quoteEmpty")}</p>
            )}
          </Panel>

        </div>
      </div>

      <div className="rounded-xl border border-border bg-surface p-3 shadow-[var(--shadow-card)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-2.5">
          <div className="flex min-w-0 items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
            <div><p className="text-sm font-semibold text-foreground">{t("workspace.verificationTitle")}</p><p className="text-xs text-muted">{t("workspace.verificationHint")}</p></div>
          </div>
          {locked ? <span className="text-sm text-muted">{t("workspace.declarationConfirmed")}</span> : <CheckboxField label={t("workspace.declaration")} checked={draft.verified} onChange={(checked) => patch({ verified: checked })} />}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5">
          <div><p className="text-xs text-muted">{t("workspace.lines.net")}</p><p className={`text-lg font-semibold tabular-nums ${usableQuote && quote.netPayable > 0 ? "text-emerald-700 dark:text-emerald-300" : "text-foreground"}`}>{usableQuote ? money(quote.netPayable) : t("dash")}</p></div>
          <div className="flex flex-wrap gap-2">
        {writesEnabled && locked && request?.status === "pending" ? (
          <>
            <Button type="button" variant="secondary" icon={ArrowLeft} onClick={onBack} disabled={busy}>{t("actions.back")}</Button>
            <Link href="/approval/deposit?item_type=td_settlement" className="inline-flex min-h-10 items-center rounded-lg border border-brand/25 bg-brand-soft px-3 text-sm font-semibold text-brand-ink hover:border-brand focus-visible:outline-2 focus-visible:outline-brand">
              {t("depositApprovalLink")}
            </Link>
          </>
        ) : null}
        {writesEnabled && locked && request?.status === "approved" ? (
          <>
            <Button type="button" variant="secondary" icon={ArrowLeft} onClick={onBack} disabled={busy}>{t("actions.back")}</Button>
            <Button type="button" variant="danger" icon={CircleX} onClick={onReject} disabled={busy}>{t("actions.reject")}</Button>
            <Button
              type="button"
              icon={Send}
              onClick={onPost}
              loading={busy}
              disabled={adminPostingRequired}
            >
              {t("actions.post")}
            </Button>
          </>
        ) : null}
        {locked && request?.status === "settled" ? (
          <>
            <Button type="button" variant="secondary" icon={ArrowLeft} onClick={onBack}>{t("actions.back")}</Button>
            <Button type="button" icon={ReceiptText} onClick={onReceipt}>{t("actions.receipt")}</Button>
          </>
        ) : null}
        {!locked && writesEnabled && !isRenewal ? (
          <>
            <Button type="button" variant="secondary" icon={X} onClick={requestLeave} disabled={saving != null}>{t("actions.cancel")}</Button>
            <Button
              type="button"
              variant="secondary"
              icon={Save}
              loading={saving === "draft"}
              disabled={saving != null}
              onClick={() => {
                const next: string[] = [];
                if (!draft.settlementType) next.push(t("validation.type"));
                if (!draft.settlementDate) next.push(t("validation.date"));
                if (!draft.reason) next.push(t("validation.reason"));
                showErrors(next);
                if (next.length === 0) void save(false);
              }}
            >
              {t("actions.saveDraft")}
            </Button>
            <Button
              type="button"
              icon={ClipboardCheck}
              onClick={openReview}
              loading={saving === "submit"}
              disabled={(payoutRequired && modeOptions.length === 0) || saving != null}
            >
              {t("actions.review")}
            </Button>
          </>
        ) : null}
        {((!writesEnabled && request?.status !== "settled") || (isRenewal && !locked && writesEnabled)) && <Button type="button" variant="secondary" icon={ArrowLeft} onClick={onBack}>{t("actions.back")}</Button>}
          </div>
        </div>
      </div>

      <Modal
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title={t("review.title")}
        subtitle={t("review.subtitle")}
        size="md"
        confirmOnClose={false}
        confirmOnSave={false}
        footer={
          <>
            <Button type="button" variant="secondary" icon={ArrowLeft} onClick={() => setReviewOpen(false)}>{t("actions.back")}</Button>
            <Button type="button" icon={Send} onClick={submitReview}>{t("actions.submit")}</Button>
          </>
        }
      >
        <div className="flex flex-col gap-2">
          <Fact label={t("review.account")} value={account.accountNumber} />
          <Fact label={t("review.customer")} value={account.customerName} />
          <Fact label={t("review.type")} value={draft.settlementType === "renewal" ? t("renewalTab") : draft.settlementType ? t(`workspace.types.${draft.settlementType}`) : t("dash")} />
          <Fact label={t("review.date")} value={dateLabel(draft.settlementDate)} />
          {!noPayout && <Fact label={t("review.mode")} value={draft.paymentMode ? paymentLabels[PAY_MODE_CD[draft.paymentMode]] ?? t(`workspace.modes.${draft.paymentMode}`) : t("dash")} />}
          {!noPayout && draft.paymentMode !== "cash" && <Fact label={t("review.beneficiary")} value={draft.beneficiaryAccount || t("dash")} />}
          {quote?.renewal && <>
            <Fact label={t("renewalPrincipal")} value={money(quote.renewal.principal)} />
            <Fact label={t("renewalPayout")} value={money(quote.renewal.payout)} />
          </>}
          {usableQuote && <div className="mt-2 border-t border-border pt-3"><QuoteBreakdown quote={quote} /></div>}
          <Fact label={t("workspace.attachedDocument")} value={draft.documentName || t("workspace.noDocument")} />
          <CheckboxField label={t("workspace.confirm")} checked={confirmed} onChange={setConfirmed} />
        </div>
      </Modal>

      <Modal
        open={leaveOpen}
        onClose={() => setLeaveOpen(false)}
        title={t("notices.unsavedTitle")}
        subtitle={t("notices.unsavedMessage")}
        size="sm"
        confirmOnClose={false}
        confirmOnSave={false}
        footer={
          <>
            <Button type="button" variant="secondary" icon={ArrowLeft} onClick={() => setLeaveOpen(false)}>{t("actions.back")}</Button>
            <Button type="button" variant="danger" icon={LogOut} onClick={onBack}>{t("actions.leave")}</Button>
          </>
        }
      >
        {null}
      </Modal>
    </div>
  );
}
