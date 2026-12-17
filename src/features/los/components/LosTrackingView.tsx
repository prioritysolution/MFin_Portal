"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { History } from "lucide-react";
import { useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModulePageShell } from "@/components/shared/ModulePageShell";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { loanModulePage } from "@/features/loan/loan-screen.data";
import { fetchMember360 } from "@/features/onboarding/member-360/services/member-360-client";
import type { Member360KycDocument } from "@/features/onboarding/member-360/types/member-360.types";
import { LoanLifecycleTimeline } from "./LoanLifecycleTimeline";
import {
  fetchLoanApplications,
  fetchLoanApplicationTimeline,
  isLosClientError,
} from "../services/los-client";
import {
  emptyLosApplicationFilters,
  LosApplicationsFilters,
  type LosApplicationFilterValues,
} from "./LosApplicationsFilters";
import type {
  LoanApplicationRow,
  LoanApplicationTimelineEvent,
} from "../types/los.types";

function stageTone(stage: string): BadgeTone {
  if (stage === "disbursed") return "success";
  if (stage === "sanctioned") return "info";
  if (stage === "approval" || stage === "assessment") return "warning";
  if (stage === "field_verification") return "violet";
  if (stage === "rejected") return "danger";
  return "neutral";
}

type LosTrackingViewProps = {
  isHead?: boolean;
  branchId?: number | null;
  branchName?: string;
};

