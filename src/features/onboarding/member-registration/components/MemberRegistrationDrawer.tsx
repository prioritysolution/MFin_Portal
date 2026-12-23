"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import {
  Eye,
  EyeOff,
  Pencil,
  X,
  User,
  Building2,
  CreditCard,
  Phone,
  Briefcase,
  Users,
  FileCheck2,
  Clock,
  MapPin,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { Member, MemberStatus } from "../types/member.types";
import { MemberPhoto } from "./MemberPhoto";
import { memberImageSource } from "./MemberImageInput";

export type MemberRegistrationDrawerProps = {
  member: Member | null;
  onClose: () => void;
  onEdit: (member: Member) => void;
  onRequestStatusChange: (member: Member, nextStatus: MemberStatus) => void;
  onOpenLocation: (member: Member) => void;
};

function formatDate(dateStr: string | null | undefined): string {
  if (!dateStr) return "—";
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return dateStr;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatCurrency(amount: number | null | undefined): string {
  if (amount == null) return "—";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function maskAccountNumber(acc: string | null | undefined): string {
  if (!acc) return "—";
  if (acc.length <= 4) return acc;
  const last4 = acc.slice(-4);
  return `${"•".repeat(Math.min(8, acc.length - 4))} ${last4}`;
}

function SectionTitle({
  icon: Icon,
  children,
}: {
  icon: typeof User;
  children: string;
}) {
  return (
    <div className="flex items-center gap-2 border-b border-border/70 pb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
      <Icon className="h-3.5 w-3.5 text-brand" />
      {children}
    </div>
  );
}

function Field({
  label,
  value,
  mono = false,
  wide = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
  wide?: boolean;
}) {
  return (
    <div className={wide ? "col-span-2" : undefined}>
      <dt className="text-muted">{label}</dt>
      <dd className={`mt-0.5 font-medium text-slate-800 ${mono ? "font-mono" : ""}`}>
        {value}
      </dd>
    </div>
  );
}

export function MemberRegistrationDrawer({
  member,
  onClose,
  onEdit,
  onRequestStatusChange,
  onOpenLocation,
}: MemberRegistrationDrawerProps) {
  const t = useTranslations("onboarding.memberRegistration");
  const tLocation = useTranslations("onboarding.memberLocation");
  const tNominee = useTranslations("onboarding.memberNominees");
  const tFee = useTranslations("onboarding.memberAdmissionFee");
  const [revealAccount, setRevealAccount] = useState(false);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  if (!member) return null;

  const canEdit = member.statusCd !== 4 && member.statusCd !== 5;
  const kycComplete = member.kycCount > 0 && member.kycVerifiedCount === member.kycCount;
  const kycPartial = member.kycVerifiedCount > 0 && !kycComplete;
  const statusTone =
    member.statusCd === 1
      ? "success"
      : member.statusCd === 2
        ? "neutral"
        : member.statusCd === 3
          ? "amber"
          : "danger";

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 backdrop-blur-xs" onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div
        className="fixed inset-y-0 right-0 flex h-full max-w-full ps-10"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <aside className="flex h-full w-screen max-w-md flex-col bg-surface shadow-2xl sm:max-w-lg lg:max-w-[480px]">
          <div className="flex h-full flex-col divide-y divide-border bg-surface">
            <div className="bg-surface-muted/30 px-5 py-4 sm:px-6">
              <div className="flex items-start justify-between gap-3">
                <MemberPhoto key={member.photoPath ?? member.memberId} path={member.photoPath} url={member.photoUrl} memberId={member.memberId} name={member.memberName} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={statusTone} caps={false}>
                      {member.statusCd === 1 ? t("active") : member.statusCd === 2 ? t("inactive") : member.statusCd === 3 ? t("suspended") : member.statusCd === 4 ? t("closed") : member.statusCd === 5 ? t("deceased") : member.statusDesc || t("unknown")}
                    </Badge>
                    <span className="font-mono text-xs text-muted">
                      {member.refCode || `Code ${member.memberCode}`}
                    </span>
                  </div>
                  <h2 className="mt-2 truncate text-lg font-bold text-slate-900 sm:text-xl">
                    {member.memberName}
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    {member.age != null ? t("years", { count: member.age }) : ""}
                    {member.age && member.genderDesc ? " · " : ""}
                    {member.genderDesc ?? ""}
                    {member.maritalStatusDesc ? ` · ${member.maritalStatusDesc}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={MapPin}
                    onClick={() => onOpenLocation(member)}
                  >
                    {tLocation("open")}
                  </Button>
                  {canEdit ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={Pencil}
                      onClick={() => onEdit(member)}
                    >
                      Edit
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={X}
                    aria-label={t("close")}
                    tooltip={t("close")}
                    onClick={onClose}
                  />
                </div>
              </div>
            </div>

            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5 sm:px-6">
              <div className="flex items-center justify-between rounded-xl border border-border bg-surface-muted/40 p-3">
                <div className="flex items-center gap-2.5">
                  <FileCheck2
                    className={`h-5 w-5 ${
                      kycComplete
                        ? "text-emerald-600"
                        : kycPartial
                          ? "text-blue-600"
                          : "text-slate-400"
                    }`}
                  />
                  <div>
                    <div className="text-xs font-semibold text-slate-800">{t("kycDocuments")}</div>
                    <div className="text-[11px] text-muted">
                      {t("documentsVerified", { verified: member.kycVerifiedCount, total: member.kycCount })}
                    </div>
                  </div>
                </div>
                <Badge tone={kycComplete ? "success" : kycPartial ? "info" : "neutral"} caps={false}>
                  {kycComplete ? t("verified") : kycPartial ? t("partial") : t("pending")}
                </Badge>
              </div>

              <section className="space-y-3">
                <SectionTitle icon={User}>{t("personalFamily")}</SectionTitle>
                {memberImageSource(member.signatureUrl, member.memberId, "signature") ? <div className="space-y-1">
                  <p className="text-xs text-muted">{t("signatureUpload")}</p>
                  <img src={memberImageSource(member.signatureUrl, member.memberId, "signature")} alt={t("signatureUpload")}
                    className="h-24 max-w-full rounded-lg border border-border bg-surface object-contain" />
                </div> : null}
                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <Field
                    label={t("dob")}
                    value={`${formatDate(member.dateOfBirth)}${member.age ? ` (${member.age} yrs)` : ""}`}
                  />
                  <Field label={t("gender")} value={member.genderDesc || "—"} />
                  <Field label={t("fatherName")} value={member.fatherName || "—"} />
                  <Field label={t("motherName")} value={member.motherName || "—"} />
                  <Field label={t("spouseName")} value={member.spouseName || "—"} />
                  <Field label={t("maritalStatus")} value={member.maritalStatusDesc || "—"} />
                  <Field label={t("religion")} value={member.religionDesc || "—"} />
                  <Field label="Caste" value={member.casteDesc || "—"} />
                </dl>
              </section>

              <section className="space-y-3">
                <SectionTitle icon={Phone}>{t("contactDetails")}</SectionTitle>
                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <Field label={t("primaryMobile")} value={member.mobileNo || "—"} mono />
                  <Field label={t("alternateMobile")} value={member.alternateMobileNo || "—"} mono />
                  <Field label={t("email")} value={member.emailId || "—"} wide />
                  <Field label={t("pan")} value={member.panNo || "—"} mono />
                  <Field label={t("joiningDate")} value={formatDate(member.joiningDate)} />
                </dl>
              </section>

              <section className="space-y-3">
                <SectionTitle icon={Building2}>{t("branchGroup")}</SectionTitle>
                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <Field
                    label={t("branch")}
                    value={
                      member.branchCode
                        ? `${member.branchName} (${member.branchCode})`
                        : member.branchName
                    }
                  />
                  <Field label={t("center")} value={member.centerName || t("notAssigned")} />
                  <Field label={t("activeGroup")} value={member.groupName || t("notInGroup")} />
                  <Field
                    label={t("groupMemberRole")}
                    value={member.memberRole || (member.groupName ? "Member" : "—")}
                  />
                  <Field
                    label={t("fieldOfficer")}
                    value={
                      member.foName
                        ? member.foCode
                          ? `${member.foName} (${member.foCode})`
                          : member.foName
                        : "—"
                    }
                    wide
                  />
                </dl>
              </section>

              <section className="space-y-3">
                <SectionTitle icon={MapPin}>{tLocation("open")}</SectionTitle>
                {member.addresses === null ? <p className="text-xs text-muted">{tLocation("unavailable")}</p> : member.addresses.length === 0 ? <p className="text-xs text-muted">{tLocation("empty")}</p> : <ul className="space-y-2">
                  {member.addresses.map((address) => <li key={address.memberLocId} className="rounded-xl border border-border bg-surface-muted/40 p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2"><span className="font-semibold text-slate-800">{address.addTypeDesc || tLocation("addressType")}</span>{address.geoVerified && <Badge tone="success" caps={false}>{tLocation("verified")}</Badge>}</div>
                    {address.resiTypeDesc && <p className="mt-1 text-muted">{tLocation("residentialStatus")}: {address.resiTypeDesc}</p>}
                    <p className="mt-1.5 whitespace-pre-line break-words leading-5 text-slate-700">{address.fullAddress || [address.addressLine1, address.addressLine2, address.village, address.gramPanchayat, address.blockName, address.districtName, address.stateName, address.pinCode].filter(Boolean).join(", ") || "—"}</p>
                  </li>)}
                </ul>}
              </section>

              <section className="space-y-3">
                <SectionTitle icon={Briefcase}>{t("financial")}</SectionTitle>
                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <Field label={t("occupation")} value={member.occupationDetails || "—"} wide />
                  <Field label={t("income")} value={formatCurrency(member.monthlyIncome)} mono />
                  <Field label={t("expense")} value={formatCurrency(member.monthlyExpense)} mono />
                  <Field label={t("admissionFees")} value={formatCurrency(member.admFees)} mono />
                  {member.admFeeVoucherNo ? (
                    <Field label={tFee("voucherNo")} value={member.admFeeVoucherNo} mono />
                  ) : null}
                </dl>
              </section>

              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                    <CreditCard className="h-3.5 w-3.5 text-brand" />
                    Bank Account
                  </div>
                  {member.bankAccountNo ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      icon={revealAccount ? EyeOff : Eye}
                      onClick={() => setRevealAccount((current) => !current)}
                    >
                      {revealAccount ? "Hide" : "Reveal"}
                    </Button>
                  ) : null}
                </div>
                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <Field label={t("bankName")} value={member.bankName || "—"} />
                  <Field label={t("branch")} value={member.bankBranch || "—"} />
                  <Field
                    label={t("accountNumber")}
                    value={
                      member.bankAccountNo
                        ? revealAccount
                          ? member.bankAccountNo
                          : maskAccountNumber(member.bankAccountNo)
                        : "—"
                    }
                    mono
                  />
                  <Field label={t("ifsc")} value={member.ifscCode || "—"} mono />
                </dl>
              </section>

              <section className="space-y-3">
                <SectionTitle icon={Users}>{t("nomineeDetails")}</SectionTitle>
                {member.nominees.length > 1 ? (
                  <ul className="space-y-3">
                    {member.nominees.map((nominee, index) => (
                      <li
                        key={nominee.nomineeId ?? index}
                        className="rounded-lg border border-border/70 p-3"
                      >
                        <div className="mb-2 flex items-center justify-between gap-2 text-xs font-semibold text-slate-700">
                          <span>{tNominee("title", { number: index + 1 })}</span>
                          {nominee.sharePercent != null ? (
                            <Badge tone="info">
                              {tNominee("shareValue", { share: nominee.sharePercent / 100 })}
                            </Badge>
                          ) : null}
                        </div>
                        <dl className="grid grid-cols-2 gap-3 text-xs">
                          <Field label={tNominee("name")} value={nominee.name} />
                          <Field label={tNominee("relation")} value={nominee.relationDesc || "—"} />
                          <Field label={tNominee("dob")} value={formatDate(nominee.dob)} />
                          <Field label={tNominee("mobile")} value={nominee.mobile || "—"} mono />
                        </dl>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <dl className="grid grid-cols-2 gap-3 text-xs">
                    <Field label={t("nomineeName")} value={member.nominees[0]?.name || member.nomineeName || "—"} />
                    <Field label={t("relationship")} value={member.nominees[0]?.relationDesc || member.nomineeRelationDesc || "—"} />
                    <Field label={t("dob")} value={formatDate(member.nominees[0]?.dob || member.nomineeDob)} />
                    <Field label={t("mobile")} value={member.nominees[0]?.mobile || member.nomineeMobile || "—"} mono />
                  </dl>
                )}
              </section>

              <div className="border-t border-border pt-3 text-[11px] text-muted">
                <div className="flex items-center gap-1.5">
                  <Clock className="h-3 w-3" />
                  <span>
                    Created: {formatDate(member.createdAt)}
                    {member.createdByName ? ` by ${member.createdByName}` : member.createdBy ? ` by User #${member.createdBy}` : ""}
                  </span>
                </div>
                {member.updatedAt ? (
                  <div className="mt-1 flex items-center gap-1.5">
                    <Clock className="h-3 w-3" />
                    <span>
                      Last updated: {formatDate(member.updatedAt)}
                      {member.updatedByName ? ` by ${member.updatedByName}` : member.updatedBy ? ` by User #${member.updatedBy}` : ""}
                    </span>
                  </div>
                ) : null}
                {member.remarks ? (
                  <p className="mt-2 text-slate-600">{member.remarks}</p>
                ) : null}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 bg-surface-muted/30 px-5 py-3 sm:px-6">
              <div className="flex flex-wrap gap-2">
                {member.statusCd !== 1 ? (
                  <Button
                    size="sm"
                    variant="success"
                    onClick={() => onRequestStatusChange(member, 1)}
                  >
                    Activate
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="warning"
                    onClick={() => onRequestStatusChange(member, 2)}
                  >
                    Deactivate
                  </Button>
                )}
                {member.statusCd !== 3 && member.statusCd !== 4 && member.statusCd !== 5 ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onRequestStatusChange(member, 3)}
                  >
                    Suspend
                  </Button>
                ) : null}
                {member.statusCd !== 4 ? (
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => onRequestStatusChange(member, 4)}
                  >
                    Close
                  </Button>
                ) : null}
                {member.statusCd !== 5 ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => onRequestStatusChange(member, 5)}
                  >
                    Deceased
                  </Button>
                ) : null}
              </div>
              {canEdit ? (
                <Button size="sm" variant="primary" icon={Pencil} onClick={() => onEdit(member)}>
                  Edit Profile
                </Button>
              ) : null}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
