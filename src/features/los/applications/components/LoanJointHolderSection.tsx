"use client";

import { Plus, Trash2, Users } from "lucide-react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { MemberSearch } from "@/features/lookups";
import type { Member } from "@/features/onboarding/member-registration/types/member.types";
import { validateJointHolderSet } from "../schemas/loan-application.schema";

export function LoanJointHolderSection({
  branchId,
  primaryMember,
  jointHolders,
  onAddSlot,
  onSelectJoint,
  onRemoveJoint,
}: {
  branchId: number | null;
  primaryMember: Member | null;
  jointHolders: (Member | null)[];
  onAddSlot: () => void;
  onSelectJoint: (slotIndex: number, member: Member | null) => void;
  onRemoveJoint: (slotIndex: number) => void;
}) {
  const t = useTranslations("los.applications.workspace.joint");

  const primaryId = primaryMember?.memberId ?? null;
  const joint1 = jointHolders[0] ?? null;
  const joint2 = jointHolders[1] ?? null;
  const jointErrors = validateJointHolderSet(
    primaryId,
    joint1?.memberId ?? null,
    joint2?.memberId ?? null,
  );

  const slotsCount = jointHolders.length;

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface-muted/30 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-teal-600" aria-hidden="true" />
          <div>
            <h3 className="text-xs font-semibold text-foreground">{t("title")}</h3>
            <p className="text-[11px] text-muted">{t("subtitle")}</p>
          </div>
        </div>

        {slotsCount < 2 ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            icon={Plus}
            disabled={!primaryMember}
            onClick={onAddSlot}
          >
            {t("addButton")}
          </Button>
        ) : null}
      </div>

      {!primaryMember ? (
        <p className="text-xs text-muted">{t("selectPrimaryFirst")}</p>
      ) : slotsCount === 0 ? (
        <p className="text-xs text-muted">{t("noneAdded")}</p>
      ) : (
        <div className="space-y-3">
          {jointHolders.map((jointMember, idx) => {
            const slotNumber = idx + 1;
            const excludeIds = [
              ...(primaryId ? [primaryId] : []),
              ...jointHolders
                .filter((m, i): m is Member => Boolean(m) && i !== idx)
                .map((m) => m.memberId),
            ];
            const errKey = idx === 0 ? jointErrors.joint1 : jointErrors.joint2;
            const branchMismatch =
              jointMember &&
              branchId &&
              jointMember.branchId &&
              jointMember.branchId !== branchId;
            const kycPending =
              jointMember && (jointMember.kycVerifiedCount ?? 0) === 0;
            const inactive = jointMember && !jointMember.isActive;

            return (
              <div
                key={idx}
                className="rounded-lg border border-border bg-surface p-3 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    {t("holderLabel", { index: slotNumber })}
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={Trash2}
                    onClick={() => onRemoveJoint(idx)}
                  >
                    {t("remove")}
                  </Button>
                </div>

                <MemberSearch
                  label={t("memberSearchLabel", { index: slotNumber })}
                  hideLabel
                  value={jointMember}
                  excludeIds={excludeIds}
                  filters={branchId ? { branchId } : undefined}
                  showBranchFilterInModal={!branchId}
                  error={errKey ? t(`errors.${errKey}`) : undefined}
                  onSelect={(m) => onSelectJoint(idx, m)}
                  onClear={() => onSelectJoint(idx, null)}
                />

                {jointMember ? (
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <Badge tone="neutral">{jointMember.memberCode}</Badge>
                    <Badge tone={jointMember.isActive ? "success" : "danger"}>
                      {jointMember.statusDesc ||
                        (jointMember.isActive ? t("active") : t("inactive"))}
                    </Badge>
                    <Badge tone={kycPending ? "warning" : "success"}>
                      {kycPending ? t("kycPending") : t("kycVerified")}
                    </Badge>
                    {branchMismatch ? (
                      <Alert tone="error">{t("errors.branchMismatch")}</Alert>
                    ) : null}
                    {inactive ? (
                      <Alert tone="error">{t("errors.inactiveMember")}</Alert>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
