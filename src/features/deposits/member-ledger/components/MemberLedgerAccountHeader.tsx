"use client";

import { Building2, Calendar, Landmark, PiggyBank, UserCheck, Users } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { TERM_DEPOSIT_TYPE } from "@/features/deposits/savings/deposit-account.constants";
import { parseDepositDate } from "@/features/deposits/savings/deposit-account.rules";
import { getAccountDisplayNumber, type LedgerAccountItem } from "../member-ledger.utils";
import type { MemberLedgerMember } from "../types/member-ledger.types";

type MemberLedgerAccountHeaderProps = {
  account: LedgerAccountItem;
  memberProfile: MemberLedgerMember | null;
};

function statusTone(account: LedgerAccountItem): BadgeTone {
  if (account.isClosed) return "neutral";
  if (account.statusCd === 1) return "success";
  if (account.statusCd === 4) return "danger";
  if (account.statusCd === 2 || account.statusCd === 7) return "warning";
  return "neutral";
}

export function MemberLedgerAccountHeader({
  account,
  memberProfile,
}: MemberLedgerAccountHeaderProps) {
  const t = useTranslations("deposits.memberLedger");
  const format = useFormatter();

  const dash = t("dash");
  const isTerm = account.depositTypeCd === TERM_DEPOSIT_TYPE;
  const Icon = isTerm ? Landmark : PiggyBank;

  const money = (value: number | null | undefined) =>
    value == null
      ? dash
      : format.number(value, {
          style: "currency",
          currency: "INR",
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });

  const formatDate = (value: string | null | undefined) => {
    if (!value) return dash;
    const parsed = parseDepositDate(value);
    return parsed
      ? format.dateTime(parsed, { day: "2-digit", month: "short", year: "numeric" })
      : dash;
  };

  const accountNumber = getAccountDisplayNumber(account) || dash;
  const holderName = account.holderName || account.primaryName || memberProfile?.memberName || dash;
  const memberCode =
    memberProfile?.memberCode || memberProfile?.refCode || account.primaryRefCode || "";
  const openingDate = account.startDate || account.applDate;
  const td = account.td;

  const tenureParts = td
    ? [
        td.periodYy ? `${td.periodYy}y` : "",
        td.periodMm ? `${td.periodMm}m` : "",
        td.periodDd ? `${td.periodDd}d` : "",
      ].filter(Boolean)
    : [];
  const tenureText =
    tenureParts.length > 0
      ? tenureParts.join(" ")
      : td?.instNo != null
        ? t("profile.installmentsCount", { count: td.instNo })
        : null;

  return (
    <Card className="!p-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand-ink"
          >
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-semibold text-foreground">{holderName}</h2>
              {memberCode ? (
                <Badge tone="info" caps={false}>
                  {memberCode}
                </Badge>
              ) : null}
              <Badge tone={statusTone(account)} caps={false}>
                {account.isClosed ? t("closed") : account.statusDesc || t("explorer.active")}
              </Badge>
            </div>
            <p className="mt-0.5 text-xs text-muted">
              {t("profile.accountSubline", {
                account: accountNumber,
                scheme: [account.schemeCode, account.schemeName].filter(Boolean).join(" · ") || dash,
              })}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-col items-start rounded-xl border border-brand/20 bg-brand-soft/45 px-3.5 py-2 sm:items-end">
          <span className="text-[11px] font-medium text-muted">{t("profile.currentBalance")}</span>
          <span className="text-lg font-semibold tabular-nums text-brand-ink">
            {money(account.currentBalance)}
          </span>
        </div>
      </div>

      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-border/70 pt-2 text-xs @[650px]:grid-cols-3 @[1050px]:grid-cols-5">
        <div className="min-w-0">
          <dt className="flex items-center gap-1 text-muted">
            <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t("profile.group")}</span>
          </dt>
          <dd className="mt-0.5 truncate font-medium text-foreground">
            {account.groupName || dash}
          </dd>
        </div>

        <div className="min-w-0">
          <dt className="flex items-center gap-1 text-muted">
            <Building2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t("profile.branch")}</span>
          </dt>
          <dd className="mt-0.5 truncate font-medium text-foreground">
            {account.branchName || dash}
          </dd>
        </div>

        <div className="min-w-0">
          <dt className="flex items-center gap-1 text-muted">
            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{t("profile.openingDate")}</span>
          </dt>
          <dd className="mt-0.5 truncate font-medium text-foreground">
            {formatDate(openingDate)}
          </dd>
        </div>

        {isTerm && td ? (
          <>
            <div className="min-w-0">
              <dt className="flex items-center gap-1 text-muted">
                <UserCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{t("profile.depositAmount")}</span>
              </dt>
              <dd className="mt-0.5 truncate font-semibold tabular-nums text-foreground">
                {money(td.currentBalance ?? account.currentBalance)}
              </dd>
            </div>
            {td.instAmount != null ? (
              <div className="min-w-0">
                <dt className="text-muted">{t("profile.installmentAmount")}</dt>
                <dd className="mt-0.5 truncate font-semibold tabular-nums text-foreground">
                  {money(td.instAmount)}
                </dd>
              </div>
            ) : null}
            {tenureText ? (
              <div className="min-w-0">
                <dt className="text-muted">{t("profile.tenure")}</dt>
                <dd className="mt-0.5 truncate font-medium text-foreground">{tenureText}</dd>
              </div>
            ) : null}
            <div className="min-w-0">
              <dt className="text-muted">{t("profile.maturityDate")}</dt>
              <dd className="mt-0.5 truncate font-medium text-foreground">
                {formatDate(td.maturityDate)}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-muted">{t("profile.maturityAmount")}</dt>
              <dd className="mt-0.5 truncate font-semibold tabular-nums text-brand-ink">
                {money(td.maturityAmount)}
              </dd>
            </div>
          </>
        ) : null}
      </dl>
    </Card>
  );
}
