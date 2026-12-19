"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { History } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModulePageShell } from "@/components/shared/ModulePageShell";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SelectField } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { loanModulePage } from "@/features/loan/loan-screen.data";
import { fetchMember360 } from "@/features/onboarding/member-360/services/member-360-client";
import type { Member360KycDocument } from "@/features/onboarding/member-360/types/member-360.types";
import { LoanLifecycleTimeline } from "./LoanLifecycleTimeline";
import {
  fetchLoanApplicationDetail,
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
  LoanApplicationDetail,
  LoanApplicationRow,
  LoanApplicationTimelineEvent,
} from "../types/los.types";

function stageTone(stage: string): BadgeTone {
  if (stage === "disbursed" || stage === "closed") return "success";
  if (stage === "sanctioned" || stage === "account_opened") return "info";
  if (
    stage === "approval" ||
    stage === "approval_pending" ||
    stage === "disbursement_pending" ||
    stage === "assessment" ||
    stage === "revision"
  ) {
    return "warning";
  }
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
  const format = useFormatter();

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

  const [trackingApp, setTrackingApp] = useState<LoanApplicationRow | null>(null);
  const [selectedBatchAppId, setSelectedBatchAppId] = useState<number | null>(null);
  const [batchSiblings, setBatchSiblings] = useState<LoanApplicationRow[]>([]);
  const [timelineDetail, setTimelineDetail] = useState<LoanApplicationDetail | null>(null);
  const [timelineEvents, setTimelineEvents] = useState<LoanApplicationTimelineEvent[]>([]);
  const [timelineKyc, setTimelineKyc] = useState<Member360KycDocument[]>([]);
  const [loadingTimeline, setLoadingTimeline] = useState(false);
  const modalAbortRef = useRef<AbortController | null>(null);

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
    const timer = setTimeout(() => {
      void load();
    }, 0);
    return () => clearTimeout(timer);
  }, [load]);

  useEffect(() => {
    return () => modalAbortRef.current?.abort();
  }, []);

  const money = useCallback(
    (val: number | null | undefined) => {
      if (val == null) return tApps("dash");
      return format.number(val, { style: "currency", currency: "INR" });
    },
    [format, tApps],
  );

  const loadMemberTimeline = useCallback(
    async (applicationId: number, fallbackRefCode?: string | null) => {
      modalAbortRef.current?.abort();
      const controller = new AbortController();
      modalAbortRef.current = controller;

      setLoadingTimeline(true);
      setTimelineDetail(null);
      setTimelineKyc([]);

      try {
        const [evts, detailRes] = await Promise.all([
          fetchLoanApplicationTimeline(applicationId, controller.signal),
          fetchLoanApplicationDetail(applicationId, controller.signal).catch(() => null),
        ]);
        if (controller.signal.aborted) return;
        setTimelineEvents(Array.isArray(evts) ? evts : []);
        setTimelineDetail(detailRes);

        const refCode = detailRes?.member_ref_code ?? fallbackRefCode;
        if (refCode) {
          const m360 = await fetchMember360(refCode, 0, controller.signal).catch(() => null);
          if (!controller.signal.aborted && m360?.kyc) {
            setTimelineKyc(m360.kyc);
          }
        }
      } catch {
        if (!controller.signal.aborted) setTimelineEvents([]);
      } finally {
        if (!controller.signal.aborted) setLoadingTimeline(false);
      }
    },
    [],
  );

  const handleOpenTimeline = async (app: LoanApplicationRow) => {
    setTrackingApp(app);
    setSelectedBatchAppId(app.application_id);
    setBatchSiblings([]);

    if (app.batch_id && app.group_id) {
      fetchLoanApplications({ group_id: app.group_id, per_page: 50 })
        .then((res) => {
          const sameBatch = res.items.filter(
            (item) => item.batch_id != null && item.batch_id === app.batch_id,
          );
          if (sameBatch.length > 1) setBatchSiblings(sameBatch);
        })
        .catch(() => setBatchSiblings([]));
    }

    await loadMemberTimeline(app.application_id, app.member_ref_code);
  };

  const stageLabel = useCallback(
    (stage: string) => {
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
    },
    [tApps],
  );

  const columns = useMemo<DataTableColumn<LoanApplicationRow>[]>(
    () => [
      {
        id: "application_no",
        header: t("columns.appNo"),
        cell: (row) => (
          <span className="block font-bold text-foreground">
            {row.application_no}
          </span>
        ),
      },
      {
        id: "member_name",
        header: t("columns.customer"),
        cell: (row) => (
          <div>
            <span className="block font-semibold text-foreground">
              {row.member_name}
            </span>
            <span className="text-[11px] text-muted">
              {row.member_ref_code}
              {row.batch_id ? ` · Batch #${row.batch_id}` : ""}
            </span>
          </div>
        ),
      },
      {
        id: "branch_name",
        header: t("columns.branch"),
        cell: (row) => (
          <div>
            <span className="block font-medium text-foreground">
              {row.branch_name}
            </span>
            <span className="text-[11px] text-muted">{row.scheme_name}</span>
          </div>
        ),
      },
      {
        id: "application_date",
        header: t("columns.date"),
        cell: (row) => (
          <span className="text-muted">{row.application_date}</span>
        ),
      },
      {
        id: "current_owner",
        header: t("columns.owner"),
        cell: (row) => (
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-2 rounded-full bg-teal-500" />
            <span className="font-medium text-foreground">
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
    [stageLabel, t],
  );

  const displayedApp = timelineDetail ?? trackingApp;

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
          number: displayedApp?.application_no ?? "",
        })}
        subtitle={t("timeline.subtitle", {
          borrower: displayedApp?.member_name ?? "",
          owner: displayedApp?.current_owner ?? "",
        })}
        size="xl"
        onClose={() => {
          modalAbortRef.current?.abort();
          setTrackingApp(null);
        }}
        footer={
          <div className="flex justify-end">
            <Button
              variant="secondary"
              onClick={() => {
                modalAbortRef.current?.abort();
                setTrackingApp(null);
              }}
            >
              {tCommon("close")}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {batchSiblings.length > 1 ? (
            <div className="space-y-2">
              <Alert tone="info">{t("timeline.batchNote")}</Alert>
              <div className="max-w-sm">
                <SelectField
                  label={t("timeline.batchMemberLabel")}
                  value={selectedBatchAppId != null ? String(selectedBatchAppId) : ""}
                  options={batchSiblings.map((sib) => ({
                    value: String(sib.application_id),
                    label: `${sib.application_no} — ${sib.member_name} (${money(sib.appl_amount)})`,
                  }))}
                  onChange={(val) => {
                    const id = Number(val);
                    if (id > 0) {
                      setSelectedBatchAppId(id);
                      const match = batchSiblings.find((s) => s.application_id === id);
                      void loadMemberTimeline(id, match?.member_ref_code);
                    }
                  }}
                />
              </div>
            </div>
          ) : null}

          <LoanLifecycleTimeline
            application={displayedApp}
            detail={timelineDetail}
            events={timelineEvents}
            kycDocs={timelineKyc}
            loading={loadingTimeline}
          />
        </div>
      </Modal>
    </ModulePageShell>
  );
}
