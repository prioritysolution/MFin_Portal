"use client";

import { useEffect, useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { applStatusKey } from "../los-application.constants";
import { fetchLoanApplications } from "../services/los-client";
import type { LoanApplicationListResult } from "../types/los.types";

export function LoanGroupApplications({ groupId, applicationId, onOpen }: {
  groupId: number;
  applicationId: number;
  onOpen: (id: number) => void;
}) {
  const t = useTranslations("los.applications");
  const roster = useTranslations("los.applications.workspace.groupRoster");
  const format = useFormatter();
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ page: number; attempt: number; data?: LoanApplicationListResult } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchLoanApplications({ group_id: groupId, cust_type_cd: 2, page, per_page: 20 }, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setState({ page, attempt, data }); })
      .catch(() => { if (!controller.signal.aborted) setState({ page, attempt }); });
    return () => controller.abort();
  }, [groupId, page, attempt]);

  if (state?.page !== page || state.attempt !== attempt) return <p role="status" className="text-sm text-muted">{roster("loading")}</p>;
  if (!state.data) return <Alert tone="error">{t("drawer.relatedError")} <Button size="sm" variant="secondary" onClick={() => setAttempt((value) => value + 1)}>{roster("retry")}</Button></Alert>;
  const { items, meta } = state.data;
  if (!items.length && page === 1) return <p className="text-sm text-muted">{t("drawer.relatedEmpty")}</p>;

  return (
    <section className="space-y-4">
      <h3 className="text-sm font-semibold text-foreground">{t("drawer.related")}</h3>
      <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
        {items.map((item) => {
          const status = applStatusKey(item.appl_status_cd);
          return (
            <li key={item.application_id} className="flex flex-wrap items-center gap-x-5 gap-y-2 p-3 sm:p-4">
              <div className="min-w-40 flex-1">
                <p className="break-words text-sm font-semibold">{item.member_name}</p>
                <p className="break-words text-xs text-muted">{[item.application_no, item.member_ref_code, item.scheme_name].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="space-y-1 text-sm tabular-nums">
                <p className="font-medium">{format.number(Number(item.appl_amount), { style: "currency", currency: "INR" })}</p>
                <Badge tone="neutral">{item.appl_status || (status ? t(`applStatus.${status}`) : t("dash"))}</Badge>
              </div>
              {item.application_id === applicationId ? <Badge tone="info">{t("drawer.current")}</Badge> : (
                <Button size="sm" variant="secondary" onClick={() => onOpen(item.application_id)}>{t("workspace.memberBatch.openApplication")}</Button>
              )}
            </li>
          );
        })}
      </ul>
      {meta.last_page > 1 || page > 1 ? <div className="flex items-center gap-2 text-xs">
        <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>{roster("previous")}</Button>
        <span>{roster("page", { page })}</span>
        <Button size="sm" variant="secondary" disabled={!meta.has_more && page >= meta.last_page} onClick={() => setPage(page + 1)}>{roster("next")}</Button>
      </div> : null}
    </section>
  );
}
