"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Wallet } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { useRouter } from "@/i18n/navigation";
import { SAVINGS_DEPOSIT_TYPE, TERM_DEPOSIT_TYPE } from "../deposit-account.constants";
import { accountDetailHref } from "../deposit-account.rules";
import {
  createDepositAccount,
  editDepositSignatory,
  fetchDepositSignatories,
  isDepositAccountClientError,
  resolveSignatoryFiles,
} from "../services/deposit-account-client";
import type {
  DepositAccountCreateInput,
  DepositAccountEditInput,
  DepositAccountSaveResult,
  DepositNomineeSave,
  DepositSignatorySave,
} from "../types/deposit-account.types";
import { DepositAccountForm } from "./DepositAccountForm";

type DepositAccountOpenPageProps = {
  depositTypeCd?: number;
};

export function DepositAccountOpenPage({
  depositTypeCd = SAVINGS_DEPOSIT_TYPE,
}: DepositAccountOpenPageProps) {
  const t = useTranslations("deposits.savings");
  const tErrors = useTranslations("errors");
  const router = useRouter();
  const isTerm = depositTypeCd === TERM_DEPOSIT_TYPE;
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedResult, setSavedResult] = useState<DepositAccountSaveResult | null>(null);
  const createdSignatoryIds = useRef<number[] | null>(null);
  const createdInput = useRef<string | null>(null);
  const savedImages = useRef(new Map<number, { signatureFile?: File; photoFile?: File }>());

  useEffect(() => {
    const scroller = document.querySelector("main");
    if (scroller) {
      scroller.scrollTop = 0;
    }
  }, []);

  function leave() {
    if (saving) return;
    if (window.history.length > 1) {
      router.back();
      return;
    }
    router.push(isTerm ? "/deposits/fd" : "/deposits/savings");
  }

  async function handleSave(
    input: DepositAccountCreateInput | DepositAccountEditInput,
    nominees: DepositNomineeSave,
    signatories: DepositSignatorySave,
  ) {
    if ("accountId" in input || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setFormError(null);
    try {
      let saved = savedResult;
      const signatoryIds = signatories.add.map(({ custId }) => custId).sort((a, b) => a - b);
      if (!saved) {
        saved = await createDepositAccount({
          ...input,
          signatories: signatories.add.map(({ custId }) => ({ custId })),
          ...(nominees.add.length ? { nominees: nominees.add } : {}),
        });
        createdSignatoryIds.current = signatoryIds;
        createdInput.current = JSON.stringify({ input, nominees: nominees.add });
        setSavedResult(saved);
      } else if (createdSignatoryIds.current?.join(",") !== signatoryIds.join(",")) {
        throw { status: 422, message: "The account has already been created. Open it to change its signatories." };
      } else if (createdInput.current !== JSON.stringify({ input, nominees: nominees.add })) {
        throw { status: 422, message: "The account has already been created. Open it to review or change its details." };
      }
      const pendingImages = signatories.add.filter((item) => {
        if (!item.signatureFile && !item.photoFile) return false;
        const previous = savedImages.current.get(item.custId);
        return previous?.signatureFile !== item.signatureFile || previous?.photoFile !== item.photoFile;
      });
      if (pendingImages.length > 0) {
        const existing = await fetchDepositSignatories(saved.account.accountId);
        for (const item of pendingImages) {
          const matches = existing.filter((row) => row.isActive && row.custId === item.custId);
          if (matches.length !== 1) {
            throw { status: 422, message: "The saved signatory could not be matched. Please open the account and update its images." };
          }
          const resolved = await resolveSignatoryFiles(saved.account.accountId, {
            add: [item], edit: [], deactivate: [],
          });
          const { signFileNm, photoFileNm } = resolved.add[0];
          await editDepositSignatory({
            signatoryId: matches[0].signatoryId,
            ...(item.signatureFile ? { signFileNm } : {}),
            ...(item.photoFile ? { photoFileNm } : {}),
          });
          savedImages.current.set(item.custId, { signatureFile: item.signatureFile, photoFile: item.photoFile });
        }
      }
      router.push(accountDetailHref(saved, "created"));
    } catch (err) {
      if (isDepositAccountClientError(err) && err.status === 422 && err.details && typeof err.details === "object") {
        const details = err.details as { fieldErrors?: Record<string, unknown> };
        const fieldErrors = details.fieldErrors ?? {};
        const firstFieldMessage = (keys: string[]) => {
          for (const key of keys) {
            const val = fieldErrors[key];
            if (Array.isArray(val) && typeof val[0] === "string") return val[0];
            if (typeof val === "string") return val;
          }
          return null;
        };
        if (isTerm && (fieldErrors["td.quote_token"] || fieldErrors["td.slab_id"])) {
          setFormError(`${t("form.term.quoteStale")} ${err.message}`);
        } else {
          setFormError(
            firstFieldMessage([
              "td.sbdebit_ac_id",
              "td.utr_no",
              "sb.utr_no",
              "sb.opening_deposit",
            ]) ?? err.message,
          );
        }
      } else setFormError(isDepositAccountClientError(err) ? err.message : tErrors("generic"));
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-5">
      <div className="flex items-center gap-3"><Button type="button" variant="ghost" icon={ArrowLeft} tooltip={t("form.back")} aria-label={t("form.back")} disabled={saving} onClick={leave} /><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand-ink"><Wallet className="h-5 w-5" aria-hidden /></span><div className="min-w-0"><h1 className="text-xl font-semibold text-foreground">{isTerm ? t("form.term.createTitle") : t("form.openingWorkspace.title")}</h1><p className="text-sm text-muted">{isTerm ? t("form.term.projectionDescription") : t("form.openingWorkspace.description")}</p></div></div>
      <DepositAccountForm
        open
        layout="page"
        depositTypeCd={depositTypeCd}
        mode="create"
        account={null}
        saving={saving}
        errorMessage={formError}
        onClose={leave}
        onSubmit={handleSave}
      />
    </div>
  );
}
