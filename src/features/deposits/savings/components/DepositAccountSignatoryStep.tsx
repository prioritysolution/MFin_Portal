"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { PenLine, Plus, Trash2, UserCheck, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { FormField, SelectField } from "@/components/ui/Form";
import { DepositCustomerField } from "@/features/lookups";
import { fetchGroupSignatoryMembers } from "../services/deposit-account-client";
import {
  emptySignatory,
  type SignatoryDraft,
} from "../signatory-draft";
import type { DepositCustomer, SignatoryCandidate } from "../types/deposit-account.types";
import { SignatoryImage } from "./SignatoryImage";

const LEAD_ROLES = ["president", "secretary", "treasurer"];

type DepositAccountSignatoryStepProps = {
  drafts: SignatoryDraft[];
  mode: "holders" | "members" | "group";
  holders: DepositCustomer[];
  groupId: number | null;
  branchId: number | null;
  authorisedEmpty: boolean;
  maxSignatories: number;
  savingsWorkspace?: boolean;
  isSingle: boolean;
  errors: Record<string, string>;
  onChange: (drafts: SignatoryDraft[]) => void;
  onDeactivate: (signatoryId: number) => void;
};

export function DepositAccountSignatoryStep({
  drafts,
  mode,
  holders,
  groupId,
  branchId,
  authorisedEmpty,
  maxSignatories,
  savingsWorkspace = false,
  isSingle,
  errors,
  onChange,
  onDeactivate,
}: DepositAccountSignatoryStepProps) {
  const t = useTranslations("deposits.savings");
  const tUi = useTranslations("ui");
  const [groupMembers, setGroupMembers] = useState<SignatoryCandidate[]>([]);
  const [groupError, setGroupError] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);

  useEffect(() => {
    const invalid = drafts.find((draft) => Object.keys(errors).some((key) => key.startsWith(`${draft.key}.`)));
    if (invalid) setEditingKey(invalid.key);
  }, [errors, drafts]);

  useEffect(() => {
    if (mode !== "group" || groupId == null) {
      setGroupMembers([]);
      return;
    }
    let cancelled = false;
    fetchGroupSignatoryMembers(groupId)
      .then((items) => {
        if (cancelled) return;
        setGroupError(false);
        setGroupMembers(
          [...items].sort((left, right) => roleRank(left.role) - roleRank(right.role)),
        );
      })
      .catch(() => {
        if (!cancelled) {
          setGroupMembers([]);
          setGroupError(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [groupId, mode]);

  function update(key: string, partial: Partial<SignatoryDraft>) {
    onChange(
      drafts.map((draft) => (draft.key === key ? { ...draft, ...partial } : draft)),
    );
  }

  const room = Math.max(0, maxSignatories - drafts.length);
  const modeHint =
    mode === "group"
      ? t("form.signatories.groupHint")
      : mode === "holders"
        ? maxSignatories > 1
          ? `${t("form.signatories.holderHint")} ${t("form.signatories.holderLimit", { count: maxSignatories })}`
          : t("form.signatories.holderHint")
        : "";

  return (
    <div
      className="flex flex-col gap-2.5"
      data-field-error={errors.signatories ? "true" : undefined}
    >
      {authorisedEmpty && !errors.signatories ? (
        <Alert tone="warning">{t("form.signatories.authorisedEmpty")}</Alert>
      ) : null}
      {isSingle && drafts.length > 1 ? (
        <Alert tone="warning">{t("form.signatories.singleLimit")}</Alert>
      ) : null}
      {errors.signatories ? <Alert tone="error">{errors.signatories}</Alert> : null}
      {groupError ? <Alert tone="error">{t("form.signatories.loadMembersError")}</Alert> : null}
      {drafts.length === 0 ? (
        <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-3.5 py-2 ${savingsWorkspace ? "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950/40" : "border-dashed border-border bg-surface-muted/40"}`}>
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted">
            <span className="inline-flex items-center gap-2">
              <PenLine className="h-4 w-4 shrink-0 text-brand" aria-hidden />
              <span>{t("form.signatories.empty")}</span>
            </span>
            {modeHint ? (
              <span className="text-xs text-muted-soft">{modeHint}</span>
            ) : null}
          </div>
          {room >= 1 ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={Plus}
              onClick={() => {
                if (drafts.length < maxSignatories) {
                  const draft = emptySignatory();
                  onChange([...drafts, draft]);
                  setEditingKey(draft.key);
                }
              }}
            >
              {t("form.signatories.add")}
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          {(modeHint || room >= 1) ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {modeHint ? (
                <p className="flex items-center gap-2 text-xs text-muted">
                  {mode === "group" ? (
                    <Users className="h-4 w-4 shrink-0 text-brand" aria-hidden />
                  ) : (
                    <UserCheck className="h-4 w-4 shrink-0 text-brand" aria-hidden />
                  )}
                  <span>{modeHint}</span>
                </p>
              ) : (
                <span />
              )}
              {room >= 1 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  icon={Plus}
                  onClick={() => {
                    if (drafts.length < maxSignatories) {
                      const draft = emptySignatory();
                      onChange([...drafts, draft]);
                      setEditingKey(draft.key);
                    }
                  }}
                >
                  {t("form.signatories.another")}
                </Button>
              ) : null}
            </div>
          ) : null}
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[32rem] text-left text-sm">
              <thead className="bg-surface-muted text-xs text-muted">
                <tr>
                  <th scope="col" className="px-3 py-2">{t("form.signatories.member")}</th>
                  <th scope="col" className="px-3 py-2">{t("form.signatories.signature")}</th>
                  <th scope="col" className="px-3 py-2">{t("form.signatories.photo")}</th>
                  <th scope="col" className="px-3 py-2 text-right">{t("form.entryActions")}</th>
                </tr>
              </thead>
              <tbody>
                {drafts.map((draft, index) => {
                  const isOpen = editingKey === draft.key;
                  const saved = draft.signatoryId != null;
                  return (
                    <Fragment key={draft.key}>
                      <tr className={`border-t border-border ${isOpen ? "bg-brand-soft/35" : "bg-surface"}`}>
                        <td className="px-3 py-2">
                          <span className="font-medium text-slate-900">
                            {draft.member?.name || t("form.signatories.block", { number: index + 1 })}
                          </span>
                          {draft.member?.refCode ? (
                            <span className="ms-2 text-xs text-muted">{draft.member.refCode}</span>
                          ) : null}
                        </td>
                        <td className="px-3 py-2">
                          <SignatoryImage path={draft.signFileNm} url={draft.signUrl} fallbackUrl={draft.memberSignatureUrl} memberId={draft.member?.id} signatoryId={draft.signatoryId} kind="signature" label={t("form.signatories.signature")} file={draft.signatureFile} />
                        </td>
                        <td className="px-3 py-2">
                          <SignatoryImage path={draft.photoFileNm} url={draft.photoUrl} fallbackUrl={draft.memberPhotoUrl} memberId={draft.member?.id} signatoryId={draft.signatoryId} kind="photo" label={t("form.signatories.photo")} file={draft.photoFile} />
                        </td>
                        <td className="px-3 py-2 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant={isOpen ? "primary" : "secondary"}
                              aria-expanded={isOpen}
                              onClick={() => setEditingKey(isOpen ? null : draft.key)}
                            >
                              {t(isOpen ? "form.hideEntry" : "form.editEntry")}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              icon={Trash2}
                              tooltip={saved ? t("form.signatories.deactivate") : t("form.signatories.remove")}
                              aria-label={saved ? t("form.signatories.deactivate") : t("form.signatories.remove")}
                              onClick={() => {
                                if (saved) onDeactivate(draft.signatoryId!);
                                else onChange(drafts.filter((item) => item.key !== draft.key));
                                if (isOpen) setEditingKey(null);
                              }}
                            />
                          </div>
                        </td>
                      </tr>
                      {isOpen ? (
                        <tr className="border-t border-border bg-surface-muted/35">
                          <td colSpan={4} className="p-3">
                            <SignatoryBlock
                              draft={draft}
                              mode={mode}
                              holders={holders}
                              groupMembers={groupMembers}
                              branchId={branchId}
                              takenIds={drafts
                                .filter((item) => item.key !== draft.key)
                                .map((item) => item.member?.id)
                                .filter((id): id is number => id != null)}
                              errors={errors}
                              searchPlaceholder={tUi("selectSearch")}
                              emptyMessage={tUi("selectEmpty")}
                              onChange={(partial) => update(draft.key, partial)}
                            />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function ImageNameField({
  label,
  fileName,
  file,
  url,
  fallbackUrl,
  memberId,
  signatoryId,
  kind,
  error,
  inputId,
  onChange,
}: {
  label: string;
  fileName: string;
  file?: File;
  url?: string | null;
  fallbackUrl?: string | null;
  memberId?: number;
  signatoryId: number | null;
  kind: "photo" | "signature";
  error?: string;
  inputId: string;
  onChange: (fileName: string, file?: File) => void;
}) {
  const t = useTranslations("deposits.savings");
  const tSpecimen = useTranslations("deposits.specimenUpdate");
  const inputRef = useRef<HTMLInputElement>(null);
  const [typeError, setTypeError] = useState("");

  function pick(file: File | undefined) {
    if (!file) return;
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      setTypeError(tSpecimen("imageType"));
      return;
    }
    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      setTypeError(t("form.signatories.imageSize"));
      return;
    }
    setTypeError("");
    onChange(file.name, file);
  }

  function clear() {
    setTypeError("");
    onChange("");
  }

  const shownError =
    error || typeError || (!file && fileName.length > 75 ? t("form.errors.signatoryFile") : "");

  return (
    <FormField label={label} error={shownError}>
      <div className="flex min-w-0 items-center gap-2.5 rounded-[var(--radius-control)] border border-dashed border-border bg-surface px-2.5 py-1.5 transition hover:border-brand focus-within:border-brand focus-within:shadow-[var(--focus-ring)]">
        <SignatoryImage path={fileName} url={url} fallbackUrl={fallbackUrl} memberId={memberId} signatoryId={signatoryId} kind={kind} label={label} file={file} />
        <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => inputRef.current?.click()}
            >
              {fileName ? t("form.signatories.changeImage") : t("form.signatories.chooseImage")}
            </Button>
            {fileName ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clear}
              >
                {t("form.signatories.removeImage")}
              </Button>
            ) : null}
          </div>
          {fileName ? (
            <p className="min-w-0 truncate text-xs text-muted" title={fileName}>
              {fileName}
            </p>
          ) : null}
        </div>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept="image/jpeg,image/png"
          aria-label={label}
          hidden
          onChange={(event) => {
            const input = event.currentTarget;
            const selected = input.files?.[0];
            input.value = "";
            pick(selected);
          }}
        />
      </div>
    </FormField>
  );
}

function roleRank(role: string): number {
  const index = LEAD_ROLES.indexOf(role.trim().toLowerCase());
  return index === -1 ? LEAD_ROLES.length : index;
}

function SignatoryBlock({
  draft,
  mode,
  holders,
  groupMembers,
  branchId,
  takenIds,
  errors,
  searchPlaceholder,
  emptyMessage,
  onChange,
}: {
  draft: SignatoryDraft;
  mode: "holders" | "members" | "group";
  holders: DepositCustomer[];
  groupMembers: SignatoryCandidate[];
  branchId: number | null;
  takenIds: number[];
  errors: Record<string, string>;
  searchPlaceholder: string;
  emptyMessage: string;
  onChange: (partial: Partial<SignatoryDraft>) => void;
}) {
  const t = useTranslations("deposits.savings");
  const saved = draft.signatoryId != null;
  const pool = mode === "group" ? groupMembers : holders;
  const options = pool
    .filter((member) => !takenIds.includes(member.id) || member.id === draft.member?.id)
    .map((member) => ({
      value: String(member.id),
      label: [
        member.name,
        member.refCode,
        "role" in member && member.role ? member.role : "",
      ]
        .filter(Boolean)
        .join(" · "),
    }));
  if (
    draft.member &&
    !options.some((option) => option.value === String(draft.member?.id))
  ) {
    options.unshift({
      value: String(draft.member.id),
      label: [draft.member.name, draft.member.refCode, draft.role]
        .filter(Boolean)
        .join(" · "),
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {saved && draft.role ? (
        <p className="text-xs font-medium text-muted">{draft.role}</p>
      ) : null}
      <div
        className={
          mode === "members" && !saved
            ? "grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0"
            : "grid grid-cols-1 gap-3 lg:grid-cols-3 [&>*]:min-w-0"
        }
      >
        {mode === "members" && !saved ? (
          <div className="sm:col-span-2">
            <DepositCustomerField
              kind="member"
              label={t("form.signatories.member")}
              required
              customer={draft.member}
              excludeIds={takenIds}
              branchId={branchId}
              error={errors[`${draft.key}.member`]}
              onChange={(member) => onChange({ member })}
            />
          </div>
        ) : (
          <SelectField
            label={t("form.signatories.member")}
            required
            disabled={saved}
            value={draft.member ? String(draft.member.id) : ""}
            error={errors[`${draft.key}.member`]}
            placeholder={t("form.signatories.memberPlaceholder")}
            searchPlaceholder={searchPlaceholder}
            emptyMessage={emptyMessage}
            onChange={(value) => {
              const member = pool.find((item) => String(item.id) === value) ?? null;
              onChange({
                member,
                role: member && "role" in member ? String(member.role ?? "") : "",
              });
            }}
            options={options}
          />
        )}
        <ImageNameField
          label={t("form.signatories.signature")}
          fileName={draft.signFileNm}
          file={draft.signatureFile}
          url={draft.signUrl}
          fallbackUrl={draft.memberSignatureUrl}
          memberId={draft.member?.id}
          signatoryId={draft.signatoryId}
          kind="signature"
          error={errors[`${draft.key}.signFileNm`]}
          inputId={`${draft.key}-signature`}
          onChange={(signFileNm, signatureFile) => onChange({ signFileNm, signatureFile, ...(!signFileNm ? { signUrl: null, memberSignatureUrl: null } : {}) })}
        />
        <ImageNameField
          label={t("form.signatories.photo")}
          fileName={draft.photoFileNm}
          file={draft.photoFile}
          url={draft.photoUrl}
          fallbackUrl={draft.memberPhotoUrl}
          memberId={draft.member?.id}
          signatoryId={draft.signatoryId}
          kind="photo"
          error={errors[`${draft.key}.photoFileNm`]}
          inputId={`${draft.key}-photo`}
          onChange={(photoFileNm, photoFile) => onChange({ photoFileNm, photoFile, ...(!photoFileNm ? { photoUrl: null, memberPhotoUrl: null } : {}) })}
        />
      </div>
      <p className="text-xs text-muted">{t("form.signatories.imageHint")}</p>
    </div>
  );
}
