"use client";

import dynamic from "next/dynamic";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { ErrorState } from "@/components/shared/ErrorState";
import { LoadingState } from "@/components/shared/LoadingState";
import { PageHeader } from "@/components/shared/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { showToast } from "@/components/ui/toast";
import { useRouter } from "@/i18n/navigation";
import {
  fetchSettlementAccount,
  isFdSettlementClientError,
  runSettlementAction,
  saveSettlement,
} from "../services/fd-settlement-client";
import type {
  SettlementAccountDetail,
  SettlementActionInput,
  SettlementRequest,
} from "../types/fd-settlement.types";
import { SettlementDetailView } from "./SettlementDetailView";
import { SettlementWorkspace, type SettlementSaveRequest } from "./SettlementWorkspace";
import { Fact, Panel, useSettlementFormat } from "./SettlementPanels";

const RejectSettlementModal = dynamic(() => import("./SettlementModals").then((mod) => mod.RejectSettlementModal));
const SettlementReceiptModal = dynamic(() => import("./SettlementModals").then((mod) => mod.SettlementReceiptModal));

type FdSettlementAccountViewProps = {
  accountId: number;
  renewal?: boolean;
  writesEnabled: boolean;
  onBack?: () => void;
};

function isEditable(request: SettlementRequest | null): boolean {
  return request == null || request.status === "draft" || request.status === "rejected";
}

