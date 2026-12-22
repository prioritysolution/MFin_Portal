"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  CheckCircle2,
  Gauge,
  RotateCw,
  Scale,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { FilterPanel } from "@/components/shared/FilterPanel";
import { ModulePageShell } from "@/components/shared/ModulePageShell";
import { Alert } from "@/components/ui/Alert";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { SelectField, TextField } from "@/components/ui/Form";
import { Modal } from "@/components/ui/Modal";
import { loanModulePage } from "@/features/loan/loan-screen.data";
import { fetchBranchList } from "@/features/master/branch/services/branch-client";
import { formatTimelineDate } from "../utils/loan-timeline";
import { fetchMember360 } from "@/features/onboarding/member-360/services/member-360-client";
import type { Member360 } from "@/features/onboarding/member-360/types/member-360.types";
import {
  fetchLoanApplicationDetail,
  fetchLoanApplicationBatch,
  fetchLoanApplications,
  fetchLoanEligibility,
  isLosClientError,
} from "../services/los-client";
import type {
  LoanApplicationDetail,
  LoanApplicationRow,
  LoanEligibilityResult,
} from "../types/los.types";
import {
  classifyEligibilityCheckOutcome,
  computeTotalObligations,
  isBureauAvailable,
  isScoreAvailable,
  summarizeEligibilityChecks,
} from "../utils/credit-assessment";
import { householdKeys } from "../applications/utils/loan-household";
import { useCreditRecommendation } from "../utils/use-credit-recommendation";

const CreditRecommendationPanel = dynamic(() => import("./CreditRecommendationPanel").then((module) => module.CreditRecommendationPanel), { ssr: false });