export function LosTrackingView({
  isHead = false,
  branchId = null,
  branchName = "",
}: LosTrackingViewProps) {
  const t = useTranslations("loanModule.screens.tracking");
  const tApps = useTranslations("los.applications");
  const tModule = useTranslations("loanModule");
  const tCommon = useTranslations("common");
  const [rows, setRows] = useState<LoanApplicationRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [filters, setFilters] = useState<LosApplicationFilterValues>(
    emptyLosApplicationFilters,
  );
  const [applied, setApplied] = useState<LosApplicationFilterValues>(
    emptyLosApplicationFilters,
  );

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [trackingApp, setTrackingApp] = useState<LoanApplicationRow | null>(
    null,
  );
  const [timelineEvents, setTimelineEvents] = useState<
    LoanApplicationTimelineEvent[]
  >([]);
  const [timelineKyc, setTimelineKyc] = useState<Member360KycDocument[]>([]);
  const [loadingTimeline, setLoadingTimeline] = useState(false);

  const pageMeta = useMemo(
    () => loanModulePage("/los/tracking", "loanModule.screens.tracking"),
    [],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const resolvedBranchId = isHead
        ? applied.branchId
          ? Number(applied.branchId)
          : undefined
        : (branchId ?? undefined);

      const result = await fetchLoanApplications({
        page,
        per_page: pageSize,
        keyword: applied.search || undefined,
        stage: applied.stage || undefined,
        cust_type_cd: applied.custTypeCd
          ? Number(applied.custTypeCd)
          : undefined,
        scheme_id: applied.schemeId ? Number(applied.schemeId) : undefined,
        branch_id: resolvedBranchId,
        from_date: applied.fromDate || undefined,
        to_date: applied.toDate || undefined,
      });
      const items = Array.isArray(result?.items) ? result.items : [];
      setRows(items);
      setTotal(result?.meta?.total ?? items.length);
    } catch (err: unknown) {
      setLoadError(
        isLosClientError(err)
          ? err.message
          : err instanceof Error
            ? err.message
            : tModule("loadError"),
      );
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [applied, branchId, isHead, page, pageSize, tModule]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setApplied(filters);
    }, 350);
    return () => clearTimeout(timer);
  }, [filters]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleOpenTimeline = async (app: LoanApplicationRow) => {
    setTrackingApp(app);
    setLoadingTimeline(true);
    setTimelineKyc([]);
    try {
      const [evts, m360] = await Promise.all([
        fetchLoanApplicationTimeline(app.application_id),
        app.member_ref_code
          ? fetchMember360(app.member_ref_code).catch(() => null)
          : Promise.resolve(null),
      ]);
      setTimelineEvents(evts);
      if (m360?.kyc) setTimelineKyc(m360.kyc);
    } catch {
      setTimelineEvents([]);
    } finally {
      setLoadingTimeline(false);
    }
  };

  const stageLabel = (stage: string) => {
    const raw = stage?.trim().toLowerCase() ?? "";
    const known = [
      "draft",
      "assessment",
      "field_verification",
      "approval",
      "sanctioned",
      "disbursed",
      "rejected",
    ] as const;
    if (known.includes(raw as (typeof known)[number])) {
      return tApps(`statuses.${raw as (typeof known)[number]}`);
    }
    return raw.replaceAll("_", " ") || tApps("dash");
  };

  const columns = useMemo<DataTableColumn<LoanApplicationRow>[]>(
    () => [
      {
        id: "application_no",
        header: t("columns.appNo"),
        cell: (row) => (
          <span className="block font-bold text-slate-900">
            {row.application_no}
          </span>
        ),
      },
      {
        id: "member_name",
        header: t("columns.customer"),
        cell: (row) => (
          <div>
            <span className="block font-semibold text-slate-900">
              {row.member_name}
            </span>
            <span className="text-[11px] text-slate-500">
              {row.member_ref_code}
            </span>
          </div>
        ),
      },
      {
        id: "branch_name",
        header: t("columns.branch"),
        cell: (row) => (
          <div>
            <span className="block font-medium text-slate-800">
              {row.branch_name}
            </span>
            <span className="text-[11px] text-slate-500">{row.scheme_name}</span>
          </div>
        ),
      },
      {
        id: "application_date",
        header: t("columns.date"),
        cell: (row) => (
          <span className="text-slate-700">{row.application_date}</span>
        ),
      },
      {
        id: "current_owner",
        header: t("columns.owner"),
        cell: (row) => (
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-teal-500" />
            <span className="font-medium text-slate-800">
              {row.current_owner}
            </span>
          </div>
        ),
      },
      {
        id: "stage",
        header: t("columns.status"),
        cell: (row) => (
          <Badge tone={stageTone(row.stage)} caps>
            {stageLabel(row.stage)}
          </Badge>
        ),
      },
    ],
    [t, tApps],
  );

  return (
    <ModulePageShell page={pageMeta}>
      <LosApplicationsFilters
        values={filters}
        isHead={isHead}
        branchName={branchName}
        onChange={setFilters}
        onReset={() => {
          setFilters(emptyLosApplicationFilters);
          setApplied(emptyLosApplicationFilters);
          setPage(1);
        }}
      />

      <DataTable
        title={t("title")}
        description={t("description")}
        data={rows}
        columns={columns}
        getRowKey={(row) => String(row.application_id)}
        loading={loading}
        error={loadError != null}
        errorMessage={loadError ?? undefined}
        onRetry={() => void load()}
        emptyTitle={tModule("emptyTitle")}
        emptyMessage={tModule("emptyMessage")}
        minWidth="840px"
        pagination={{
          page,
          pageSize,
          total,
          pageSizeOptions: [20, 50, 100],
          onPageChange: setPage,
          onPageSizeChange: (size) => {
            setPageSize(size);
            setPage(1);
          },
        }}
        rowActions={{
          header: tModule("actions"),
          render: (row) => (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              icon={History}
              tooltip={t("actions.timeline")}
              onClick={() => void handleOpenTimeline(row)}
            >
              {t("actions.timeline")}
            </Button>
          ),
        }}
      />

      <Modal
        open={trackingApp != null}
        title={t("timeline.title", {
          number: trackingApp?.application_no ?? "",
        })}
        subtitle={t("timeline.subtitle", {
          borrower: trackingApp?.member_name ?? "",
          owner: trackingApp?.current_owner ?? "",
        })}
        size="xl"
        onClose={() => setTrackingApp(null)}
        footer={
          <div className="flex justify-end">
            <Button variant="secondary" onClick={() => setTrackingApp(null)}>
              {tCommon("close")}
            </Button>
          </div>
        }
      >
        <LoanLifecycleTimeline
          application={trackingApp}
          events={timelineEvents}
          kycDocs={timelineKyc}
          loading={loadingTimeline}
        />
      </Modal>
    </ModulePageShell>
  );
}