export function FdSettlementAccountView({ accountId, renewal = false, onBack, writesEnabled }: FdSettlementAccountViewProps) {
  const t = useTranslations("deposits.fdSettlement");
  const { money, dateLabel } = useSettlementFormat();
  const router = useRouter();
  const [detail, setDetail] = useState<SettlementAccountDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ status: number; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const actionInFlight = useRef(false);
  const [actionError, setActionError] = useToastText();
  const [successMessage, setSuccessMessage] = useToastText();
  const [rejectOpen, setRejectOpen] = useState(false);
  const [receipt, setReceipt] = useState<SettlementRequest | null>(null);
  const [settlementDialogsOpened, setSettlementDialogsOpened] = useState(false);
  useEffect(() => { if (rejectOpen || receipt) setSettlementDialogsOpened(true); }, [rejectOpen, receipt]);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchSettlementAccount(accountId, signal);
      if (!signal?.aborted) setDetail(result);
    } catch (error) {
      if (signal?.aborted) return;
      setDetail(null);
      setLoadError(
        isFdSettlementClientError(error)
          ? { status: error.status, message: error.message }
          : { status: 500, message: t("notices.loadFailed") },
      );
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [accountId, t]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  function leave() {
    if (onBack) onBack();
    else router.push("/deposits/fd-settlement");
  }

  const account = detail?.account ?? null;
  const openRequest = detail?.openRequest ?? null;
  const settledRequest = detail?.settledRequest ?? null;

  async function save({ draft, quote, document, submit }: SettlementSaveRequest) {
    if (!account || !draft.settlementType || !draft.reason.trim()) return;
    const settlementType = quote?.settlementType ?? draft.settlementType;
    const paymentMode = settlementType === "renewal" && quote?.renewal?.payout === 0 ? undefined : draft.paymentMode || undefined;
    const legacyReason = openRequest?.reason && (!openRequest.closeReason || /^[123]$/.test(openRequest.closeReason))
      && draft.reason === t(`workspace.reasons.${openRequest.reason}`)
      ? openRequest.reason
      : undefined;
    const result = await saveSettlement(
      {
        settlementId: openRequest?.id,
        accountId: account.id,
        submit,
        settlementType,
        settlementDate: quote?.settlementDate || draft.settlementDate,
        reason: legacyReason,
        closeReason: legacyReason ? undefined : draft.reason.trim(),
        remarks: draft.remarks.trim(),
        paymentMode,
        sbAccountId: paymentMode === "savings" && draft.savingsAccountId ? Number(draft.savingsAccountId) : undefined,
        beneficiaryAccount: draft.beneficiaryAccount.trim(),
        beneficiaryName: paymentMode ? draft.beneficiaryName.trim() : undefined,
        ifsc: draft.ifsc.trim(),
        chequeRef: draft.chequeRef.trim(),
        netPayable: quote?.netPayable,
        quoteId: quote?.quoteId || undefined,
        penaltyRateOverride: settlementType === "premature" && draft.penaltyRateOverride !== "" ? Number(draft.penaltyRateOverride) : undefined,
      },
      document,
    );
    if (submit) {
      setDetail((current) => current ? { ...current, openRequest: result.item } : current);
      showToast(t("notices.submitted"));
      return;
    }
    setDetail((current) => (current ? { ...current, openRequest: result.item } : current));
    setSuccessMessage(t("notices.draftSaved"));
  }

  async function act(input: SettlementActionInput, notice: string) {
    if (actionInFlight.current) return;
    actionInFlight.current = true;
    setBusy(true);
    setActionError(null);
    try {
      const result = await runSettlementAction(input);
      setRejectOpen(false);
      setSuccessMessage(result.item.status === "settled" && result.item.settlementType === "renewal" ? t("renewed") : notice);
      await load();
      if (result.item.status === "settled") setReceipt(result.item);
    } catch (error) {
      const fields = isFdSettlementClientError(error) ? (error.details as { fieldErrors?: Record<string, string[]> } | null)?.fieldErrors ?? {} : {};
      setActionError(input.action === "post" && (fields.net_payable || fields.quote_id) ? t("staleCheckerQuote") : isFdSettlementClientError(error) ? error.message : t("notices.actionFailed"));
    } finally {
      actionInFlight.current = false;
      setBusy(false);
    }
  }

  const workspaceKey = isEditable(openRequest)
    ? "edit"
    : `locked-${openRequest?.id}-${openRequest?.status}`;

  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
      <PageToast message={successMessage} />
      <PageToast message={actionError} tone="error" />
      <PageHeader
        leading={<Button variant="ghost" icon={ArrowLeft} tooltip={t("actions.back")} aria-label={t("actions.back")} onClick={leave} />}
        title={t("title")}
        description={account ? [account.accountNumber, account.schemeName || account.productName, account.branchName, t(`statuses.${account.status}`)].filter(Boolean).join(" · ") : t("description")}
      />

      {loading && !detail ? <LoadingState variant="form" fields={8} showChecks={false} /> : null}

      {!loading && loadError ? (
        loadError.status === 404 || loadError.status === 403 ? (
          <Alert tone="error">{t("accountMissing")}</Alert>
        ) : (
          <ErrorState message={loadError.message} onRetry={() => void load()} />
        )
      ) : null}

      {account && settledRequest?.settlementType === "renewal" && settledRequest.status === "settled" && (
        <Panel title={t("renewed")} trailing={<Button type="button" size="sm" variant="secondary" onClick={() => setReceipt(settledRequest)}>{t("actions.receipt")}</Button>}>
          <div className="grid gap-2 rounded-lg border border-brand/20 bg-brand-soft px-3 py-2.5 md:grid-cols-2">
            <Fact label={t("renewalPrincipal")} value={money(settledRequest.renewalAmount)} />
            <Fact label={t("renewalPayout")} value={money(settledRequest.payoutAmount)} />
            <Fact label={t("workspace.maturity")} value={dateLabel(settledRequest.renewedMaturityDate)} />
            <Fact label={t("maturityAmount")} value={money(settledRequest.renewedMaturityAmount)} />
            {settledRequest.renewalRate != null && <Fact label={t("workspace.rate")} value={t("workspace.rateValue", { rate: settledRequest.renewalRate })} />}
          </div>
        </Panel>
      )}

      {account && (!account.eligible || account.status === "closed" || account.status === "settled") ? (
        <SettlementDetailView
          account={account}
          request={settledRequest ?? openRequest}
          onBack={leave}
          onReceipt={setReceipt}
        />
      ) : null}

      {account && account.eligible && account.status !== "closed" && account.status !== "settled" ? (
        <SettlementWorkspace
          key={workspaceKey}
          account={account}
          renewal={renewal}
          request={openRequest}
          busy={busy}
          writesEnabled={writesEnabled}
          onBack={leave}
          onSave={save}
          onReject={() => {
            setActionError(null);
            setRejectOpen(true);
          }}
          onPost={() => {
            if (openRequest) void act({ action: "post", settlementId: openRequest.id }, t("notices.posted"));
          }}
          onReceipt={() => setReceipt(settledRequest ?? openRequest)}
        />
      ) : null}

      {(rejectOpen || receipt != null || settlementDialogsOpened) && <>
      <RejectSettlementModal
        open={rejectOpen && openRequest != null}
        busy={busy}
        onClose={() => setRejectOpen(false)}
        onConfirm={(reason) => {
          if (openRequest) {
            void act({ action: "reject", settlementId: openRequest.id, reason }, t("notices.rejected"));
          }
        }}
      />
      <SettlementReceiptModal request={receipt} onClose={() => setReceipt(null)} />
      </>}
    </div>
  );
}