export function LosCreditAssessmentView({ actorId = null, isHead = false }: { actorId?: number | null; isHead?: boolean }) {
  const t = useTranslations("loanModule.screens.creditAssessment");
  const tBureau = useTranslations("creditBureauReport");
  const tRecommendation = useTranslations("loanModule.screens.creditAssessment.recommendation");
  const tTimeline = useTranslations("loanTimeline");
  const tFinance = useTranslations("financeApproval");
  const tHousehold = useTranslations("los.applications.workspace.householdContract");
  const tModule = useTranslations("loanModule");
  const tCommon = useTranslations("common");
  const format = useFormatter();

  const [rows, setRows] = useState<LoanApplicationRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [branchId, setBranchId] = useState("");
  const [branches, setBranches] = useState<{ value: string; label: string }[]>([]);
  const [listVersion, setListVersion] = useState(0);

  // Modal & batch member selection state
  const [assessingApp, setAssessingApp] = useState<LoanApplicationRow | null>(null);
  const [selectedAppId, setSelectedAppId] = useState<number | null>(null);
  const [batchSiblings, setBatchSiblings] = useState<Array<{ application_id: number; application_no: string; member_name: string; member_ref_code: string | null; appl_amount: number }>>([]);
  const [appDetail, setAppDetail] = useState<LoanApplicationDetail | null>(null);
  const [eligibility, setEligibility] = useState<LoanEligibilityResult | null>(null);
  const [member360, setMember360] = useState<Member360 | null>(null);
  const [memberFilter, setMemberFilter] = useState("");
  const [loadingAssessment, setLoadingAssessment] = useState(false);
  const [assessmentError, setAssessmentError] = useState<string | null>(null);
  const reportAbortRef = useRef<AbortController | null>(null);
  const recommendation = useCreditRecommendation(actorId);

  const pageMeta = useMemo(
    () =>
      loanModulePage(
        "/los/credit-assessment",
        "loanModule.screens.creditAssessment",
      ),
    [],
  );

  const load = useCallback(async (signal: AbortSignal) => {
    setLoading(true);
    setLoadError(null);
    try {
      const result = await fetchLoanApplications({
        page,
        per_page: pageSize,
        keyword: appliedSearch || undefined,
        stage: "assessment",
        branch_id: branchId ? Number(branchId) : undefined,
      }, signal);
      if (signal.aborted) return;
      const lastPage = Math.max(1, result.meta?.last_page ?? 1);
      if (page > lastPage) {
        setPage(lastPage);
        return;
      }
      const items = Array.isArray(result?.items) ? result.items : [];
      setRows(items);
      setTotal(result?.meta?.total ?? items.length);
    } catch (err: unknown) {
      if (signal.aborted) return;
      setLoadError(
        isLosClientError(err)
          ? err.message
          : err instanceof Error
            ? err.message
            : tModule("loadError"),
      );
      setRows([]);
      setTotal(0);
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [appliedSearch, branchId, page, pageSize, tModule]);

  useEffect(() => {
    if (!isHead) return;
    const controller = new AbortController();
    fetchBranchList({ page: 1, perPage: 100, isActive: 1 }, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setBranches(result.items.map((branch) => ({ value: String(branch.branchId), label: branch.branchName })));
      }).catch(() => {});
    return () => controller.abort();
  }, [isHead]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setPage(1);
      setAppliedSearch(search.trim());
    }, 350);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void load(controller.signal);
    }, 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [listVersion, load]);

  const money = useCallback(
    (val: number | null | undefined) => {
      if (val == null) return "—";
      return format.number(val, { style: "currency", currency: "INR" });
    },
    [format],
  );

  const loadReportForApplication = useCallback(
    async (targetAppId: number, fallbackRefCode?: string | null) => {
      reportAbortRef.current?.abort();
      const controller = new AbortController();
      reportAbortRef.current = controller;

      setLoadingAssessment(true);
      setAssessmentError(null);
      setEligibility(null);
      setAppDetail(null);
      setMember360(null);
      setMemberFilter("");

      try {
        const [detailRes, eligRes] = await Promise.all([
          fetchLoanApplicationDetail(targetAppId, controller.signal).catch(() => null),
          fetchLoanEligibility(targetAppId, controller.signal),
        ]);
        if (controller.signal.aborted) return;

        setAppDetail(detailRes);
        setEligibility(eligRes);

        const refCode = detailRes?.member_ref_code ?? fallbackRefCode;
        if (refCode) {
          const m360 = await fetchMember360(refCode, 0, controller.signal).catch(() => null);
          if (!controller.signal.aborted) setMember360(m360);
        }
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        setAssessmentError(
          isLosClientError(err)
            ? err.message
            : err instanceof Error
              ? err.message
              : t("loadAssessmentError"),
        );
      } finally {
        if (!controller.signal.aborted) setLoadingAssessment(false);
      }
    },
    [t],
  );

  useEffect(() => {
    return () => reportAbortRef.current?.abort();
  }, []);

  const savedRecommendation = selectedAppId ? recommendation.get(selectedAppId) : null;
  const recommendationRevision = savedRecommendation?.revision ?? 0;
  const recommendationSaved = savedRecommendation?.phase === "saved";
  useEffect(() => {
    if (!selectedAppId || !recommendationRevision || !assessingApp) return;
    const timer = setTimeout(() => void loadReportForApplication(selectedAppId), 0);
    return () => clearTimeout(timer);
  }, [selectedAppId, recommendationRevision, assessingApp, loadReportForApplication]);

  useEffect(() => {
    if (!recommendationSaved || !recommendationRevision) return;
    const timer = setTimeout(() => setListVersion((version) => version + 1), 0);
    return () => clearTimeout(timer);
  }, [recommendationSaved, recommendationRevision]);

  const handleOpenAssessment = async (app: LoanApplicationRow) => {
    setAssessingApp(app);
    setSelectedAppId(app.application_id);
    setBatchSiblings([]);

    if (app.batch_id && app.group_id) {
      fetchLoanApplicationBatch({ batch_id: app.batch_id })
        .then((res) => {
          if (res.group_id !== app.group_id || res.batch_id !== app.batch_id) return;
          if (res.applications.length > 1) setBatchSiblings(res.applications.map((item) => ({ application_id: item.application_id, application_no: item.application_no ?? String(item.application_id), member_name: item.member_name ?? "", member_ref_code: null, appl_amount: item.appl_amount })));
        })
        .catch(() => setBatchSiblings([]));
    }

    await loadReportForApplication(app.application_id, app.member_ref_code);
  };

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
        id: "borrower",
        header: t("columns.borrower"),
        cell: (row) => (
          <div>
            <span className="block font-semibold text-foreground">
              {row.member_name}
            </span>
            <span className="text-[11px] text-muted">
              {row.member_ref_code} · {row.cust_type}
            </span>
          </div>
        ),
      },
      {
        id: "scheme",
        header: t("labels.scheme"),
        cell: (row) => (
          <div>
            <span className="block font-medium text-foreground">
              {row.scheme_name}
            </span>
            <span className="text-[11px] text-muted">{row.branch_name}</span>
          </div>
        ),
      },
      {
        id: "appl_amount",
        header: t("columns.requested"),
        align: "end",
        cell: (row) => (
          <div className="text-end">
            <span className="block font-bold text-foreground">
              {money(row.appl_amount)}
            </span>
            <span className="text-[11px] text-muted">
              {row.appl_tenure} {row.repay_duration || ""}
            </span>
          </div>
        ),
      },
      {
        id: "purpose",
        header: t("columns.purpose"),
        cell: (row) => (
          <span className="text-foreground">
            {row.purpose || row.member_purposes || "—"}
          </span>
        ),
      },
      {
        id: "recommendation",
        header: t("columns.recommendation"),
        cell: (row) => {
          const code = row.recommendation_cd;
          const label = code === "approve" || code === "conditional" || code === "revision" || code === "reject" ? tRecommendation(code) : tRecommendation("empty");
          const tone = code === "approve" ? "success" : code === "reject" ? "danger" : code ? "warning" : "neutral";
          return <div className="space-y-1">
            <Badge tone={tone}>{label}</Badge>
            {row.assessment_ref || row.assessed_at ? <p className="text-xs text-muted">
              {[row.assessment_ref, formatTimelineDate(row.assessed_at)].filter(Boolean).join(" · ")}
            </p> : null}
          </div>;
        },
      },
      {
        id: "workflow",
        header: tTimeline("workflow"),
        cell: (row) => <div>
          <p>{row.stage === "approval" ? tTimeline("committeePending") : row.stage?.replaceAll("_", " ") || "—"}</p>
          {row.current_owner ? <p className="text-xs text-muted">{row.current_owner}</p> : null}
        </div>,
      },
    ],
    [money, t, tRecommendation, tTimeline],
  );

  const activeSubject = appDetail ?? assessingApp;
  const checkMemberOptions = useMemo(() => {
    if (!eligibility?.checks?.length) return [];
    const seen = new Map<string, string>();
    for (const c of eligibility.checks) {
      const id = String(c.member_id);
      if (!seen.has(id)) seen.set(id, c.member_name);
    }
    if (seen.size <= 1) return [];
    return [
      { value: "", label: t("allMembers") },
      ...Array.from(seen.entries()).map(([value, label]) => ({ value, label })),
    ];
  }, [eligibility, t]);

  const filteredChecks = useMemo(() => {
    if (!eligibility?.checks) return [];
    if (!memberFilter) return eligibility.checks;
    return eligibility.checks.filter((c) => String(c.member_id) === memberFilter);
  }, [eligibility, memberFilter]);

  const checkSummary = useMemo(
    () => summarizeEligibilityChecks(filteredChecks),
    [filteredChecks],
  );

  const latestInspection =
    appDetail?.inspections && appDetail.inspections.length > 0
      ? appDetail.inspections[appDetail.inspections.length - 1]
      : null;

  const totalObligations = eligibility ? computeTotalObligations(eligibility) : null;
  const scoreAvailable = eligibility ? isScoreAvailable(eligibility) : false;
  const bureauAvailable = eligibility ? isBureauAvailable(eligibility) : false;

  const derivedExpense = useMemo(() => {
    if (appDetail?.household?.monthly_expenses != null) {
      return appDetail.household.monthly_expenses;
    }
    const memberRows = appDetail?.members ?? [];
    if (memberRows.length > 0 && memberRows.every((m) => m.monthly_expense != null)) {
      return memberRows.reduce((acc, m) => acc + Number(m.monthly_expense ?? 0), 0);
    }
    return null;
  }, [appDetail]);

  const incomeBasisLabel = useMemo(() => {
    const raw = eligibility?.income_basis?.trim();
    if (!raw) return t("labels.incomeBasisMember");
    if (raw === "household_monthly_income") return t("labels.incomeBasisHousehold");
    if (raw === "member_monthly_income") return t("labels.incomeBasisMember");
    if (raw === "bulk_member_monthly_income") return t("labels.incomeBasisBulkMember");
    return raw;
  }, [eligibility?.income_basis, t]);

  const disposableIncome = useMemo(() => {
    if (
      eligibility?.monthly_income == null ||
      derivedExpense == null ||
      totalObligations == null
    ) {
      return null;
    }
    return eligibility.monthly_income - derivedExpense - totalObligations;
  }, [derivedExpense, eligibility, totalObligations]);

  return (
    <ModulePageShell page={pageMeta}>
      <FilterPanel
        onReset={() => {
          setSearch("");
          setAppliedSearch("");
          setBranchId("");
          setPage(1);
        }}
      >
        <div className="min-w-[12rem] sm:max-w-[18rem]">
          <TextField
            label={tModule("search")}
            value={search}
            placeholder={tModule("searchPlaceholder")}
            onChange={setSearch}
          />
        </div>
        {isHead ? <SelectField label={tFinance("branch")} options={branches} value={branchId} placeholder={tFinance("allBranches")} clearable
          onChange={(value) => { setBranchId(value); setPage(1); }} /> : null}
      </FilterPanel>

      <DataTable
        title={t("title")}
        description={t("description")}
        actions={
          <Button
            type="button"
            variant="secondary"
            icon={RotateCw}
            onClick={() => setListVersion((version) => version + 1)}
          >
            {tCommon("retry")}
          </Button>
        }
        data={rows}
        columns={columns}
        getRowKey={(row) => String(row.application_id)}
        loading={loading}
        error={loadError != null}
        errorMessage={loadError ?? undefined}
        onRetry={() => setListVersion((version) => version + 1)}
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
              icon={Scale}
              onClick={() => void handleOpenAssessment(row)}
            >
              {t("assessEligibility")}
            </Button>
          ),
        }}
      />

      {/* INTERNAL CREDIT ASSESSMENT REPORT MODAL */}
      <Modal
        open={assessingApp != null}
        title={t("modalTitle", { appNo: activeSubject?.application_no ?? "" })}
        subtitle={t("modalSubtitle", {
          borrower: activeSubject?.member_name ?? "",
          amount: money(activeSubject?.appl_amount),
        })}
        size="xl"
        onClose={() => {
          reportAbortRef.current?.abort();
          setAssessingApp(null);
        }}
        footer={
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => {
                reportAbortRef.current?.abort();
                setAssessingApp(null);
              }}
            >
              {tCommon("close")}
            </Button>
          </div>
        }
      >
        <div className="space-y-5 text-xs">
          <Alert tone="info">{t("internalReportBanner")}</Alert>

          {batchSiblings.length > 1 ? (
            <div className="max-w-sm">
              <SelectField
                label={t("batchMemberSelect")}
                value={selectedAppId != null ? String(selectedAppId) : ""}
                options={batchSiblings.map((sib) => ({
                  value: String(sib.application_id),
                  label: `${sib.application_no} — ${sib.member_name} (${money(sib.appl_amount)})`,
                }))}
                onChange={(val) => {
                  const id = Number(val);
                  if (id > 0) {
                    setSelectedAppId(id);
                    const match = batchSiblings.find((s) => s.application_id === id);
                    void loadReportForApplication(id, match?.member_ref_code);
                  }
                }}
              />
            </div>
          ) : null}

          {assessmentError ? <Alert tone="error">{assessmentError}</Alert> : null}

          {loadingAssessment ? (
            <div className="flex h-56 items-center justify-center">
              <div className="h-8 w-8 animate-spin rounded-full border-4 border-teal-600 border-t-transparent" />
            </div>
          ) : !eligibility ? (
            <div className="py-10 text-center text-xs text-muted">
              {t("loadAssessmentError")}
            </div>
          ) : (
            <div className="space-y-5">
              {/* 1. Borrower & Application Summary */}
              <section className="rounded-xl border border-border bg-surface p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t("sections.overview")}
                </h3>
                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div>
                    <dt className="text-muted">{t("labels.borrower")}</dt>
                    <dd className="font-semibold text-foreground">
                      {activeSubject?.member_name ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t("labels.refCode")}</dt>
                    <dd className="font-mono text-foreground">
                      {activeSubject?.member_ref_code ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t("labels.appType")}</dt>
                    <dd className="text-foreground">
                      {activeSubject?.cust_type ?? "—"}
                      {activeSubject?.batch_id ? ` · Batch #${activeSubject.batch_id}` : ""}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t("labels.branchFo")}</dt>
                    <dd className="text-foreground">
                      {[activeSubject?.branch_name, activeSubject?.fo_name]
                        .filter(Boolean)
                        .join(" / ") || "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t("labels.scheme")}</dt>
                    <dd className="font-medium text-foreground">
                      {activeSubject?.scheme_name ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t("labels.purpose")}</dt>
                    <dd className="text-foreground">
                      {activeSubject?.purpose ?? activeSubject?.member_purposes ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t("labels.loanCycle")}</dt>
                    <dd className="font-mono font-semibold text-foreground">
                      {eligibility.loan_cycle ?? activeSubject?.loan_cycle ?? "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t("labels.appliedAmount")}</dt>
                    <dd className="font-bold text-foreground">
                      {money(activeSubject?.appl_amount)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t("labels.tenureFreq")}</dt>
                    <dd className="text-foreground">
                      {activeSubject?.appl_tenure != null
                        ? `${activeSubject.appl_tenure} ${activeSubject.repay_duration || ""}`
                        : "—"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">{t("labels.roi")}</dt>
                    <dd className="font-semibold text-foreground">
                      {eligibility.interest_rate != null
                        ? `${eligibility.interest_rate}%`
                        : t("unavailable")}
                    </dd>
                  </div>
                </dl>
              </section>

              {/* 2. Existing Loan & Credit Exposure */}
              <section className="rounded-xl border border-border bg-surface p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t("sections.creditExposure")}
                </h3>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  <div className="rounded-lg border border-border bg-surface-muted/40 p-2.5">
                    <span className="text-[11px] text-muted">{t("labels.activeLoans")}</span>
                    <p className="mt-0.5 text-base font-bold text-foreground">
                      {eligibility.active_loan_count ?? "—"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-surface-muted/40 p-2.5">
                    <span className="text-[11px] text-muted">{t("labels.closedLoans")}</span>
                    <p className="mt-0.5 text-base font-bold text-foreground">
                      {eligibility.closed_loan_count ?? "—"}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-surface-muted/40 p-2.5">
                    <span className="text-[11px] text-muted">{t("labels.outstandingPrincipal")}</span>
                    <p className="mt-0.5 text-base font-bold text-foreground">
                      {money(eligibility.outstanding_principal)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-surface-muted/40 p-2.5">
                    <span className="text-[11px] text-muted">{t("labels.overdueAmount")}</span>
                    <p className="mt-0.5 text-base font-bold text-foreground">
                      {money(eligibility.overdue_amount)}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-surface-muted/40 p-2.5">
                    <span className="text-[11px] text-muted">{t("labels.maxDpd")}</span>
                    <p className="mt-0.5 text-base font-bold text-foreground">
                      {eligibility.max_dpd != null ? String(eligibility.max_dpd) : "—"}
                    </p>
                  </div>
                </div>
              </section>

              {/* 3 & 4. Household / Income Capacity & FOIR */}
              <div className="grid gap-4 lg:grid-cols-12">
                <section className="rounded-xl border border-border bg-surface p-4 space-y-3 lg:col-span-7">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    {t("sections.householdIncome")}
                  </h3>
                  <dl className="grid grid-cols-2 gap-3">
                    <div>
                      <dt className="text-muted">{t("labels.monthlyIncome")}</dt>
                      <dd className="font-bold text-foreground">
                        {eligibility.monthly_income != null
                          ? money(eligibility.monthly_income)
                          : t("unavailable")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("labels.incomeBasis")}</dt>
                      <dd className="font-medium text-foreground">
                        {incomeBasisLabel}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("labels.monthlyExpenses")}</dt>
                      <dd className="font-medium text-foreground">
                        {derivedExpense != null ? money(derivedExpense) : t("unavailable")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("labels.internalDebt")}</dt>
                      <dd className="font-medium text-foreground">
                        {money(eligibility.internal_monthly_debt)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("labels.externalDebt")}</dt>
                      <dd className="font-medium text-foreground">
                        {money(eligibility.external_monthly_debt)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("labels.existingObligation")}</dt>
                      <dd className="font-semibold text-foreground">
                        {money(eligibility.existing_obligation)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("labels.proposedInstallment")}</dt>
                      <dd className="font-semibold text-foreground">
                        {money(eligibility.proposed_monthly_installment)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("labels.totalObligations")}</dt>
                      <dd className="font-bold text-foreground">
                        {totalObligations != null ? money(totalObligations) : t("unavailable")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("labels.disposableIncome")}</dt>
                      <dd className="font-semibold text-foreground">
                        {disposableIncome != null ? money(disposableIncome) : t("unavailable")}
                      </dd>
                    </div>
                  </dl>
                  <Alert tone={appDetail?.household ? "info" : "warning"}>{appDetail?.household === undefined ? tHousehold("unavailable") : appDetail.household === null ? tHousehold("notSaved") : tHousehold("saved")}</Alert>
                  {appDetail?.household ? (
                    <dl className="grid grid-cols-2 gap-2 border-t border-border pt-2.5 text-xs sm:grid-cols-3">
                      {appDetail.household.total_monthly_income != null ? (
                        <div>
                          <dt className="text-muted">{tHousehold("total_monthly_income")}</dt>
                          <dd className="font-semibold text-foreground">{money(appDetail.household.total_monthly_income)}</dd>
                        </div>
                      ) : null}
                      {householdKeys.map((key) => {
                        const val = appDetail.household?.[key];
                        const isCount = key === "family_member" || key === "earning_member";
                        return (
                          <div key={key}>
                            <dt className="text-muted">{tHousehold(key)}</dt>
                            <dd className="font-medium text-foreground">
                              {val == null ? "—" : isCount ? String(val) : money(val)}
                            </dd>
                          </div>
                        );
                      })}
                    </dl>
                  ) : null}
                </section>

                <section className="rounded-xl border border-border bg-surface p-4 space-y-3 lg:col-span-5">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-foreground">
                    <Gauge className="h-4 w-4 text-teal-600" />
                    {t("sections.foirRatio")}
                  </h3>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-lg border border-border bg-surface-muted/40 p-3">
                      <span className="text-[11px] text-muted">{t("labels.foirPercent")}</span>
                      <p className="mt-1 text-2xl font-black text-foreground">
                        {eligibility.foir_percent != null
                          ? `${eligibility.foir_percent.toFixed(2)}%`
                          : t("unavailable")}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border bg-surface-muted/40 p-3">
                      <span className="text-[11px] text-muted">{t("labels.maxEligibleAmount")}</span>
                      <p className="mt-1 text-base font-bold text-foreground">
                        {eligibility.max_eligible_amount != null
                          ? money(eligibility.max_eligible_amount)
                          : t("unavailable")}
                      </p>
                    </div>
                    <div>
                      <span className="text-muted">{t("labels.proposedInstallment")}</span>
                      <p className="font-semibold text-foreground">
                        {money(eligibility.proposed_monthly_installment)}
                      </p>
                    </div>
                    <div>
                      <span className="text-muted">{t("labels.existingObligation")}</span>
                      <p className="font-semibold text-foreground">
                        {money(eligibility.existing_obligation)}
                      </p>
                    </div>
                  </div>
                </section>
              </div>

              {/* 5. Previous Loan Performance */}
              <section className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t("sections.previousLoans")}
                </h3>
                {member360?.loans && member360.loans.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-start text-xs">
                      <thead className="border-b border-border text-muted">
                        <tr>
                          <th className="py-1.5 pe-3 text-start">{t("labels.scheme")}</th>
                          <th className="py-1.5 pe-3 text-end">{t("labels.disbursed")}</th>
                          <th className="py-1.5 pe-3 text-end">{t("labels.outstanding")}</th>
                          <th className="py-1.5 pe-3 text-end">{t("labels.maxDpd")}</th>
                          <th className="py-1.5 text-end">{t("labels.status")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {member360.loans.map((loan) => (
                          <tr key={loan.loanAccountId}>
                            <td className="py-1.5 pe-3 font-medium text-foreground">
                              {loan.loanAccountNo} · {loan.schemeName}
                            </td>
                            <td className="py-1.5 pe-3 text-end">{money(loan.disbursedAmount)}</td>
                            <td className="py-1.5 pe-3 text-end font-semibold">{money(loan.outstanding)}</td>
                            <td className="py-1.5 pe-3 text-end font-mono">{loan.overdueDays ?? 0}</td>
                            <td className="py-1.5 text-end">{loan.statusDesc}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-muted">{t("labels.noPreviousLoans")}</p>
                )}
              </section>

              {/* 6. Eligibility Rule Evaluation Table */}
              <section className="rounded-xl border border-border bg-surface p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    {t("sections.eligibilityTable")}
                  </h3>
                  {checkMemberOptions.length > 0 ? (
                    <div className="min-w-[12rem]">
                      <SelectField
                        label={t("memberFilter")}
                        value={memberFilter}
                        options={checkMemberOptions}
                        onChange={setMemberFilter}
                      />
                    </div>
                  ) : null}
                </div>

                {checkSummary.notEvaluated > 0 || (eligibility.not_evaluated_count ?? 0) > 0 ? (
                  <Alert tone="warning">
                    {t("table.nullMandatoryNote", {
                      count: Math.max(checkSummary.notEvaluated, eligibility.not_evaluated_count ?? 0),
                    })}
                  </Alert>
                ) : null}

                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-start text-xs">
                    <thead className="bg-surface-muted text-muted">
                      <tr>
                        <th className="p-2.5 text-start">{t("table.member")}</th>
                        <th className="p-2.5 text-start">{t("table.parameter")}</th>
                        <th className="p-2.5 text-start">{t("table.rule")}</th>
                        <th className="p-2.5 text-start">{t("table.actual")}</th>
                        <th className="p-2.5 text-center">{t("table.mandatory")}</th>
                        <th className="p-2.5 text-center">{t("table.result")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredChecks.map((chk, idx) => {
                        const outcome = classifyEligibilityCheckOutcome(chk);
                        return (
                          <tr key={`${chk.member_id}-${chk.param_id}-${idx}`}>
                            <td className="p-2.5 font-medium text-foreground">{chk.member_name}</td>
                            <td className="p-2.5 font-semibold text-foreground">{chk.parameter_name}</td>
                            <td className="p-2.5 text-muted">{chk.rule}</td>
                            <td className="p-2.5 font-mono font-semibold text-foreground">
                              {chk.actual_value || t("unavailable")}
                            </td>
                            <td className="p-2.5 text-center">
                              <Badge tone={chk.is_mandatory ? "warning" : "neutral"}>
                                {chk.is_mandatory ? t("table.mandatoryBadge") : t("table.advisoryBadge")}
                              </Badge>
                            </td>
                            <td className="p-2.5 text-center">
                              {outcome === "passed" ? (
                                <Badge tone="success">{t("labels.passed")}</Badge>
                              ) : outcome === "failed" ? (
                                <Badge tone="danger">{t("labels.failed")}</Badge>
                              ) : (
                                <Badge tone="neutral">{t("labels.notEvaluated")}</Badge>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>

              {/* 7 & 8. Savings Linkage & Bureau / Internal Score */}
              <div className="grid gap-4 sm:grid-cols-2">
                <section className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    {t("sections.savingsLink")}
                  </h3>
                  <dl className="grid grid-cols-2 gap-2.5">
                    <div>
                      <dt className="text-muted">{t("labels.savingsRequired")}</dt>
                      <dd className="font-semibold text-foreground">
                        {eligibility.savings_linked_required == null
                          ? t("unavailable")
                          : eligibility.savings_linked_required
                            ? t("labels.yes")
                            : t("labels.no")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("labels.savingsPassed")}</dt>
                      <dd>
                        {eligibility.savings_link_passed == null ? (
                          <Badge tone="neutral">{t("unavailable")}</Badge>
                        ) : eligibility.savings_link_passed ? (
                          <Badge tone="success">{t("labels.passed")}</Badge>
                        ) : (
                          <Badge tone="danger">{t("labels.failed")}</Badge>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("labels.savingsBalance")}</dt>
                      <dd className="font-semibold text-foreground">
                        {money(eligibility.savings_balance)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("labels.requiredSavings")}</dt>
                      <dd className="font-semibold text-foreground">
                        {money(eligibility.required_savings)}
                      </dd>
                    </div>
                  </dl>
                </section>

                <section className="rounded-xl border border-border bg-surface p-4 space-y-2.5">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-foreground">
                    <ShieldAlert className="h-4 w-4 text-amber-600" />
                    {t("sections.bureauAndScore")}
                  </h3>
                  {eligibility.sanction_blocked_by_cibil === true ? (
                    <Alert tone="warning">{eligibility.cibil_blocker_reason || t("labels.bureauUnavailable")}</Alert>
                  ) : null}
                  <div className="rounded-xl border border-border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold">{tBureau("title")}</h4>
                      <Badge tone="neutral">{tBureau("unavailable")}</Badge>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center gap-5">
                      <div className="relative h-20 w-36 shrink-0 overflow-hidden" role="img" aria-label={tBureau("scoreUnavailable")}>
                        <div className="absolute left-0 top-0 h-36 w-36 rounded-full border-[9px] border-border" />
                        <div className="absolute inset-x-0 bottom-0 text-center">
                          <p className="text-xl font-bold text-muted">—</p>
                          <p className="text-[11px] text-muted">{tBureau("score")}</p>
                        </div>
                      </div>
                      <div className="min-w-0 space-y-1 text-sm">
                        <p className="font-semibold">{tBureau("scoreUnavailable")}</p>
                        <p className="text-xs text-muted">{tBureau("reportUnavailable")}</p>
                      </div>
                    </div>
                  </div>
                  <dl className="space-y-2">
                    <div className="flex items-center justify-between">
                      <dt className="text-muted">{t("labels.chkCibilEnabled")}</dt>
                      <dd>
                        <Badge tone={eligibility.chk_cibil_enabled ? "warning" : "neutral"}>
                          {eligibility.chk_cibil_enabled == null
                            ? t("unavailable")
                            : eligibility.chk_cibil_enabled
                              ? t("labels.enabled")
                              : t("labels.disabled")}
                        </Badge>
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted">{t("labels.bureauStatus")}</dt>
                      <dd className="font-medium text-foreground">
                        {bureauAvailable
                          ? eligibility.bureau_verification_status
                          : t("labels.bureauUnavailable")}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-muted">{t("labels.internalScore")}</dt>
                      <dd className="font-semibold text-foreground">
                        {scoreAvailable ? (
                          <Badge tone="info">{eligibility.internal_score}</Badge>
                        ) : (
                          t("labels.scoreUnavailable")
                        )}
                      </dd>
                    </div>
                  </dl>
                </section>
              </div>

              {/* 9. Verdict & Field Recommendation */}
              <section className="rounded-xl border border-border bg-surface p-4 space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t("sections.recommendation")}
                </h3>
                <div
                  className={`flex items-start gap-3 rounded-xl border p-3.5 ${
                    eligibility.all_mandatory_passed
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100"
                      : "border-red-200 bg-red-50/70 text-red-900 dark:border-red-900 dark:bg-red-950/30 dark:text-red-100"
                  }`}
                >
                  {eligibility.all_mandatory_passed ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  ) : (
                    <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                  )}
                  <div className="space-y-1">
                    <p className="font-bold">
                      {eligibility.all_mandatory_passed
                        ? t("verdict.passedTitle")
                        : t("verdict.failedTitle")}
                    </p>
                    <p className="text-xs opacity-90">
                      {eligibility.all_mandatory_passed
                        ? t("verdict.passedDesc")
                        : t("verdict.failedDesc")}
                    </p>
                    {Array.isArray(eligibility.failure_reasons) &&
                    eligibility.failure_reasons.length > 0 ? (
                      <ul className="list-disc ps-4 text-xs">
                        {eligibility.failure_reasons.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                </div>

                {latestInspection ? (
                  <div className="grid grid-cols-1 gap-2 rounded-lg border border-border bg-surface-muted/40 p-3 sm:grid-cols-2">
                    <div>
                      <span className="text-muted">{t("labels.fieldRecommended")}</span>
                      <p className="font-bold text-foreground">
                        {money(latestInspection.recommended_amount)}
                      </p>
                    </div>
                    <div>
                      <span className="text-muted">{t("labels.fieldRemarks")}</span>
                      <p className="text-foreground">
                        {latestInspection.inspection_notes || "—"}
                      </p>
                    </div>
                  </div>
                ) : null}
              </section>
            </div>
          )}
          {selectedAppId != null && !loadingAssessment && appDetail?.application_id === selectedAppId ? <CreditRecommendationPanel applicationId={selectedAppId} appliedAmount={appDetail.appl_amount} controller={recommendation} /> : null}
        </div>
      </Modal>
    </ModulePageShell>
  );
}
