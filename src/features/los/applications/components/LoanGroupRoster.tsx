"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { TextField } from "@/components/ui/Form";
import { useDebouncedValue } from "@/hooks";
import { fetchBorrowerLookup } from "../../services/los-client";
import type { LoanBorrowerLookupItem } from "../../types/los.types";

export function LoanGroupRoster({ groupId, branchId, selectedIds, onSelect, onDone }: {
  groupId: number;
  branchId: number | null;
  selectedIds: number[];
  onSelect: (member: LoanBorrowerLookupItem) => void;
  onDone: () => void;
}) {
  const t = useTranslations("los.applications.workspace.groupRoster");
  const [search, setSearch] = useState("");
  const keyword = useDebouncedValue(search, 300);
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<Record<number, LoanBorrowerLookupItem>>({});
  const tUi = useTranslations("loanWorkspaceRedesign");
  const key = JSON.stringify([groupId, branchId, keyword, page, attempt]);
  const [result, setResult] = useState<{ key: string; items: LoanBorrowerLookupItem[]; total: number; error: boolean } | null>(null);
  const pageSize = 25;

  useEffect(() => {
    const controller = new AbortController();
    fetchBorrowerLookup({ group_id: groupId, branch_id: branchId ?? undefined, cust_type_cd: 1, eligible_only: true, keyword: keyword.trim() || undefined, page, per_page: pageSize }, controller.signal)
      .then((value) => { if (!controller.signal.aborted) setResult({ key, ...value, error: false }); })
      .catch(() => { if (!controller.signal.aborted) setResult({ key, items: [], total: 0, error: true }); });
    return () => controller.abort();
  }, [groupId, branchId, keyword, page, key]);

  const current = result?.key === key ? result : null;
  return <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
    <div><h3 className="text-sm font-semibold">{t("title")}</h3><p className="text-xs text-muted">{t("selected", { count: Object.keys(selected).length })}</p></div>
    <TextField label={t("search")} value={search} onChange={(value) => { setSearch(value); setPage(1); }} />
    {!current ? <p role="status" className="text-xs text-muted">{t("loading")}</p> : null}
    {current?.error ? <Alert tone="warning">{t("error")} <Button type="button" size="sm" variant="secondary" onClick={() => setAttempt((value) => value + 1)}>{t("retry")}</Button></Alert> : null}
    {current && !current.error && current.items.length === 0 ? <p className="text-xs text-muted">{t("empty")}</p> : null}
    {current && !current.error && current.items.length > 0 ? <ul className="divide-y divide-border">{current.items.map((member) => {
      const alreadyAdded = selectedIds.includes(member.member_id);
      return <li key={member.member_id} className="py-2"><label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1" disabled={alreadyAdded} checked={alreadyAdded || Boolean(selected[member.member_id])} onChange={(event) => setSelected((previous) => { const next = { ...previous }; if (event.target.checked) next[member.member_id] = member; else delete next[member.member_id]; return next; })} /><span><span className="font-semibold">{member.member_name}</span> <span className="text-muted">{member.ref_code}</span><span className="block text-xs text-muted">{member.kyc_verified ? t("kycVerified") : t("kycPending")}{member.pending_application_no ? ` · ${t("pending", { number: member.pending_application_no })}` : ""}{alreadyAdded ? ` · ${tUi("alreadyAdded")}` : ""}</span></span></label></li>;
    })}</ul> : null}
    {current && !current.error ? <div className="flex items-center gap-2 text-xs"><Button type="button" size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>{t("previous")}</Button><span>{t("page", { page })}</span><Button type="button" size="sm" variant="secondary" disabled={page * pageSize >= current.total} onClick={() => setPage((value) => value + 1)}>{t("next")}</Button></div> : null}
    <div className="flex justify-end"><Button type="button" size="sm" className="!bg-brand hover:!bg-brand-ink" disabled={!Object.keys(selected).length} onClick={() => { Object.values(selected).forEach(onSelect); onDone(); }}>{tUi("addSelected")}</Button></div>
  </section>;
}
