"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { fetchCreditAssessmentHistory } from "../services/los-client";
import { creditAssessmentIdentity, type CreditAssessmentPage } from "../schemas/credit-assessment.schema";

export function CreditAssessmentHistory({ applicationId, revision = 0 }: { applicationId: number; revision?: number }) {
  const t = useTranslations("loanModule.screens.creditAssessment.recommendation");
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<CreditAssessmentPage | null>(null);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true); setError(false); setResult(null);
      fetchCreditAssessmentHistory(applicationId, page, 20, controller.signal).then((data) => { if (!controller.signal.aborted) setResult(data); }).catch(() => { if (!controller.signal.aborted) setError(true); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    }, 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [applicationId, page, revision]);
  return <section className="rounded-xl border border-border bg-surface p-4 space-y-3 text-xs">
    <h3 className="font-bold">{t("history")}</h3>
    {loading ? <p role="status">{t("loading")}</p> : null}
    {error ? <Alert tone="warning">{t("historyError")}</Alert> : null}
    {result?.items.length === 0 ? <p>{t("empty")}</p> : null}
    {result?.items.map((row) => <article key={creditAssessmentIdentity(row)} className="rounded-lg border border-border p-3 space-y-1">
      <p className="font-semibold">{row.assessment_ref ?? `#${row.audit_id}`} · {row.recommendation_cd ?? "—"}</p>
      <p>{t("officerId")}: {row.assessed_by ?? row.user_id ?? "—"} · {t("time")}: {row.assessed_at ?? row.created_at ?? "—"}</p>
      <p>{t("amount")}: {row.recommended_amount ?? "—"} · {t("tenure")}: {row.recommended_tenure ?? "—"}</p>
      <p>{t("notes")}: {row.assessment_notes ?? "—"}</p>
      {row.conditions?.length ? <ul className="list-disc ps-5">{row.conditions.map((condition, index) => <li key={index}>{condition}</li>)}</ul> : null}
      {row.eligibility_snapshot ? <details><summary>{t("historicalSnapshot")}</summary><dl className="mt-2 space-y-1">{Object.entries(row.eligibility_snapshot).map(([key, value]) => <div key={key}><dt className="inline font-medium">{key}: </dt><dd className="inline">{value == null ? "—" : typeof value === "object" ? JSON.stringify(value) : String(value)}</dd></div>)}</dl></details> : null}
    </article>)}
    {result ? <div className="flex items-center gap-2"><Button type="button" size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t("previous")}</Button><span>{t("page", { page: result.meta.page, total: result.meta.last_page })}</span><Button type="button" size="sm" variant="secondary" disabled={!result.meta.has_more} onClick={() => setPage(page + 1)}>{t("next")}</Button></div> : null}
  </section>;
}
