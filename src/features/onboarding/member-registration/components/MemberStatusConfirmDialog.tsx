"use client";

import { useTranslations } from "next-intl";
import { CheckCircle2, Ban, ShieldAlert, XCircle, UserX } from "lucide-react";
import { ConfirmDialog, type ConfirmVariant } from "@/components/shared/ConfirmDialog";
import type { Member, MemberStatus } from "../types/member.types";

export type MemberStatusConfirmDialogProps = {
  member: Member | null;
  targetStatus: MemberStatus | null;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
};

export function MemberStatusConfirmDialog({
  member,
  targetStatus,
  onClose,
  onConfirm,
}: MemberStatusConfirmDialogProps) {
  const t = useTranslations("onboarding.memberRegistration");
  if (!member || targetStatus == null) return null;

  let title = t("changeStatus");
  let description = t("confirmChange", { name: member.memberName });
  let variant: ConfirmVariant = "warning";
  let confirmLabel = t("confirm");
  let icon = Ban;

  if (targetStatus === 1) {
    title = t("activate");
    description = t("confirmActivate", { name: member.memberName });
    variant = "success";
    confirmLabel = t("activate");
    icon = CheckCircle2;
  } else if (targetStatus === 2) {
    title = t("deactivate");
    description = t("confirmDeactivate", { name: member.memberName });
    variant = "warning";
    confirmLabel = t("deactivate");
    icon = Ban;
  } else if (targetStatus === 3) {
    title = t("suspend");
    description = t("confirmSuspend", { name: member.memberName });
    variant = "warning";
    confirmLabel = t("suspend");
    icon = ShieldAlert;
  } else if (targetStatus === 4) {
    title = t("close");
    description = t("confirmClose", { name: member.memberName });
    variant = "danger";
    confirmLabel = t("close");
    icon = XCircle;
  } else if (targetStatus === 5) {
    title = t("deceased");
    description = t("confirmDeceased", { name: member.memberName });
    variant = "danger";
    confirmLabel = t("deceased");
    icon = UserX;
  }

  return (
    <ConfirmDialog
      open
      onClose={onClose}
      onConfirm={onConfirm}
      actionType="custom"
      variant={variant}
      title={title}
      description={description}
      confirmLabel={confirmLabel}
      icon={icon}
      itemName={member.memberName}
      itemType="Member"
    />
  );
}
