"use client";

import { useMemo } from "react";
import { Edit2, Eye, Plus, Trash2 } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import type { LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";
import type { LoanSchemeSlab } from "@/features/master/loan-roi-slabs/types/loan-roi-slabs.types";
import type { DisbursementDraft, GroupMemberDraft } from "../schemas/loan-application.schema";
import { memberQuoteTerms } from "../utils/member-batch-workflow";
import type { PaymentModeOption } from "../hooks/useLoanDisbursement";
import { computeGroupAggregateTotals } from "../utils/loan-application-payload";

export function LoanGroupMembersTable({
  members,
  memberTermsMode, paymentModes, submissionErrors,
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
}: {
  members: GroupMemberDraft[];
  memberTermsMode: boolean;
  paymentModes: PaymentModeOption[];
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
}) {
  const t = useTranslations("los.applications.workspace.groupTable");
  const format = useFormatter();

  const money = (v: number) =>
    format.number(v, {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    });

  const rows = useMemo(() => {
    return members.map((member) => {
      const { amount: amt, tenure, resolution: slabRes, quotation } = memberQuoteTerms(member, scheme, schemeSlabs, applicationDate, quoteScope, groupTenure, purposeId, memberTermsMode);
      const exceedsMax = slabRes.slab?.maxDuration != null && tenure > slabRes.slab.maxDuration;
      const valid = amt > 0 && slabRes.status === "resolved" && !exceedsMax && Boolean(quotation);
      return {
        member,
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
          disabled={!headerComplete}
          onClick={onAddMember}
        >
          {t("addMemberButton")}
        </Button>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted">
          {headerComplete ? t("emptyReady") : t("emptyGated")}
        </div>
      ) : (
        <>
          <div className="overflow-x-auto rounded-lg border border-border">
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
                      {memberTermsMode ? <p className="text-[11px] text-muted">{r.member.memberScheme?.schemeName ?? scheme?.schemeName ?? "—"}</p> : null}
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
                      {memberTermsMode ? paymentModes.find((p) => String(p.code) === r.member.disbursement?.paymentModeCd)?.label ?? "—" : paymentModeLabel || `#${disbursement.paymentModeCd}`}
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
          </div>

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
