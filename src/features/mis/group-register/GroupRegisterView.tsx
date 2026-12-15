"use client";

import { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { PageHeader } from "@/components/shared/PageHeader";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { DateField, DateRangeField } from "@/components/ui/Form";
import { todayYmd } from "@/features/deposits/savings/deposit-account.rules";
import { BranchSelector } from "@/features/lookups";
import { bffGet, isBffClientError } from "@/lib/client";
import { formatDateDMY } from "@/lib/date-format";
import type { GroupRegisterResult, GroupRegisterRow } from "./group-register.types";

export function GroupRegisterView({ canPickBranch }: { canPickBranch: boolean }) {
  const t = useTranslations("groupRegister");
  const today = todayYmd();
  const [asOn, setAsOn] = useState(() => todayYmd());
  const [range, setRange] = useState({ fromDate: "", toDate: "" });
  const [branch, setBranch] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(50);
  const [data, setData] = useState<GroupRegisterResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    if (!asOn || asOn > today) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ as_on_date: asOn, page: String(page), per_page: String(perPage) });
    if (range.fromDate) params.set("from_date", range.fromDate);
    if (range.toDate) params.set("to_date", range.toDate);
    if (branch) params.set("branch_id", branch);
    setLoading(true); setError(""); setData(null);
    void bffGet<GroupRegisterResult>(`/api/mis/customer/group-register?${params}`, {
      signal: controller.signal, dedupeKey: `group-register:${params}`, scope: "auth", ttlMs: 0,
    }).then((result) => { if (!controller.signal.aborted) setData(result); })
      .catch((err: unknown) => { if (!controller.signal.aborted) setError(isBffClientError(err) ? err.message : t("loadError")); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [asOn, today, range.fromDate, range.toDate, branch, page, perPage, reload, t]);

  const columns = useMemo<DataTableColumn<GroupRegisterRow>[]>(() => [
    { id: "serial", header: t("serial"), cell: (_, index) => ((data?.meta.page ?? page) - 1) * (data?.meta.perPage ?? perPage) + index + 1 },
    { id: "group", header: t("group"), cell: (row) => <div><div className="font-semibold">{row.groupName || "—"}</div><div className="text-xs text-muted">{row.groupCode || "—"}</div></div> },
    { id: "reference", header: t("reference"), cell: (row) => row.referenceNo || "—" },
    { id: "formation", header: t("formationDate"), cell: (row) => formatDateDMY(row.formationDate) },
    { id: "members", header: t("members"), align: "end", cell: (row) => row.memberCount },
    { id: "address", header: t("address"), cell: (row) => row.address || "—" },
    { id: "officer", header: t("officer"), cell: (row) => row.officerName || "—" },
    { id: "meeting", header: t("meeting"), cell: (row) => [row.meetingDay, row.meetingTime].filter(Boolean).join(" · ") || "—" },
    { id: "status", header: t("status"), cell: (row) => row.status || (row.statusCode == null ? "—" : String(row.statusCode)) },
  ], [t, data?.meta.page, data?.meta.perPage, page, perPage]);

  return <div className="flex min-w-0 flex-col gap-4">
    <PageHeader title={t("title")} description={t("description")} />
    <Alert tone="info">{t("historyNote")}</Alert>
    <FilterPanel onReset={() => { setAsOn(today); setRange({ fromDate: "", toDate: "" }); setBranch(""); setPage(1); }}>
      <DateField label={t("asOn")} required value={asOn} max={today} onChange={(value) => { setAsOn(value || today); setPage(1); }} />
      <DateRangeField label={t("formationRange")} fromLabel={t("from")} toLabel={t("to")} className="sm:!min-w-60" value={range} onChange={(value) => { setRange(value); setPage(1); }} />
      {canPickBranch && <BranchSelector label={t("branch")} value={branch} allLabel={t("allBranches")} onChange={(value) => { setBranch(value); setPage(1); }} />}
    </FilterPanel>
    <DataTable title={t("title")} data={data?.items ?? []} columns={columns} getRowKey={(row) => String(row.groupId)} loading={loading}
      error={Boolean(error)} errorMessage={error} onRetry={() => setReload((value) => value + 1)} emptyTitle={t("empty")} minWidth="1250px"
      pagination={{ page, pageSize: perPage, total: data?.meta.total ?? 0, totalPages: data?.meta.lastPage, pageSizeOptions: [25, 50, 100, 200], onPageChange: setPage, onPageSizeChange: (value) => { setPerPage(value); setPage(1); } }}
      actions={<Button type="button" variant="secondary" icon={RefreshCw} onClick={() => setReload((value) => value + 1)}>{t("refresh")}</Button>} />
  </div>;
}
