"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ReportFilters, ReportHeader, ReportInfo, ReportResults } from "@/features/mis/components/ReportUi";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DateField, DateRangeField } from "@/components/ui/Form";
import { todayYmd } from "@/features/deposits/savings/deposit-account.rules";
import { BranchSelector, GroupSearch } from "@/features/lookups";
import type { Group } from "@/features/lookups/types/lookup.types";
import { ReportDownloadButtons } from "@/features/mis/customer-reports/ReportDownloadButtons";
import { bffGet, isBffClientError } from "@/lib/client";
import { formatDateDMY } from "@/lib/date-format";
import type { GroupRegisterResult, GroupRegisterRow } from "./group-register.types";

export function GroupRegisterView({ canPickBranch }: { canPickBranch: boolean }) {
  const t = useTranslations("groupRegister");
  const tCommon = useTranslations("common");
  const today = todayYmd();
  const [asOn, setAsOn] = useState(() => todayYmd());
  const [range, setRange] = useState({ fromDate: "", toDate: "" });
  const [branch, setBranch] = useState("");
  const [group, setGroup] = useState<Group | null>(null);
  const [page, setPage] = useState(1);
  const [visiblePage, setVisiblePage] = useState(1);
  const [perPage, setPerPage] = useState(50);
  const [data, setData] = useState<GroupRegisterResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const loadingNext = useRef(false);
  const pendingJump = useRef<number | null>(null);
  const jumpSequence = useRef(0);
  const [scrollRequest, setScrollRequest] = useState<{ index: number; sequence: number } | null>(null);
  const groupFilters = useMemo(() => ({ branchId: branch ? Number(branch) : undefined }), [branch]);
  const reportParams = useMemo(() => {
    const params = new URLSearchParams({ as_on_date: asOn, page: String(page), per_page: String(perPage) });
    if (range.fromDate) params.set("from_date", range.fromDate);
    if (range.toDate) params.set("to_date", range.toDate);
    if (branch) params.set("branch_id", branch);
    if (group) params.set("group_id", String(group.groupId));
    return params.toString();
  }, [asOn, page, perPage, range.fromDate, range.toDate, branch, group]);
  const exportParams = useMemo(() => { const params = new URLSearchParams(reportParams); params.set("page", String(visiblePage)); return params.toString(); }, [reportParams, visiblePage]);
  useEffect(() => { pendingJump.current = null; }, [asOn, range.fromDate, range.toDate, branch, group?.groupId, perPage]);
  useEffect(() => { if (pendingJump.current != null && data && data.items.length > pendingJump.current) { setScrollRequest({ index: pendingJump.current, sequence: ++jumpSequence.current }); pendingJump.current = null; } }, [data]);

  useEffect(() => {
    if (!asOn || asOn > today) return;
    const controller = new AbortController();
    setLoading(true); setError(""); if (page === 1) { setData(null); setVisiblePage(1); }
    void bffGet<GroupRegisterResult>(`/api/mis/customer/group-register?${reportParams}`, {
      signal: controller.signal, dedupeKey: `group-register:${reportParams}`, scope: "auth", ttlMs: 0,
    }).then((result) => { if (!controller.signal.aborted) setData((previous) => page === 1 || !previous ? result : { ...result, items: [...previous.items, ...result.items] }); })
      .catch((err: unknown) => { if (!controller.signal.aborted) setError(isBffClientError(err) ? err.message : t("loadError")); })
      .finally(() => { if (!controller.signal.aborted) { setLoading(false); loadingNext.current = false; } });
    return () => controller.abort();
  }, [asOn, today, reportParams, reload, t, page]);

  const loadMore = () => { const next = data?.meta.nextPage; if (next == null || loading || loadingNext.current || error) return; loadingNext.current = true; setPage(next); };
  const refresh = () => { loadingNext.current = false; setPage(1); setReload((value) => value + 1); };
  const jumpTo = (index: number) => setScrollRequest({ index, sequence: ++jumpSequence.current });
  const nextPage = () => { const index = visiblePage * perPage; if (index < (data?.items.length ?? 0)) jumpTo(index); else { pendingJump.current = index; loadMore(); } };
  const reset = () => { setAsOn(today); setRange({ fromDate: "", toDate: "" }); setBranch(""); setGroup(null); setPage(1); };

  const columns = useMemo<DataTableColumn<GroupRegisterRow>[]>(() => [
    { id: "serial", header: t("serial"), cell: (_, index) => index + 1 },
    { id: "group", header: t("group"), cell: (row) => <div title={[row.groupName, row.groupCode].filter(Boolean).join(" · ")} tabIndex={0}><div className="font-semibold">{row.groupName || "—"}</div><div className="text-xs text-muted">{row.groupCode || "—"}</div></div> },
    { id: "reference", header: t("reference"), cell: (row) => row.referenceNo || "—" },
    { id: "branch", header: t("branch"), cell: (row) => row.branchName || "—" },
    { id: "formation", header: t("formationDate"), cell: (row) => formatDateDMY(row.formationDate) },
    { id: "members", header: t("members"), align: "end", className: "tabular-nums", cell: (row) => row.memberCount },
    { id: "address", header: t("address"), cell: (row) => <span title={row.address || undefined} tabIndex={row.address ? 0 : undefined}>{row.address || "—"}</span> },
    { id: "officer", header: t("officer"), cell: (row) => row.officerName || "—" },
    { id: "meeting", header: t("meeting"), cell: (row) => [row.meetingDay, row.meetingTime].filter(Boolean).join(" · ") || "—" },
    { id: "status", header: t("status"), cell: (row) => row.status || row.statusCode != null ? <Badge caps={false} tone={row.statusCode === 1 ? "success" : row.statusCode === 3 ? "warning" : "neutral"}>{row.status || String(row.statusCode)}</Badge> : "—" },
  ], [t]);

  return <div className="flex min-w-0 flex-col gap-4">
    <ReportHeader title={t("title")} description={t("description")} />
    {asOn < today && <ReportInfo>{t("historyNote")}</ReportInfo>}
    <ReportFilters activeCount={Number(asOn !== today) + Number(Boolean(range.fromDate || range.toDate)) + Number(Boolean(branch)) + Number(Boolean(group))} onReset={reset}>
      <DateField label={t("asOn")} required value={asOn} max={today} onChange={(value) => { setAsOn(value || today); setPage(1); }} />
      <DateRangeField label={t("formationRange")} fromLabel={t("from")} toLabel={t("to")} className="sm:!min-w-60" value={range} onChange={(value) => { setRange(value); setPage(1); }} />
      {canPickBranch && <BranchSelector label={t("branch")} value={branch} allLabel={t("allBranches")} onChange={(value) => { setBranch(value); setGroup(null); setPage(1); }} />}
      <GroupSearch label={t("group")} value={group} filters={groupFilters} includeInactiveGroups onSelect={(value) => { setGroup(value); setPage(1); }} onClear={() => { setGroup(null); setPage(1); }} />
    </ReportFilters>
    <ReportResults title={t("title")} total={data?.meta.total ?? null} loaded={data?.items.length ?? 0} pageSize={perPage} onPageSizeChange={(value) => { setPerPage(value); setPage(1); }} hasMore={Boolean(data?.meta.nextPage) && !error} loading={loading} onLoadMore={loadMore} visiblePage={visiblePage} onPrevious={() => jumpTo(Math.max(0, (visiblePage - 2) * perPage))} onNext={nextPage} actions={<><Button type="button" variant="secondary" size="sm" icon={RefreshCw} onClick={refresh}>{t("refresh")}</Button><ReportDownloadButtons kind="group-register" url={`/api/mis/customer/group-register?${exportParams}`} total={data?.meta.total ?? null} disabled={!data} /></>}>
    <DataTable scrollRequest={scrollRequest} virtualResetKey={`${asOn}:${range.fromDate}:${range.toDate}:${branch}:${group?.groupId ?? ""}:${perPage}:${reload}`} caption={t("title")} data={data?.items ?? []} columns={columns} getRowKey={(row) => String(row.groupId)} loading={loading} virtualized reportStyle onReachEnd={loadMore} onVisibleRowChange={(index) => setVisiblePage(Math.floor(index / perPage) + 1)}
      error={Boolean(error)} errorMessage={error} onRetry={() => setReload((value) => value + 1)} emptyTitle={t("empty")} emptyAction={<Button type="button" variant="secondary" size="sm" onClick={reset}>{tCommon("reset")}</Button>} minWidth="1250px" className="!border-0 !p-0 !shadow-none min-h-0"
    />
    </ReportResults>
  </div>;
}
