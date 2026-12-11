"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { ArrowRight, Check, ExternalLink, RotateCcw, RotateCw, X, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { endpoints } from "@/lib/api/endpoints";
import type { MemberKycDocument } from "@/features/onboarding/member-kyc/types/member-kyc.types";

type CustomerKycReviewDialogProps = {
  row: MemberKycDocument;
  canVerify: boolean;
  hasConfirmOpen: boolean;
  formatDate: (value: string | null) => string;
  onClose: () => void;
  onNext?: () => void;
  onDecision: (status: 0 | 1 | 2) => void;
};

export function CustomerKycReviewDialog({
  row,
  canVerify,
  hasConfirmOpen,
  formatDate,
  onClose,
  onNext,
  onDecision,
}: CustomerKycReviewDialogProps) {
  const t = useTranslations("onboarding.customerKyc");
  const tCommon = useTranslations("common");
  const [side, setSide] = useState<"front" | "back">("front");
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [checks, setChecks] = useState({
    name: false,
    dob: false,
    photo: false,
    number: false,
  });

  const canReject =
    row.isActive &&
    row.verifyStatus !== 2 &&
    row.memberStatusCd !== 4 &&
    row.memberStatusCd !== 5;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (hasConfirmOpen) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (event.key === "Escape") onClose();
      if (event.key === "ArrowRight" && onNext) onNext();
      if ((event.key === "v" || event.key === "V") && canVerify) onDecision(1);
      if ((event.key === "r" || event.key === "R") && canReject) onDecision(2);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canReject, canVerify, hasConfirmOpen, onClose, onDecision, onNext]);

  const path = side === "front" ? row.photoPath : row.backPhotoPath;
  const fileSrc = path
    ? /^https?:\/\//i.test(path)
      ? path
      : `${endpoints.bff.memberKycFile}?path=${encodeURIComponent(path)}`
    : "";
  const isPdf = Boolean(path && path.toLowerCase().endsWith(".pdf"));
  const altText = t("imageAlt", {
    type: row.docTypeDesc ?? "",
    name: row.memberName,
    side: t(side),
  });

  return (
    <div
      className="fixed inset-0 z-[210] grid place-items-center bg-slate-950/50 p-4"
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        className="grid max-h-[90dvh] w-full max-w-4xl gap-4 overflow-auto rounded-xl bg-white p-4 md:grid-cols-2"
      >
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant={side === "front" ? "primary" : "secondary"}
                onClick={() => {
                  setSide("front");
                  setZoom(1);
                  setRotation(0);
                }}
              >
                {t("front")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant={side === "back" ? "primary" : "secondary"}
                onClick={() => {
                  setSide("back");
                  setZoom(1);
                  setRotation(0);
                }}
              >
                {t("back")}
              </Button>
            </div>
            {fileSrc ? (
              <div className="flex items-center gap-1">
                {!isPdf ? (
                  <>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      icon={ZoomOut}
                      aria-label="-"
                      onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      icon={ZoomIn}
                      aria-label="+"
                      onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      icon={RotateCw}
                      aria-label="Rotate"
                      onClick={() => setRotation((r) => (r + 90) % 360)}
                    />
                  </>
                ) : null}
                <a
                  href={fileSrc}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100"
                  aria-label={altText}
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              </div>
            ) : null}
          </div>
          {fileSrc && isPdf ? (
            <iframe
              title={altText}
              src={fileSrc}
              className="h-80 w-full rounded-lg border border-border"
            />
          ) : fileSrc ? (
            <div className="flex h-80 items-center justify-center overflow-auto rounded-lg border border-border bg-slate-50 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element -- private upload served by the session route */}
              <img
                src={fileSrc}
                alt={altText}
                style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
                className="max-h-full max-w-full object-contain transition-transform duration-150"
              />
            </div>
          ) : (
            <p className="rounded-lg bg-amber-50 p-4 text-sm text-amber-800">{t("noImage")}</p>
          )}
        </div>
        <div className="text-sm">
          <h2 className="text-lg font-semibold text-slate-900">{row.memberName}</h2>
          <p className="font-mono text-muted">
            {[row.refCode, row.mobileNo, row.branchName].filter(Boolean).join(" · ")}
          </p>
          <p className="mt-3 font-medium">{row.docTypeDesc}</p>
          <p className="font-mono">{row.kycNo}</p>
          <p className="mt-2 text-muted">
            {t("issueDate")}: {formatDate(row.issueDate)}
          </p>
          <p className={row.isExpired ? "text-rose-700" : ""}>
            {t("expires")} {formatDate(row.expiryDate)}
          </p>
          <p className="mt-2 text-muted">
            {t("addedBy", { name: row.createdByName ?? "", date: formatDate(row.createdAt) })}
          </p>
          {row.verifyRemarks ? (
            <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-rose-800">{row.verifyRemarks}</p>
          ) : null}
          <fieldset className="mt-3 rounded-lg border border-border bg-surface-muted/60 p-3">
            <legend className="px-1 text-xs font-semibold text-slate-700">
              {t("checklistTitle")}
            </legend>
            <div className="grid grid-cols-2 gap-2 text-xs text-slate-700">
              {(
                [
                  ["name", "checkName"],
                  ["dob", "checkDob"],
                  ["photo", "checkPhoto"],
                  ["number", "checkNumber"],
                ] as const
              ).map(([key, labelKey]) => (
                <label key={key} className="flex cursor-pointer items-center gap-2">
                  <input
                    type="checkbox"
                    checked={checks[key]}
                    onChange={(event) =>
                      setChecks((current) => ({ ...current, [key]: event.target.checked }))
                    }
                    className="h-3.5 w-3.5 rounded border-border text-brand"
                  />
                  <span>{t(labelKey)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="mt-4 flex flex-wrap gap-2">
            {canVerify ? (
              <Button type="button" variant="success" icon={Check} onClick={() => onDecision(1)}>
                {t("verify")}
              </Button>
            ) : null}
            {canReject ? (
              <Button type="button" variant="danger" icon={X} onClick={() => onDecision(2)}>
                {t("reject")}
              </Button>
            ) : null}
            {row.isActive &&
            row.verifyStatus !== 0 &&
            row.memberStatusCd !== 4 &&
            row.memberStatusCd !== 5 ? (
              <Button type="button" variant="warning" icon={RotateCcw} onClick={() => onDecision(0)}>
                {t("reopen")}
              </Button>
            ) : null}
            {onNext ? (
              <Button type="button" variant="secondary" icon={ArrowRight} onClick={onNext}>
                {tCommon("next")}
              </Button>
            ) : null}
            <Button type="button" variant="secondary" onClick={onClose}>
              {t("close")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
