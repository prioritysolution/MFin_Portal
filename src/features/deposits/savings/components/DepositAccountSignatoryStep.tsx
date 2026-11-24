"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, PenLine, Plus, UserCheck, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { FormField, SelectField } from "@/components/ui/Form";
import { DepositAccountCustomerPicker } from "./DepositAccountCustomerPicker";
import { fetchGroupSignatoryMembers } from "../services/deposit-account-client";
import {
  emptySignatory,
  type SignatoryDraft,
} from "../signatory-draft";
import type { DepositCustomer, SignatoryCandidate } from "../types/deposit-account.types";

const LEAD_ROLES = ["president", "secretary", "treasurer"];

type DepositAccountSignatoryStepProps = {
  drafts: SignatoryDraft[];
  mode: "holders" | "members" | "group";
  holders: DepositCustomer[];
  groupId: number | null;
  branchId: number | null;
  authorisedEmpty: boolean;
  maxSignatories: number;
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

  return (
    <div className="flex flex-col gap-4">
      {mode === "group" ? (
        <p className="flex items-start gap-2 text-sm text-muted">
          <Users className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
          <span>{t("form.signatories.groupHint")}</span>
        </p>
      ) : null}
      {mode === "holders" ? (
        <p className="flex items-start gap-2 text-sm text-muted">
          <UserCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
          <span>{t("form.signatories.holderHint")}</span>
        </p>
      ) : null}
      {authorisedEmpty ? (
        <Alert tone="warning">{t("form.signatories.authorisedEmpty")}</Alert>
      ) : null}
      {errors.signatories ? <Alert tone="error">{errors.signatories}</Alert> : null}
      {isSingle ? <p className="text-sm text-muted">{t("form.signatories.singleLimit")}</p> : mode === "holders" ? <p className="text-sm text-muted">{t("form.signatories.holderLimit", { count: maxSignatories })}</p> : null}
      {groupError ? <Alert tone="error">{t("form.signatories.loadMembersError")}</Alert> : null}
      {drafts.length === 0 ? (
        <p className="flex items-start gap-2 text-sm text-muted">
          <PenLine className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden />
          <span>{t("form.signatories.empty")}</span>
        </p>
      ) : null}
      {drafts.length > 0 && <div className="overflow-x-auto rounded-xl border border-border"><table className="w-full min-w-[32rem] text-left text-sm"><thead className="bg-surface-muted text-xs text-muted"><tr><th scope="col" className="px-4 py-2.5">{t("form.signatories.member")}</th><th scope="col" className="px-3 py-2.5">{t("form.signatories.signature")}</th><th scope="col" className="px-3 py-2.5">{t("form.signatories.photo")}</th><th scope="col" className="px-4 py-2.5 text-right">{t("form.entryActions")}</th></tr></thead><tbody>{drafts.map((draft, index) => <tr key={draft.key} className={`border-t border-border ${editingKey === draft.key ? "bg-brand-soft/40" : "bg-surface"}`}><td className="px-4 py-2.5"><span className="block font-medium text-slate-900">{draft.member?.name || t("form.signatories.block", { number: index + 1 })}</span>{draft.member?.refCode && <span className="block text-xs text-muted">{draft.member.refCode}</span>}</td><td className="max-w-40 truncate px-3 py-2.5 text-muted" title={draft.signFileNm}>{draft.signFileNm || t("dash")}</td><td className="max-w-40 truncate px-3 py-2.5 text-muted" title={draft.photoFileNm}>{draft.photoFileNm || t("dash")}</td><td className="px-4 py-2.5 text-right"><Button size="sm" variant={editingKey === draft.key ? "primary" : "secondary"} aria-expanded={editingKey === draft.key} onClick={() => setEditingKey(editingKey === draft.key ? null : draft.key)}>{t(editingKey === draft.key ? "form.hideEntry" : "form.editEntry")}</Button></td></tr>)}</tbody></table></div>}
      {drafts.map((draft, index) => (
        <div key={draft.key} hidden={editingKey !== draft.key}>
        <SignatoryBlock
          index={index}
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
          onRemove={() => { onChange(drafts.filter((item) => item.key !== draft.key)); setEditingKey(null); }}
          onDeactivate={(id) => { onDeactivate(id); setEditingKey(null); }}
        />
        </div>
      ))}
      <div className="flex justify-end">
        <Button
          type="button"
          variant="secondary"
          icon={Plus}
          disabled={room < 1}
          onClick={() => { if (drafts.length < maxSignatories) { const draft = emptySignatory(); onChange([...drafts, draft]); setEditingKey(draft.key); } }}
        >
          {drafts.length === 0
            ? t("form.signatories.add")
            : t("form.signatories.another")}
        </Button>
      </div>
    </div>
  );
}

