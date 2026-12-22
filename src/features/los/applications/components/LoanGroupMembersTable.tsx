"use client";

import { useEffect, useMemo } from "react";
import { Edit2, Eye, Plus, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { formatDateDMY } from "@/lib/date-format";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";
import type { LoanSchemeSlab } from "@/features/master/loan-roi-slabs/types/loan-roi-slabs.types";
import type { DisbursementDraft, GroupMemberDraft } from "../schemas/loan-application.schema";
import { memberQuoteTerms } from "../utils/member-batch-workflow";
import { computeGroupAggregateTotals } from "../utils/loan-application-payload";
import { useLoanApplicableSlab } from "../hooks/useLoanApplicableSlab";
import { useLoanQuotation } from "../hooks/useLoanQuotation";

function RefreshMemberQuote({ member, scheme, tenure, date, scope, defaultPurpose, onRefresh }: {
  member: GroupMemberDraft;
  scheme: LoanSchemeSetup;
  tenure: number;
  date: string;
  scope: string;
  defaultPurpose: number | null;
  onRefresh: (original: GroupMemberDraft, next: GroupMemberDraft) => void;
}) {
  const amount = Number(member.requestedAmount);
  const { slabs, resolution, loading } = useLoanApplicableSlab({ schemeId: scheme?.id ?? null, amount, applicationDate: date });
  const { quotation, quoteKey } = useLoanQuotation({
    applicationId: null, principal: amount, tenure, scheme,
    slab: loading ? null : resolution.slab, applicationDate: date,
    memberId: member.customerId, purposeId: member.purposeId ?? defaultPurpose, scope,
  });
  useEffect(() => {
    if (quotation) onRefresh(member, { ...member, memberScheme: scheme, memberSlabs: slabs, tenure, quotation, quoteKey });
  }, [member, onRefresh, quotation, quoteKey, scheme, slabs, tenure]);
  return null;
}

export function LoanGroupMembersTable({
  members,
  memberTermsMode, submissionErrors,
  headerComplete,
  applicationDate,
  scheme,
  schemeSlabs,
  groupTenure,
  purposeId,
  quoteScope,
  disbursement,
  paymentModeLabel,
  onAddMember,
  onEditMember,
  onViewMember,
  onRemoveMember,
  onRefreshQuote,
}: {
  members: GroupMemberDraft[];
  memberTermsMode: boolean;
  submissionErrors: Record<number, string[]>;
  headerComplete: boolean;
  applicationDate: string;
  scheme: LoanSchemeSetup | null;
  schemeSlabs: LoanSchemeSlab[];
  groupTenure: number;
  purposeId: number | null;
  quoteScope: string;
  disbursement: DisbursementDraft;
  paymentModeLabel: string;
  onAddMember: () => void;
  onEditMember: (customerId: number) => void;
  onViewMember: (customerId: number) => void;
  onRemoveMember: (customerId: number) => void;
  onRefreshQuote?: (original: GroupMemberDraft, next: GroupMemberDraft) => void;
}) {
  const t = useTranslations("los.applications.workspace.groupTable");
  const tBatch = useTranslations("los.applications.workspace.memberBatch");
  const tVisit = useTranslations("loanVisitPreferences");
  const tUi = useTranslations("loanWorkspaceRedesign");
  const format = useFormatter();

  const money = (v: number) =>
    format.number(v, {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    });

  const rows = useMemo(() => {
    return members.map((member) => {
      const { amount: amt, tenure, scheme: effectiveScheme, resolution: slabRes, quotation } = memberQuoteTerms(member, scheme, schemeSlabs, applicationDate, quoteScope, groupTenure, purposeId, memberTermsMode);
      const exceedsMax = slabRes.slab?.maxDuration != null && tenure > slabRes.slab.maxDuration;
      const valid = amt > 0 && slabRes.status === "resolved" && !exceedsMax && Boolean(quotation);
      return {
        member,
        effectiveScheme,
        amt,
        tenure,
        slab: slabRes.slab,
        slabStatus: slabRes.status,
        quotation,
        valid,
        exceedsMax,
      };
    });
  }, [members, scheme, schemeSlabs, applicationDate, groupTenure, purposeId, quoteScope, memberTermsMode]);

  const totals = useMemo(
    () =>
      computeGroupAggregateTotals(
        rows.map((r) => ({
          requestedAmount: r.amt,
          quotation: r.quotation,
        })),
      ),
    [rows],
  );

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface p-4 shadow-[var(--shadow-card)]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            {t("title", { count: members.length })}
          </h3>
          <p className="text-xs text-muted">
            {headerComplete ? t("readyHint") : t("gatedHint")}
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          icon={Plus}
          className="w-full !bg-brand hover:!bg-brand-ink sm:w-auto"
          disabled={!headerComplete}
          onClick={onAddMember}
        >
          {memberTermsMode ? tUi("addMembers") : t("addMemberButton")}
        </Button>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted">
          {headerComplete ? t("emptyReady") : t("emptyGated")}
        </div>
      ) : (
        <>
          {memberTermsMode ? (
            <ul className="divide-y divide-border rounded-xl border border-border">
              {rows.map(({ member, effectiveScheme, amt, tenure, quotation, valid }) => (
                <li key={member.customerId} className="flex flex-wrap items-center gap-x-5 gap-y-3 p-3">
                  {onRefreshQuote && !quotation && effectiveScheme && amt > 0 && tenure > 0 ? (
                    <RefreshMemberQuote member={member} scheme={effectiveScheme} tenure={tenure} date={applicationDate} scope={quoteScope} defaultPurpose={purposeId} onRefresh={onRefreshQuote} />
                  ) : null}
                  <div className="min-w-0 flex-[2_1_11rem]">
                    <p className="break-words text-sm font-semibold">{member.memberName}</p>
                    <p className="break-words text-xs text-muted">{[member.memberCode, effectiveScheme?.schemeName].filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="min-w-24 flex-1 text-sm tabular-nums">
                    <p className="font-semibold">{amt > 0 ? money(amt) : "—"}</p>
                    <p className="text-xs text-muted">{tenure > 0 ? [tenure, quotation?.frequency.label ?? effectiveScheme?.repayScheduleDesc].filter(Boolean).join(" ") : "—"}</p>
                    <p className="text-xs text-muted">{tVisit("ecs")}: {tVisit(member.ecsMode ? "on" : "off")}{member.tentativeVisitDate ? ` · ${formatDateDMY(member.tentativeVisitDate)}` : ""}</p>
                  </div>
                  <Badge tone={valid && !submissionErrors[member.customerId]?.length ? "success" : "warning"}>
                    {valid && !submissionErrors[member.customerId]?.length ? t("validBadge") : t("invalidBadge")}
                  </Badge>
                  <div className="flex flex-wrap gap-1">
                    <Button size="sm" variant="secondary" icon={Edit2} onClick={() => onEditMember(member.customerId)}>{tBatch("editMember")}</Button>
                    <Button size="sm" variant="secondary" icon={Eye} aria-label={t("viewAction")} onClick={() => onViewMember(member.customerId)} />
                    <Button size="sm" variant="secondary" icon={Trash2} aria-label={t("removeAction")} onClick={() => onRemoveMember(member.customerId)} />
                  </div>
                  {submissionErrors[member.customerId]?.length ? <p role="alert" className="w-full break-words text-xs text-red-700 dark:text-red-300">{submissionErrors[member.customerId].join(" ")}</p> : null}
                </li>
              ))}
            </ul>
          ) : <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-start text-xs">
              <thead className="bg-surface-muted text-muted">
                <tr>
                  <th className="p-2.5 text-start">{t("cols.member")}</th>
                  <th className="p-2.5 text-start">{t("cols.purpose")}</th>
                  <th className="p-2.5 text-end">{t("cols.amount")}</th>
                  <th className="p-2.5 text-end">{t("cols.tenure")}</th>
                  <th className="p-2.5 text-end">{t("cols.roi")}</th>
                  <th className="p-2.5 text-end">{t("cols.interest")}</th>
                  <th className="p-2.5 text-end">{t("cols.installment")}</th>
                  <th className="p-2.5 text-start">{t("cols.disbursement")}</th>
                  <th className="p-2.5 text-center">{t("cols.status")}</th>
                  <th className="p-2.5 text-end">{t("cols.actions")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {rows.map((r) => (
                  <tr key={r.member.customerId} className="hover:bg-surface-muted/40">
                    <td className="p-2.5">
                      <p className="font-semibold text-foreground">
                        {r.member.memberName}
                      </p>
                      <p className="font-mono text-[11px] text-muted">
                        {r.member.memberCode}
                      </p>
                    </td>
                    <td className="p-2.5 text-foreground">
                      {r.member.loanPurpose || "—"}
                      {submissionErrors[r.member.customerId]?.length ? <p role="alert" className="text-red-700 dark:text-red-300">{submissionErrors[r.member.customerId].join(" ")}</p> : null}
                    </td>
                    <td className="p-2.5 text-end font-semibold text-blue-800 dark:text-blue-200">
                      {money(r.amt)}
                    </td>
                    <td className="p-2.5 text-end">
                      {r.tenure > 0
                        ? `${r.tenure} ${r.quotation?.frequency.label ?? ""}`
                        : "—"}
                    </td>
                    <td className="p-2.5 text-end font-medium text-violet-700 dark:text-violet-300">
                      {r.quotation ? `${r.quotation.roiPercent}%` : "—"}
                    </td>
                    <td className="p-2.5 text-end text-amber-700 dark:text-amber-300">
                      {r.quotation ? money(r.quotation.totalInterestPayable) : "—"}
                    </td>
                    <td className="p-2.5 text-end font-semibold text-emerald-700 dark:text-emerald-300">
                      {r.quotation ? money(r.quotation.installmentAmount) : "—"}
                    </td>
                    <td className="p-2.5 text-[11px] text-muted">
                      {paymentModeLabel || `#${disbursement.paymentModeCd}`}
                    </td>
                    <td className="p-2.5 text-center">
                      <Badge tone={r.valid ? "success" : "danger"}>
                        {r.valid ? t("validBadge") : t("invalidBadge")}
                      </Badge>
                    </td>
                    <td className="p-2.5 text-end">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          icon={Eye}
                          aria-label={t("viewAction")}
                          onClick={() => onViewMember(r.member.customerId)}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          icon={Edit2}
                          aria-label={t("editAction")}
                          onClick={() => onEditMember(r.member.customerId)}
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          icon={Trash2}
                          aria-label={t("removeAction")}
                          onClick={() => onRemoveMember(r.member.customerId)}
                        />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>}

          {/* Group Aggregate Totals Card (Grouped by Compatible Frequency) */}
          <dl className="grid grid-cols-2 gap-2.5 rounded-xl border border-border bg-surface-muted/40 p-3 text-xs sm:grid-cols-4">
            <div>
              <dt className="text-[11px] text-muted">{t("totals.members")}</dt>
              <dd className="font-bold tabular-nums text-foreground">
                {totals.participatingMembers}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted">{t("totals.requested")}</dt>
              <dd className="font-bold tabular-nums text-blue-800 dark:text-blue-200">
                {money(totals.totalRequestedAmount)}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted">{t("totals.interest")}</dt>
              <dd className="font-bold tabular-nums text-amber-700 dark:text-amber-300">
                {totals.validQuotedMembers === rows.length ? money(totals.totalEstimatedInterest) : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-muted">{t("totals.repayment")}</dt>
              <dd className="font-bold tabular-nums text-emerald-700 dark:text-emerald-300">
                {totals.validQuotedMembers === rows.length ? money(totals.totalRepaymentAmount) : "—"}
              </dd>
            </div>

            {totals.installmentsByFrequency.length > 0 ? (
              <div className="col-span-2 border-t border-border pt-2 sm:col-span-4">
                <dt className="text-[11px] font-medium text-muted">
                  {t("totals.installmentsByFreq")}
                </dt>
                <dd className="mt-1 flex flex-wrap gap-2">
                  {totals.installmentsByFrequency.map((bucket) => (
                    <Badge key={bucket.frequencyKey} tone="info">
                      {bucket.label} ({bucket.memberCount}):{" "}
                      {money(bucket.installmentTotal)}
                    </Badge>
                  ))}
                </dd>
              </div>
            ) : null}
          </dl>
        </>
      )}
    </div>
  );
}
