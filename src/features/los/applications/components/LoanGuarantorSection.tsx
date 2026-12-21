"use client";

import { useState } from "react";
import { Plus, ShieldCheck, Trash2, UserCheck } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { Input } from "@/components/ui/Input";
import { FormField, SelectField, TextField } from "@/components/ui/Form";
import { MemberSearch } from "@/features/lookups";
import type { Member } from "@/features/onboarding/member-registration/types/member.types";
import type { ApplOption } from "@/features/master/appl-options";
import type { LoanApplicationGuarantor } from "../../types/los.types";
import { canMemberActAsGuarantor } from "../schemas/loan-application.schema";
import { paiseToRupees, parseRupeesToPaise } from "../utils/loan-calculations";

export type PendingGuarantorDraft = {
  localId: string;
  guarantorId: number;
  guarantorName: string;
  guarantorCode: string;
  relationship: string;
  guaranteeAmount: number | null;
  consentDate: string;
  remarks?: string;
  docPath: string;
};

export function LoanGuarantorSection({
  applicationId,
  branchId,
  isGuarantorRequired,
  primaryMemberId,
  joint1Id,
  joint2Id,
  otherBorrowerIds = [],
  relationshipOptions,
  persistedGuarantors,
  pendingGuarantors,
  onAddPendingGuarantor,
  onRemovePendingGuarantor,
  onAddPersistedGuarantor,
  onReleasePersistedGuarantor,
  savingChild,
  allowDocumentPath = true,
}: {
  applicationId: number | null;
  branchId: number | null;
  isGuarantorRequired: boolean | null;
  primaryMemberId: number | null;
  joint1Id: number | null;
  joint2Id: number | null;
  principalAmount?: number;
  otherBorrowerIds?: number[];
  relationshipOptions: ApplOption[];
  persistedGuarantors: LoanApplicationGuarantor[];
  pendingGuarantors: PendingGuarantorDraft[];
  onAddPendingGuarantor: (draft: PendingGuarantorDraft) => void;
  onRemovePendingGuarantor: (localId: string) => void;
  onAddPersistedGuarantor: (input: {
    guarantor_id: number;
    relationship_with_borrower?: string;
    guarantee_amount?: number;
    consent_date?: string;
    remarks?: string;
    consent_document_path?: string;
    consent_document?: File;
  }) => Promise<void>;
  onReleasePersistedGuarantor: (guarantorRowId: number) => Promise<void>;
  savingChild: boolean;
  allowDocumentPath?: boolean;
}) {
  const t = useTranslations("los.applications.workspace.guarantor");
  const tRequirement = useTranslations("los.applications.workspace.requirement");
  const format = useFormatter();

  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [relationship, setRelationship] = useState("");
  const [guaranteeAmount, setGuaranteeAmount] = useState("");
  const [consentDate, setConsentDate] = useState("");
  const [remarks, setRemarks] = useState("");
  const [docPath, setDocPath] = useState("");
  const [consentDocument, setConsentDocument] = useState<File | null>(null);
  const [fileInputKey, setFileInputKey] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const money = (v: number | null | undefined) =>
    v == null ? "—" : format.number(v, {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    });

  const excludeIds = [
    ...(primaryMemberId ? [primaryMemberId] : []),
    ...(joint1Id ? [joint1Id] : []),
    ...(joint2Id ? [joint2Id] : []),
    ...otherBorrowerIds,
    ...persistedGuarantors
      .filter((g) => !g.release_date)
      .map((g) => g.guarantor_id),
    ...pendingGuarantors.map((g) => g.guarantorId),
  ];

  const activePersisted = persistedGuarantors.filter((g) => !g.release_date);
  const totalGuarantee = paiseToRupees(
    activePersisted.reduce(
      (sum, g) => sum + parseRupeesToPaise(g.guarantee_amount),
      BigInt(0),
    ) +
      pendingGuarantors.reduce(
        (sum, g) => sum + parseRupeesToPaise(g.guaranteeAmount),
        BigInt(0),
      ),
  );
  const hasUnknownGuarantee = activePersisted.some((g) => g.guarantee_amount == null) || pendingGuarantors.some((g) => g.guaranteeAmount == null);

  const handleAttach = async () => {
    setError(null);
    if (!selectedMember) {
      setError(t("errors.memberRequired"));
      return;
    }
    if (!selectedMember.isActive || excludeIds.includes(selectedMember.memberId) ||
      !canMemberActAsGuarantor(
        selectedMember.memberId,
        primaryMemberId,
        joint1Id,
        joint2Id,
      )
    ) {
      setError(t("errors.selfNotAllowed"));
      return;
    }
    if (relationship.trim().length > 50) {
      setError(t("errors.relationshipTooLong"));
      return;
    }
    if (consentDocument && (consentDocument.size > 5 * 1024 * 1024 || !/\.(pdf|jpe?g|png)$/i.test(consentDocument.name) || !["application/pdf", "image/jpeg", "image/png"].includes(consentDocument.type))) {
      setError(t("errors.invalidConsentFile"));
      return;
    }
    const amt = guaranteeAmount.trim() ? Number(guaranteeAmount) : null;
    if (amt != null && (!/^\d+(?:\.\d{1,2})?$/.test(guaranteeAmount.trim()) || !Number.isFinite(amt) || amt < 0)) {
      setError(t("errors.invalidAmount"));
      return;
    }

    if (applicationId) {
      try {
        await onAddPersistedGuarantor({
          guarantor_id: selectedMember.memberId,
          relationship_with_borrower: relationship.trim() || undefined,
          guarantee_amount: amt ?? undefined,
          consent_date: consentDate || undefined,
          remarks: remarks.trim() || undefined,
          consent_document_path: consentDocument ? undefined : docPath.trim() || undefined,
          consent_document: consentDocument ?? undefined,
        });
        setSelectedMember(null);
        setRelationship("");
        setGuaranteeAmount("");
        setConsentDate("");
        setRemarks("");
        setDocPath("");
        setConsentDocument(null);
        setFileInputKey((value) => value + 1);
      } catch (err) {
        setError(err instanceof Error ? err.message : t("errors.saveFailed"));
      }
    } else {
      onAddPendingGuarantor({
        localId: `${selectedMember.memberId}-${Date.now()}`,
        guarantorId: selectedMember.memberId,
        guarantorName: selectedMember.memberName,
        guarantorCode: String(selectedMember.memberCode),
        relationship: relationship.trim(),
        guaranteeAmount: amt,
        consentDate,
        remarks: remarks.trim(),
        docPath: docPath.trim(),
      });
      setSelectedMember(null);
      setRelationship("");
      setGuaranteeAmount("");
      setConsentDate("");
      setRemarks("");
      setDocPath("");
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-border bg-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-teal-600" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-foreground">{t("title")}</h3>
              <p className="text-xs text-muted">
                {isGuarantorRequired == null ? t("requirementUnknown") : isGuarantorRequired ? t("requiredSubtitle") : t("optionalSubtitle")}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={isGuarantorRequired ? "warning" : "neutral"}>
              {isGuarantorRequired == null ? t("requirementUnknown") : isGuarantorRequired ? t("schemeRequired") : t("schemeNotRequired")}
            </Badge>
            <Badge tone="info">
              {t("summaryBadge", {
                count: activePersisted.length + pendingGuarantors.length,
                amount: hasUnknownGuarantee ? "—" : money(totalGuarantee),
              })}
            </Badge>
          </div>
        </div>

        {/* Active & Pending Guarantors List */}
        {persistedGuarantors.length === 0 && pendingGuarantors.length === 0 ? (
          <p className="text-xs text-muted">{t("empty")}</p>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {persistedGuarantors.map((g) => (
              <div
                key={g.loan_guarantor_id}
                className="rounded-lg border border-border bg-surface-muted/30 p-3 text-xs space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-foreground">{g.guarantor_name}</p>
                    <p className="text-[11px] text-muted">
                      {g.ref_code} · {g.relationship_with_borrower || "—"}
                    </p>
                  </div>
                  <Badge tone={g.release_date ? "neutral" : "success"}>
                    {g.release_date ? t("released") : t("active")}
                  </Badge>
                </div>
                <p>
                  {t("guaranteeAmount")}:{" "}
                  <span className="font-semibold tabular-nums">
                    {money(g.guarantee_amount)}
                  </span>
                </p>
                {g.consent_date ? (
                  <p className="text-muted">
                    {t("consentDate")}: {g.consent_date.slice(0, 10)}
                  </p>
                ) : null}
                {!g.release_date ? (
                  <div className="pt-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      disabled={savingChild}
                      onClick={() =>
                        onReleasePersistedGuarantor(g.loan_guarantor_id)
                      }
                    >
                      {t("releaseButton")}
                    </Button>
                  </div>
                ) : null}
              </div>
            ))}

            {pendingGuarantors.map((g) => (
              <div
                key={g.localId}
                className="rounded-lg border border-dashed border-border bg-surface-muted/30 p-3 text-xs space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-foreground">{g.guarantorName}</p>
                    <p className="text-[11px] text-muted">
                      {g.guarantorCode} · {g.relationship}
                    </p>
                  </div>
                  <Badge tone="neutral">{t("queuedBadge")}</Badge>
                </div>
                <p>
                  {t("guaranteeAmount")}:{" "}
                  <span className="font-semibold tabular-nums">
                    {money(g.guaranteeAmount)}
                  </span>
                </p>
                <div className="pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    icon={Trash2}
                    onClick={() => onRemovePendingGuarantor(g.localId)}
                  >
                    {t("removeQueued")}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Attach Guarantor Form */}
        <div className="space-y-3 border-t border-border pt-3">
          {error ? <Alert tone="error">{error}</Alert> : null}
          <MemberSearch
            label={t("selectGuarantor")}
            required
            value={selectedMember}
            excludeIds={excludeIds}
            filters={branchId ? { branchId } : undefined}
            showBranchFilterInModal={!branchId}
            hint={t("selfExclusionHint")}
            onSelect={setSelectedMember}
            onClear={() => setSelectedMember(null)}
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <SelectField
              label={t("relationship")}
              value={relationship}
              placeholder={t("relationshipPlaceholder")}
              options={relationshipOptions.map((o) => ({
                value: o.optDescription,
                label: o.optDescription,
              }))}
              onChange={setRelationship}
            />
            <TextField
              label={t("guaranteeAmount")}
              value={guaranteeAmount}
              restrict="decimal"
              onChange={setGuaranteeAmount}
            />
            <FormField label={t("consentDate")}>
              <DatePicker value={consentDate} onChange={setConsentDate} />
            </FormField>
            {allowDocumentPath ? <TextField
              label={t("docPath")}
              value={docPath}
              maxLength={100}
              onChange={setDocPath}
            /> : null}
          </div>
          <TextField label={tRequirement("remarks")} value={remarks} onChange={setRemarks} />
          {applicationId ? <FormField label={t("consentUpload")} hint={t("consentUploadHint")}><Input key={fileInputKey} type="file" accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png" onChange={(event) => setConsentDocument(event.target.files?.[0] ?? null)} /></FormField> : <p className="text-xs text-muted">{t("consentUploadAfterSave")}</p>}
          <Button
            type="button"
            size="sm"
            variant="secondary"
            icon={applicationId ? UserCheck : Plus}
            disabled={!selectedMember || savingChild}
            loading={savingChild}
            onClick={handleAttach}
          >
            {applicationId ? t("attachNow") : t("queueGuarantor")}
          </Button>
        </div>
      </div>
    </div>
  );
}
