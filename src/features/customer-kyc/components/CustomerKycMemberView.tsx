"use client";

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { ArrowLeft, Check, Eye, EyeOff, RotateCcw, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Skeleton } from "@/components/ui/Skeleton";
import type { Member } from "@/features/onboarding/member-registration/types/member.types";
import type { MemberKycDocument } from "@/features/onboarding/member-kyc/types/member-kyc.types";
import { canVerifyKycDocument } from "../utils/customer-kyc-utils";

const RequiredKycSettings = dynamic(
  () =>
    import("@/features/onboarding/member-kyc/components/RequiredKycSettings").then(
      (mod) => mod.RequiredKycSettings,
    ),
  { ssr: false },
);

type DocumentCardProps = {
  row: MemberKycDocument;
  highlighted?: boolean;
  revealed: boolean;
  onReveal: () => void;
  formatDate: (value: string | null) => string;
  canVerify: boolean;
  onReview: () => void;
  onEdit: () => void;
  onDecision: (status: 0 | 1 | 2) => void;
  onToggle: () => void;
};

function DocumentCard({
  row,
  highlighted,
  revealed,
  onReveal,
  formatDate,
  canVerify,
  onReview,
  onEdit,
  onDecision,
  onToggle,
}: DocumentCardProps) {
  const t = useTranslations("onboarding.customerKyc");
  const tone = !row.isActive
    ? "neutral"
    : row.verifyStatus === 1
      ? "success"
      : row.verifyStatus === 2
        ? "danger"
        : "amber";
  const memberLocked = row.memberStatusCd === 4 || row.memberStatusCd === 5;
  return (
    <article
      className={`rounded-xl border bg-white p-3 text-sm ${highlighted ? "border-brand ring-2 ring-brand/30" : "border-border"} ${
        row.isActive ? "" : "opacity-70"
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-medium text-slate-900">{row.docTypeDesc}</h3>
        <Badge tone={tone}>
          {!row.isActive
            ? t("inactive")
            : row.verifyStatus === 1
              ? t("verified")
              : row.verifyStatus === 2
                ? t("rejected")
                : t("pending")}
        </Badge>
      </div>
      <p className="mt-2 font-mono">{revealed ? row.kycNo : row.kycNoMasked || row.kycNo}</p>
      <p className="mt-1 text-xs text-muted">
        {row.photoPath ? t("frontReady") : t("frontMissing")} ·{" "}
        {row.backPhotoPath ? t("backReady") : t("backMissing")}
      </p>
      <p className="mt-1 text-xs text-muted">
        {formatDate(row.createdAt)} · {row.createdByName}
      </p>
      {row.verifyRemarks ? (
        <p className="mt-2 rounded-lg bg-rose-50 px-2 py-1 text-rose-800">{row.verifyRemarks}</p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-1">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          icon={revealed ? EyeOff : Eye}
          onClick={onReveal}
        >
          {revealed ? t("hideNumber") : t("showNumber")}
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={onReview}>
          {t("review")}
        </Button>
        {row.isActive && row.verifyStatus !== 1 && !memberLocked ? (
          <Button type="button" size="sm" variant="secondary" onClick={onEdit}>
            {row.verifyStatus === 2 ? t("resubmit") : t("edit")}
          </Button>
        ) : null}
        {canVerify ? (
          <Button type="button" size="sm" variant="success" icon={Check} onClick={() => onDecision(1)}>
            {t("verify")}
          </Button>
        ) : null}
        {row.isActive && row.verifyStatus !== 2 && !memberLocked ? (
          <Button type="button" size="sm" variant="danger" icon={X} onClick={() => onDecision(2)}>
            {t("reject")}
          </Button>
        ) : null}
        {row.isActive && row.verifyStatus !== 0 && !memberLocked ? (
          <Button
            type="button"
            size="sm"
            variant="warning"
            icon={RotateCcw}
            onClick={() => onDecision(0)}
          >
            {t("reopen")}
          </Button>
        ) : null}
        {!memberLocked ? (
          <Button type="button" size="sm" variant="secondary" onClick={onToggle}>
            {row.isActive ? t("deactivate") : t("activate")}
          </Button>
        ) : null}
      </div>
    </article>
  );
}

type CustomerKycMemberViewProps = {
  highlightedKycId?: number;
  member: Member | null;
  loading: boolean;
  locked: boolean;
  hasPhotoId: boolean;
  activeRows: MemberKycDocument[];
  inactiveRows: MemberKycDocument[];
  revealed: number | null;
  ownUserId: string;
  formatDate: (value: string | null) => string;
  onBack: () => void;
  onToggleReveal: (kycId: number) => void;
  onReview: (row: MemberKycDocument) => void;
  onEdit: (row: MemberKycDocument) => void;
  onDecision: (ids: number[], status: 0 | 1 | 2) => void;
  onToggleStatus: (row: MemberKycDocument) => void;
};

export function CustomerKycMemberView({
  highlightedKycId,
  member,
  loading,
  locked,
  hasPhotoId,
  activeRows,
  inactiveRows,
  revealed,
  ownUserId,
  formatDate,
  onBack,
  onToggleReveal,
  onReview,
  onEdit,
  onDecision,
  onToggleStatus,
}: CustomerKycMemberViewProps) {
  const t = useTranslations("onboarding.customerKyc");

  return (
    <>
      <button
        type="button"
        className="mb-3 inline-flex items-center gap-1 text-sm font-medium text-slate-700"
        onClick={onBack}
      >
        <ArrowLeft className="h-4 w-4" /> {t("back")}
      </button>
      {loading && !member ? (
        <div className="space-y-3">
          <Skeleton className="h-16 w-full" />
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-40 w-full" />
            ))}
          </div>
        </div>
      ) : (
        <>
          <header className="mb-4 rounded-xl border border-border bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  {member?.memberName ?? t("member")}
                </h2>
                <p className="text-sm text-muted">
                  {member?.refCode} · {member?.branchName}
                </p>
              </div>
              <Badge tone={member?.statusCd === 1 ? "success" : "neutral"}>
                {member?.statusDesc ?? ""}
              </Badge>
            </div>
            <p className="mt-2 text-sm text-slate-700">
              {t("summary", {
                verified: activeRows.filter((row) => row.verifyStatus === 1).length,
                pending: activeRows.filter((row) => row.verifyStatus === 0).length,
                rejected: activeRows.filter((row) => row.verifyStatus === 2).length,
              })}
            </p>
            <div className="mt-3">
              <RequiredKycSettings open />
            </div>
            {!hasPhotoId && !locked ? (
              <p className="mt-2 text-sm text-amber-800">{t("photoIdHint")}</p>
            ) : null}
          </header>
          {loading ? (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <Skeleton key={index} className="h-40 w-full" />
              ))}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {activeRows.map((row) => (
                <DocumentCard
                  key={row.memberKycId}
                  row={row}
                  highlighted={row.memberKycId === highlightedKycId}
                  revealed={revealed === row.memberKycId}
                  onReveal={() => onToggleReveal(row.memberKycId)}
                  formatDate={formatDate}
                  canVerify={canVerifyKycDocument(row, ownUserId)}
                  onReview={() => onReview(row)}
                  onEdit={() => onEdit(row)}
                  onDecision={(status) => onDecision([row.memberKycId], status)}
                  onToggle={() => onToggleStatus(row)}
                />
              ))}
            </div>
          )}
          {inactiveRows.length > 0 ? (
            <details className="mt-4">
              <summary className="cursor-pointer text-sm font-medium text-slate-700">
                {t("inactiveCount", { count: inactiveRows.length })}
              </summary>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {inactiveRows.map((row) => (
                  <DocumentCard
                    key={row.memberKycId}
                    row={row}
                    revealed={revealed === row.memberKycId}
                    onReveal={() => onToggleReveal(row.memberKycId)}
                    formatDate={formatDate}
                    canVerify={false}
                    onReview={() => onReview(row)}
                    onEdit={() => onEdit(row)}
                    onDecision={(status) => onDecision([row.memberKycId], status)}
                    onToggle={() => onToggleStatus(row)}
                  />
                ))}
              </div>
            </details>
          ) : null}
        </>
      )}
    </>
  );
}
