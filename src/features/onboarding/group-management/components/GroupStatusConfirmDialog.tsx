"use client";

import { CheckCircle2, Ban, ShieldAlert, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { ConfirmDialog, type ConfirmVariant } from "@/components/shared/ConfirmDialog";
import type { Group, GroupStatus } from "../types/group.types";

export type GroupStatusConfirmDialogProps = {
  group: Group | null;
  targetStatus: GroupStatus | null;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
};

export function GroupStatusConfirmDialog({
  group,
  targetStatus,
  onClose,
  onConfirm,
}: GroupStatusConfirmDialogProps) {
  const t = useTranslations("onboarding.groupManagement");
  if (!group || targetStatus == null) return null;

  let title = t("changeStatus");
  let description = t("confirmStatus", { name: group.groupName });
  let variant: ConfirmVariant = "warning";
  let confirmLabel = t("confirm");
  let icon = Ban;

  if (targetStatus === 1) {
    title = t("activate");
    description = t("confirmActivate", { name: group.groupName });
    variant = "success";
    confirmLabel = t("activate");
    icon = CheckCircle2;
  } else if (targetStatus === 2) {
    title = t("deactivate");
    description = t("confirmDeactivate", { name: group.groupName });
    variant = "warning";
    confirmLabel = t("deactivate");
    icon = Ban;
  } else if (targetStatus === 3) {
    title = t("suspend");
    description = t("confirmSuspend", { name: group.groupName });
    variant = "warning";
    confirmLabel = t("suspend");
    icon = ShieldAlert;
  } else if (targetStatus === 4) {
    title = t("close");
    description = t("confirmClose", { name: group.groupName });
    variant = "danger";
    confirmLabel = t("close");
    icon = XCircle;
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
      itemName={group.groupName}
      itemType="Group"
    />
  );
}
