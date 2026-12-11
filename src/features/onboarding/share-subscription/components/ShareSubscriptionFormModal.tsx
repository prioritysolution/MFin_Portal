"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { Search, Send } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { DateField, SelectField, TextField } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import type { SelectOption } from "@/components/ui/Select";
import {
  CUST_TYPE_INDIVIDUAL,
  PAYMENT_MODE_CASH,
  STATUS_ENTERED,
} from "../share-subscription.constants";
import { cents, moneyAmount, wholeNumber } from "../share-subscription.utils";
import {
  addShareSubscription,
  fetchShareHolding,
  isShareSubscriptionClientError,
} from "../services/share-subscription-client";
import type { ShareHolding, ShareSubscription } from "../types/share-subscription.types";
import type { SubscriberItem } from "@/features/lookups";

const SubscriberPickerModal = dynamic(
  () => import("@/features/lookups").then((mod) => mod.SubscriberPickerModal),
  { ssr: false },
);

type ShareSubscriptionFormModalProps = {
  open: boolean;
  today: string;
  custTypeOptions: SelectOption[];
  paymentModeOptions: SelectOption[];
  onClose: () => void;
  onCreated: (item: ShareSubscription, message: string) => void;
};

export function ShareSubscriptionFormModal({
  open,
  today,
  custTypeOptions,
  paymentModeOptions,
  onClose,
  onCreated,
}: ShareSubscriptionFormModalProps) {
  const t = useTranslations("onboarding.shareSubscription");
  const format = useFormatter();
  const formId = useId();

  const [custTypeCd, setCustTypeCd] = useState(String(CUST_TYPE_INDIVIDUAL));
  const [subscribers, setSubscribers] = useState<SubscriberItem[]>([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerOpened, setPickerOpened] = useState(false);
  const [customerId, setCustomerId] = useState("");
  const [holdingState, setHoldingState] = useState<{
    key: string;
    holding: ShareHolding | null;
    error: string | null;
  }>({ key: "", holding: null, error: null });
  const [subscriptionDate, setSubscriptionDate] = useState(today);
  const [shares, setShares] = useState("");
  const [paid, setPaid] = useState("");
  const [paidTouched, setPaidTouched] = useState(false);
  const [paymentModeCd, setPaymentModeCd] = useState(String(PAYMENT_MODE_CASH));
  const [refNo, setRefNo] = useState("");
  const [remarks, setRemarks] = useState("");
  const [formError, setFormError] = useToastText();
  const [saving, setSaving] = useState(false);
  const [seenOpen, setSeenOpen] = useState(false);

  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open) {
      setCustTypeCd(String(CUST_TYPE_INDIVIDUAL));
      setSubscribers([]);
      setCustomerId("");
      setHoldingState({ key: "", holding: null, error: null });
      setSubscriptionDate(today);
      setShares("");
      setPaid("");
      setPaidTouched(false);
      setPaymentModeCd(String(PAYMENT_MODE_CASH));
      setRefNo("");
      setRemarks("");
      setFormError(null);
      setPickerOpen(false);
    }
  }

  const holdingKey = open && customerId ? `${custTypeCd}:${customerId}` : "";
  const holding =
    holdingKey && holdingState.key === holdingKey ? holdingState.holding : null;
  const holdingError =
    holdingKey && holdingState.key === holdingKey ? holdingState.error : null;
  const holdingLoading = Boolean(holdingKey) && holdingState.key !== holdingKey;

  const selected = subscribers.find((item) => String(item.id) === customerId) ?? null;
  const shareCount = wholeNumber(shares);
  const subscriptionAmount =
    holding && shareCount != null ? cents(shareCount * holding.faceValue) / 100 : null;
  const paidValue = paidTouched ? moneyAmount(paid) : subscriptionAmount;
  const outstanding =
    subscriptionAmount != null && paidValue != null
      ? Math.max(0, cents(subscriptionAmount - paidValue) / 100)
      : null;

  const money = useCallback(
    (value: number | null) =>
      value == null ? "—" : format.number(value, { style: "currency", currency: "INR" }),
    [format],
  );

  useEffect(() => {
    if (!holdingKey || !customerId) return;
    let cancelled = false;
    fetchShareHolding({ custTypeCd: Number(custTypeCd), customerId: Number(customerId) })
      .then((result) => {
        if (!cancelled) {
          setHoldingState({ key: holdingKey, holding: result, error: null });
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setHoldingState({
            key: holdingKey,
            holding: null,
            error: isShareSubscriptionClientError(error) ? error.message : t("form.holdingError"),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [custTypeCd, customerId, holdingKey, t]);

  function resetSubscriber() {
    setSubscribers([]);
    setCustomerId("");
    setFormError(null);
  }

  function pickSubscriber(item: SubscriberItem) {
    setSubscribers([item]);
    setCustomerId(String(item.id));
    setPaidTouched(false);
    setPaid("");
    setFormError(null);
    setPickerOpen(false);
  }

  const maxLimit =
    holding?.maxShares != null && holding.maxShares > 0 ? holding.maxShares : null;

  function sharesError(value: string): string | undefined {
    if (!value.trim()) return undefined;
    const count = wholeNumber(value);
    if (count == null) return t("form.errors.sharesInvalid");
    if (holding?.minShares != null && count < holding.minShares) {
      return t("form.errors.sharesBelowMin", { min: holding.minShares });
    }
    if (
      maxLimit != null &&
      holding &&
      holding.totalShares + holding.pendingShares + count > maxLimit
    ) {
      return t("form.errors.sharesAboveMax", {
        max: maxLimit,
        available: Math.max(
          0,
          maxLimit - holding.totalShares - holding.pendingShares,
        ),
      });
    }
    return undefined;
  }

  function paidError(): string | undefined {
    if (!paidTouched || subscriptionAmount == null) return undefined;
    const value = moneyAmount(paid);
    if (value == null) return t("form.errors.paidInvalid");
    if (cents(value) > cents(subscriptionAmount)) {
      return t("form.errors.paidExceeds", { amount: money(subscriptionAmount) });
    }
    return undefined;
  }

  function validateForm(): string | null {
    if (!selected) return t("form.errors.subscriberRequired");
    if (!holding) return t("form.errors.holdingRequired");
    if (!subscriptionDate) return t("form.errors.dateRequired");
    if (subscriptionDate > today) return t("form.errors.futureDate");
    if (shareCount == null) return t("form.errors.sharesInvalid");
    const shareMessage = sharesError(shares);
    if (shareMessage) return shareMessage;
    const paidMessage = paidError();
    if (paidMessage) return paidMessage;
    if (paidValue == null) return t("form.errors.paidInvalid");
    if (Number(paymentModeCd) !== PAYMENT_MODE_CASH && !refNo.trim()) {
      return t("form.errors.refRequired");
    }
    return null;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const error = validateForm();
    setFormError(error);
    if (error || !selected || shareCount == null || paidValue == null) return;
    setSaving(true);
    try {
      const result = await addShareSubscription({
        custTypeCd: Number(custTypeCd),
        customerId: selected.id,
        subscriptionDate,
        noOfShares: shareCount,
        paidAmount: paidValue,
        paymentModeCd: Number(paymentModeCd),
        transRefNo: refNo.trim() || null,
        remarks: remarks.trim() || null,
      });
      const message =
        result.item.statusCd === STATUS_ENTERED
          ? t("form.sentForApproval")
          : result.message || t("form.saved");
      onCreated(result.item, message);
    } catch (caught) {
      setFormError(
        isShareSubscriptionClientError(caught)
          ? caught.message
          : t("form.errors.saveFailed"),
      );
    } finally {
      setSaving(false);
    }
  }

  const isCash = Number(paymentModeCd) === PAYMENT_MODE_CASH;
  const sharesHint =
    holding?.minShares != null || maxLimit != null
      ? t("form.sharesHint", {
          min: holding?.minShares ?? 1,
          max: maxLimit ?? "—",
        })
      : undefined;

  return (
    <>
      <Modal
        open={open}
        size="lg"
        title={t("form.title")}
        subtitle={t("description")}
        confirmOnSave={false}
        onClose={() => {
          if (!saving) onClose();
        }}
        footer={
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="secondary" disabled={saving} onClick={onClose}>
              {t("approval.cancel")}
            </Button>
            <Button
              type="submit"
              form={formId}
              icon={Send}
              loading={saving}
              disabled={saving || !holding}
            >
              {saving ? t("form.saving") : t("form.submit")}
            </Button>
          </div>
        }
      >
        <form
          id={formId}
          autoComplete="off"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0"
          onSubmit={(event) => void submit(event)}
        >
          <PageToast message={formError} tone="error" />

          <SelectField
            label={t("form.custType")}
            value={custTypeCd}
            required
            searchable={false}
            options={custTypeOptions}
            onChange={(value) => {
              setCustTypeCd(value);
              resetSubscriber();
            }}
          />

          <div className="flex flex-col gap-2 sm:col-span-1 sm:flex-row sm:items-end lg:col-span-2">
            <div className="min-w-0 flex-1">
              <TextField
                label={t("form.subscriber")}
                value={
                  selected
                    ? [selected.code, selected.name, selected.detail]
                        .filter(Boolean)
                        .join(" · ")
                    : ""
                }
                required
                readOnly
                placeholder={t("form.subscriberEmpty")}
                inputClassName="cursor-pointer"
                onClick={() => {
                  setPickerOpened(true);
                  setPickerOpen(true);
                }}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  setPickerOpened(true);
                  setPickerOpen(true);
                }}
              />
            </div>
            <Button
              type="button"
              variant="secondary"
              icon={Search}
              className="w-full sm:w-auto"
              disabled={!custTypeCd}
              onClick={() => {
                setPickerOpened(true);
                setPickerOpen(true);
              }}
            >
              {t("form.searchButton")}
            </Button>
          </div>

          {selected ? (
            <div className="grid grid-cols-2 gap-3 rounded-xl border border-border bg-background p-3 text-sm sm:col-span-2 sm:grid-cols-4 lg:col-span-3">
              <p>
                <span className="block text-xs text-muted">{t("form.code")}</span>
                <span className="font-medium text-slate-900">{selected.code || "—"}</span>
              </p>
              <p>
                <span className="block text-xs text-muted">{t("form.name")}</span>
                <span className="font-medium text-slate-900">{selected.name || "—"}</span>
              </p>
              <p>
                <span className="block text-xs text-muted">{t("form.branch")}</span>
                <span className="font-medium text-slate-900">{selected.branchName || "—"}</span>
              </p>
              <p>
                <span className="block text-xs text-muted">{t("form.faceValue")}</span>
                <span className="font-medium text-slate-900">
                  {holdingLoading ? t("form.holdingLoading") : money(holding?.faceValue ?? null)}
                </span>
              </p>
              <p>
                <span className="block text-xs text-muted">{t("form.holdingShares")}</span>
                <span className="font-medium text-slate-900">
                  {holding ? format.number(holding.totalShares) : "—"}
                </span>
              </p>
              <p>
                <span className="block text-xs text-muted">{t("form.holdingAmount")}</span>
                <span className="font-medium text-slate-900">
                  {money(holding?.totalAmount ?? null)}
                </span>
              </p>
              <p>
                <span className="block text-xs text-muted">{t("form.holdingOutstanding")}</span>
                <span className="font-medium text-slate-900">
                  {money(
                    holding
                      ? Math.max(0, (cents(holding.totalAmount) - cents(holding.paidAmount)) / 100)
                      : null,
                  )}
                </span>
              </p>
              <p>
                <span className="block text-xs text-muted">{t("form.pendingShares")}</span>
                <span className="font-medium text-slate-900">
                  {holding ? format.number(holding.pendingShares) : "—"}
                </span>
              </p>
              {holdingError ? (
                <Alert tone="error" className="col-span-2 sm:col-span-4">
                  {holdingError}
                </Alert>
              ) : null}
            </div>
          ) : null}

          <DateField
            label={t("form.date")}
            value={subscriptionDate}
            required
            max={today}
            onChange={setSubscriptionDate}
          />
          <TextField
            label={t("form.shares")}
            value={shares}
            required
            restrict="digits"
            inputMode="numeric"
            hint={sharesHint}
            disabled={!holding}
            validate={(value) => sharesError(value)}
            onChange={setShares}
          />
          <TextField
            label={t("form.amount")}
            value={subscriptionAmount == null ? "" : money(subscriptionAmount)}
            readOnly
          />
          <TextField
            label={t("form.paid")}
            value={
              paidTouched
                ? paid
                : subscriptionAmount == null
                  ? ""
                  : String(subscriptionAmount)
            }
            required
            restrict="decimal"
            inputMode="decimal"
            disabled={subscriptionAmount == null}
            error={paidError()}
            onChange={(value) => {
              setPaidTouched(true);
              setPaid(value);
            }}
          />
          <TextField
            label={t("form.outstanding")}
            value={outstanding == null ? "" : money(outstanding)}
            readOnly
          />
          <SelectField
            label={t("form.paymentMode")}
            value={paymentModeCd}
            required
            searchable={false}
            options={paymentModeOptions}
            onChange={setPaymentModeCd}
          />
          <TextField
            label={t("form.refNo")}
            value={refNo}
            required={!isCash}
            maxLength={25}
            onChange={(value) => setRefNo(value.slice(0, 25))}
          />
          <div className="sm:col-span-2">
            <TextField
              label={t("form.remarks")}
              value={remarks}
              maxLength={250}
              onChange={(value) => setRemarks(value.slice(0, 250))}
            />
          </div>
        </form>
      </Modal>

      {(pickerOpen || pickerOpened) ? (
        <SubscriberPickerModal
          open={pickerOpen}
          custTypeCd={Number(custTypeCd)}
          selectedId={customerId ? Number(customerId) : null}
          showBranchFilter
          onClose={() => setPickerOpen(false)}
          onSelect={pickSubscriber}
        />
      ) : null}
    </>
  );
}