function ImageNameField({
  label,
  fileName,
  file,
  error,
  inputId,
  onChange,
}: {
  label: string;
  fileName: string;
  file?: File;
  error?: string;
  inputId: string;
  onChange: (fileName: string, file?: File) => void;
}) {
  const t = useTranslations("deposits.savings");
  const tSpecimen = useTranslations("deposits.specimenUpdate");
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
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

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function clear() {
    setPreview(null);
    setTypeError("");
    onChange("");
  }

  const shownError =
    error || typeError || (!file && fileName.length > 75 ? t("form.errors.signatoryFile") : "");

  return (
    <FormField label={label} error={shownError} hint={fileName ? undefined : t("form.signatories.imageHint")}>
      <div className="flex min-w-0 flex-wrap items-center gap-3 rounded-xl border border-dashed border-border bg-surface p-3 transition hover:border-brand focus-within:border-brand focus-within:shadow-[var(--focus-ring)]">
        {preview ? (
          <div
            role="img"
            aria-label={label}
            className="h-14 w-16 shrink-0 rounded-lg border border-border bg-white bg-contain bg-center bg-no-repeat"
            style={{ backgroundImage: `url("${preview.replace(/"/g, "%22")}")` }}
          />
        ) : (
          <div className="flex h-14 w-16 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-muted">
            <ImagePlus className="h-5 w-5" aria-hidden="true" />
          </div>
        )}
        <div className="min-w-0 flex-1 space-y-2">
        {fileName ? (
          <p className="truncate text-xs text-muted" title={fileName}>
            {fileName}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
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
              className="justify-center"
              onClick={clear}
            >
              {t("form.signatories.removeImage")}
            </Button>
          ) : null}
        </div>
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
  index,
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
  onRemove,
  onDeactivate,
}: {
  index: number;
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
  onRemove: () => void;
  onDeactivate: (signatoryId: number) => void;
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
    <div className="flex flex-col gap-4 rounded-xl border border-brand/30 bg-brand-soft/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <p className="text-sm font-semibold text-slate-800">
          {t("form.signatories.block", { number: index + 1 })}
        </p>
        {saved ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => onDeactivate(draft.signatoryId!)}
          >
            {t("form.signatories.deactivate")}
          </Button>
        ) : (
          <Button type="button" variant="secondary" size="sm" onClick={onRemove}>
            {t("form.signatories.remove")}
          </Button>
        )}
      </div>
      {saved && draft.role ? (
        <p className="text-xs text-muted">{draft.role}</p>
      ) : null}
      <div className="max-w-2xl">
        {mode === "members" && !saved ? (
          <div className="sm:col-span-2">
            <DepositAccountCustomerPicker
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
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <ImageNameField
          label={t("form.signatories.signature")}
          fileName={draft.signFileNm}
          file={draft.signatureFile}
          error={errors[`${draft.key}.signFileNm`]}
          inputId={`${draft.key}-signature`}
          onChange={(signFileNm, signatureFile) => onChange({ signFileNm, signatureFile })}
        />
        <ImageNameField
          label={t("form.signatories.photo")}
          fileName={draft.photoFileNm}
          file={draft.photoFile}
          error={errors[`${draft.key}.photoFileNm`]}
          inputId={`${draft.key}-photo`}
          onChange={(photoFileNm, photoFile) => onChange({ photoFileNm, photoFile })}
        />
      </div>
    </div>
  );
}
