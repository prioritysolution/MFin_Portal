"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  Camera,
  CheckCircle2,
  ClipboardList,
  Image as ImageIcon,
  MapPin,
  Plus,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
} from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { DataTable, type DataTableColumn } from "@/components/shared/DataTable";
import { ModulePageShell } from "@/components/shared/ModulePageShell";
import { Alert } from "@/components/ui/Alert";
import { Badge, type BadgeTone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { FormField, SelectField, TextField } from "@/components/ui/Form";
import { Textarea } from "@/components/ui/Textarea";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { loanModulePage } from "@/features/loan/loan-screen.data";
import { fetchApplOptions } from "@/features/master/appl-options";
import { fetchStaffList } from "@/features/master/staff/services/staff-client";
import { useBusinessDay } from "@/features/auth/hooks/useBusinessDay";
import { apiDateToIso } from "@/lib/date-format";
import {
  fetchLoanApplicationDetail,
  fetchLoanApplicationTimeline,
  fetchLoanEligibility,
  fetchLoanInspections,
  fetchLosGeneralSettingFlag,
  getLoanInspectionPhotoUrl,
  isLosClientError,
  saveLoanInspection,
} from "../services/los-client";
import { OPT_INSPECTION_RESULT } from "../los-application.constants";
import type {
  LoanApplicationDetail,
  LoanApplicationTimelineEvent,
  LoanEligibilityResult,
  LoanInspectionRow,
} from "../types/los.types";
import {
  areAllChecklistItemsVerified,
  buildInspectionFormData,
  checklistFromInspection,
  emptyInspectionChecklist,
  extractInspectionFieldErrors,
  INSPECTION_CHECKLIST_FIELDS,
  INSPECTION_PHOTO_ACCEPT,
  type FieldVerificationDraft,
  type InspectionChecklistState,
  validateFieldVerificationDraft,
  validateInspectionPhotoFile,
} from "../utils/field-verification";
import {
  emptyLosFieldVerificationFilters,
  LosFieldVerificationFilters,
  type LosFieldVerificationFilterValues,
} from "./LosFieldVerificationFilters";

function resultTone(cd: number | null | undefined): BadgeTone {
  if (cd === 1) return "success";
  if (cd === 2) return "danger";
  if (cd === 3) return "warning";
  return "neutral";
}

type LosFieldVerificationViewProps = {
  isHead?: boolean;
  branchId?: number | null;
  branchName?: string;
};

export function LosFieldVerificationView({
  isHead = false,
  branchId = null,
  branchName = "",
}: LosFieldVerificationViewProps) {
  const t = useTranslations("loanModule.screens.fieldVerification");
  const tCommon = useTranslations("common");
  const format = useFormatter();

  const checklistGroupId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [rows, setRows] = useState<LoanInspectionRow[]>([]);
  const [total, setTotal] = useState(0);
  const [pendingTotal, setPendingTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [filters, setFilters] = useState<LosFieldVerificationFilterValues>(
    emptyLosFieldVerificationFilters,
  );
  const [applied, setApplied] = useState<LosFieldVerificationFilterValues>(
    emptyLosFieldVerificationFilters,
  );
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Two-column workspace state
  const [workspaceOpen, setWorkspaceOpen] = useState(false);
  const [editingInspectionId, setEditingInspectionId] = useState<number | null>(null);
  const [pendingApps, setPendingApps] = useState<LoanInspectionRow[]>([]);
  const [loadingPendingApps, setLoadingPendingApps] = useState(false);
  const [inspectAppId, setInspectAppId] = useState("");
  const [customerId, setCustomerId] = useState<number | null>(null);

  const { businessDate } = useBusinessDay();
  const [inspectionDate, setInspectionDate] = useState(businessDate);
  const [scheduleVisitDate, setScheduleVisitDate] = useState("");
  const prevBusinessDateRef = useRef(businessDate);

  useEffect(() => {
    const prev = prevBusinessDateRef.current;
    if (prev === businessDate) return;
    prevBusinessDateRef.current = businessDate;
    setInspectionDate((current) => (current === prev ? businessDate : current));
  }, [businessDate]);

  const [foId, setFoId] = useState("");
  const [checklist, setChecklist] = useState<InspectionChecklistState>(
    emptyInspectionChecklist,
  );
  const [recommendedAmount, setRecommendedAmount] = useState("");
  const [inspectionResultCd, setInspectionResultCd] = useState("1");
  const [inspectionNotes, setInspectionNotes] = useState("");
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [gpsStatusMsg, setGpsStatusMsg] = useState<string | null>(null);

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [hasExistingPhoto, setHasExistingPhoto] = useState(false);
  const [existingPhotoCleared, setExistingPhotoCleared] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [gpsSetting, setGpsSetting] = useState<"enabled" | "disabled" | "unknown">("unknown");
  const [appDetail, setAppDetail] = useState<LoanApplicationDetail | null>(null);
  const [appEligibility, setAppEligibility] = useState<LoanEligibilityResult | null>(null);
  const [appTimeline, setAppTimeline] = useState<LoanApplicationTimelineEvent[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(false);

  const [staffOptions, setStaffOptions] = useState<{ value: string; label: string }[]>([]);
  const [resultOptions, setResultOptions] = useState<{ value: string; label: string }[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useToastText();
  const [toastMessage, setToastMessage] = useToastText();
  const submitLockRef = useRef(false);

  const pageMeta = useMemo(
    () =>
      loanModulePage(
        "/los/field-verification",
        "loanModule.screens.fieldVerification",
      ),
    [],
  );

  // Revoke previous object URL cleanly whenever preview changes or on unmount
  useEffect(() => {
    return () => {
      if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
    };
  }, [photoPreviewUrl]);

  useEffect(() => {
    const controller = new AbortController();
    fetchStaffList({ page: 1, perPage: 200, status: 1 })
      .then((res) => {
        if (!controller.signal.aborted) {
          setStaffOptions(
            res.items.map((s) => ({
              value: String(s.staffId),
              label: s.employeeCode
                ? `${s.fullName} (${s.employeeCode})`
                : s.fullName,
            })),
          );
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setStaffOptions([]);
      });

    fetchApplOptions(OPT_INSPECTION_RESULT)
      .then((opts) => {
        if (!controller.signal.aborted) {
          setResultOptions(
            opts.map((o) => ({
              value: String(o.optCode),
              label: o.optDescription,
            })),
          );
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setResultOptions([]);
      });

    fetchLosGeneralSettingFlag("FieldGPS", controller.signal)
      .then((flag) => {
        if (!controller.signal.aborted) setGpsSetting(flag);
      })
      .catch(() => {
        if (!controller.signal.aborted) setGpsSetting("unknown");
      });

    return () => controller.abort();
  }, []);

  const money = useCallback(
    (val: number | null | undefined) => {
      if (val == null) return t("dash");
      return format.number(val, { style: "currency", currency: "INR" });
    },
    [format, t],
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

      const pendingOnly = applied.status === "pending";

      const [result, pendingSnap] = await Promise.all([
        fetchLoanInspections({
          page,
          per_page: pageSize,
          pending_only: pendingOnly || undefined,
          branch_id: resolvedBranchId,
          fo_id: applied.foId ? Number(applied.foId) : undefined,
          inspection_result_cd:
            !pendingOnly && applied.resultCd
              ? Number(applied.resultCd)
              : undefined,
          from_date: applied.fromDate || undefined,
          to_date: applied.toDate || undefined,
          keyword: applied.search || undefined,
        }),
        pendingOnly
          ? Promise.resolve(null)
          : fetchLoanInspections({
              page: 1,
              per_page: 1,
              pending_only: true,
              branch_id: resolvedBranchId,
            }).catch(() => null),
      ]);

      const items = Array.isArray(result?.items) ? result.items : [];
      setRows(items);
      setTotal(result?.total ?? items.length);
      if (pendingOnly) {
        setPendingTotal(result?.total ?? items.length);
      } else if (pendingSnap) {
        setPendingTotal(pendingSnap.total ?? 0);
      }
    } catch (err: unknown) {
      setLoadError(
        isLosClientError(err)
          ? err.message
          : err instanceof Error
            ? err.message
            : t("errors.loadFailed"),
      );
      setRows([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  }, [applied, branchId, isHead, page, pageSize, t]);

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

  const loadApplicationOverview = useCallback(
    async (applicationId: number, signal?: AbortSignal) => {
      if (!applicationId || applicationId <= 0) {
        setAppDetail(null);
        setAppEligibility(null);
        setAppTimeline([]);
        return;
      }
      setLoadingOverview(true);
      try {
        const [detail, elig, timeline] = await Promise.all([
          fetchLoanApplicationDetail(applicationId, signal),
          fetchLoanEligibility(applicationId, signal).catch(() => null),
          fetchLoanApplicationTimeline(applicationId, signal).catch(() => []),
        ]);
        if (signal?.aborted) return;
        setAppDetail(detail);
        setAppEligibility(elig);
        setAppTimeline(Array.isArray(timeline) ? timeline : []);
        setCustomerId(detail.cust_id_primary ?? null);
      } catch {
        if (!signal?.aborted) {
          setAppDetail(null);
          setAppEligibility(null);
          setAppTimeline([]);
        }
      } finally {
        if (!signal?.aborted) setLoadingOverview(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!workspaceOpen) return;
    const appId = Number(inspectAppId);
    if (!appId || appId <= 0) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void loadApplicationOverview(appId, controller.signal);
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [inspectAppId, loadApplicationOverview, workspaceOpen]);

  const metrics = useMemo(() => {
    const positive = rows.filter((r) => r.inspection_result_cd === 1).length;
    const negative = rows.filter((r) => r.inspection_result_cd === 2).length;
    const reinspect = rows.filter(
      (r) => r.inspection_result_cd === 3 || !r.inspection_result_cd,
    ).length;
    return { positive, negative, reinspect };
  }, [rows]);

  const openWorkspace = async (row?: LoanInspectionRow, editMode = false) => {
    const isEdit = Boolean(editMode && row?.inspection_id);
    setEditingInspectionId(isEdit && row?.inspection_id ? row.inspection_id : null);
    setInspectAppId(row ? String(row.loan_application_id) : "");
    setCustomerId(row?.customer_id ?? null);

    const parsedDate =
      isEdit && row?.inspection_date
        ? (apiDateToIso(row.inspection_date)?.slice(0, 10) ?? businessDate)
        : businessDate;
    setInspectionDate(parsedDate);
    setScheduleVisitDate(
      isEdit && row?.schedule_visit_date
        ? (apiDateToIso(row.schedule_visit_date)?.slice(0, 10) ?? "")
        : "",
    );

    setFoId(row?.fo_id ? String(row.fo_id) : "");
    setChecklist(isEdit ? checklistFromInspection(row) : emptyInspectionChecklist());
    setRecommendedAmount(
      row?.recommended_amount != null
        ? String(row.recommended_amount)
        : row?.appl_amount != null
          ? String(row.appl_amount)
          : "",
    );
    setInspectionResultCd(
      isEdit && row?.inspection_result_cd ? String(row.inspection_result_cd) : "1",
    );
    setInspectionNotes(isEdit && row?.inspection_notes ? row.inspection_notes : "");
    setLatitude(isEdit && row?.latitude != null ? String(row.latitude) : "");
    setLongitude(isEdit && row?.longitude != null ? String(row.longitude) : "");
    setGpsStatusMsg(null);
    setPhotoFile(null);
    setPhotoPreviewUrl(null);
    setPhotoError(null);
    setHasExistingPhoto(Boolean(isEdit && row?.inspection_id && (row?.photo_url || row?.photo_path)));
    setExistingPhotoCleared(false);
    setFieldErrors({});
    setFormError(null);
    setWorkspaceOpen(true);

    if (!row) {
      setLoadingPendingApps(true);
      try {
        const resolvedBranchId = isHead
          ? applied.branchId
            ? Number(applied.branchId)
            : undefined
          : (branchId ?? undefined);
        const res = await fetchLoanInspections({
          page: 1,
          per_page: 100,
          pending_only: true,
          branch_id: resolvedBranchId,
        });
        setPendingApps(Array.isArray(res.items) ? res.items : []);
      } catch {
        setPendingApps([]);
      } finally {
        setLoadingPendingApps(false);
      }
    } else {
      setPendingApps([row]);
    }
  };

  const handleGetCurrentLocation = () => {
    setGpsStatusMsg(null);
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.gps;
      return next;
    });

    if (typeof window !== "undefined" && !window.isSecureContext) {
      setGpsStatusMsg(t("workspace.geoSecureContext"));
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGpsStatusMsg(t("modal.geoUnsupported"));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setGpsStatusMsg(null);
      },
      (err) => {
        setGpsStatusMsg(t("modal.geoDenied", { message: err.message || t("dash") }));
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  };

  const handlePhotoSelected = (file: File | null) => {
    setPhotoError(null);
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.photo;
      return next;
    });
    if (!file) return;

    const check = validateInspectionPhotoFile(file);
    if (!check.valid) {
      setPhotoError(
        check.reason === "too_large"
          ? t("workspace.photoSizeError")
          : check.reason === "empty"
            ? t("workspace.photoEmptyError")
            : t("workspace.photoTypeError"),
      );
      return;
    }
    setPhotoFile(file);
    setPhotoPreviewUrl(URL.createObjectURL(file));
    setExistingPhotoCleared(false);
  };

  const handleSaveInspection = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (submitLockRef.current) return;
    setFormError(null);
    setFieldErrors({});

    const selectedPending = pendingApps.find(
      (row) => String(row.loan_application_id) === inspectAppId,
    );
    const appliedAmt = appDetail?.appl_amount ?? selectedPending?.appl_amount ?? null;

    const draft: FieldVerificationDraft = {
      inspectionId: editingInspectionId,
      loanApplicationId: inspectAppId,
      customerId: appDetail?.cust_id_primary ?? customerId,
      inspectionDate,
      scheduleVisitDate,
      foId,
      inspectionResultCd,
      recommendedAmount,
      inspectionNotes,
      latitude,
      longitude,
      checklist,
      photoFile,
      hasExistingPhoto,
      existingPhotoCleared,
    };

    const validationCodes = validateFieldVerificationDraft(draft, {
      appliedAmount: appliedAmt,
      gpsRequired: gpsSetting === "enabled",
    });

    if (Object.keys(validationCodes).length > 0) {
      const mapped: Record<string, string> = {};
      for (const [k, code] of Object.entries(validationCodes)) {
        mapped[k] = t(`validation.${code}`);
      }
      setFieldErrors(mapped);
      setFormError(Object.values(mapped)[0] ?? t("modal.errors.saveFailed"));
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const formData = buildInspectionFormData(draft);
      const saved = await saveLoanInspection(
        formData,
        editingInspectionId ? "edit" : "add",
      );

      setToastMessage(t("toast.saved"));
      await Promise.all([
        load(),
        loadApplicationOverview(saved.loan_application_id),
      ]);
      setWorkspaceOpen(false);
    } catch (err: unknown) {
      if (isLosClientError(err) && err.details) {
        setFieldErrors(extractInspectionFieldErrors(err.details));
      }
      setFormError(
        isLosClientError(err)
          ? err.message
          : err instanceof Error
            ? err.message
            : t("modal.errors.saveFailed"),
      );
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  };

  const pendingAppOptions = useMemo(
    () =>
      pendingApps.map((row) => ({
        value: String(row.loan_application_id),
        label: t("modal.appOption", {
          app: row.application_no || String(row.loan_application_id),
          borrower: row.member_name || t("dash"),
          amount: money(row.appl_amount),
        }),
      })),
    [money, pendingApps, t],
  );

  const columns = useMemo<DataTableColumn<LoanInspectionRow>[]>(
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
              {row.member_name || t("dash")}
            </span>
            <span className="text-[11px] text-muted">
              {[row.scheme_name, row.branch_name].filter(Boolean).join(" · ") ||
                t("dash")}
            </span>
          </div>
        ),
      },
      {
        id: "appl_amount",
        header: t("columns.requested"),
        align: "end",
        cell: (row) => (
          <span className="block text-end font-bold text-foreground">
            {money(row.appl_amount)}
          </span>
        ),
      },
      {
        id: "inspection_date",
        header: t("columns.inspectionDate"),
        cell: (row) => (
          <span className="text-muted">
            {row.inspection_date || t("dash")}
          </span>
        ),
      },
      {
        id: "fo_name",
        header: t("columns.officer"),
        cell: (row) => (
          <span className="font-medium text-foreground">
            {row.fo_name || t("unassigned")}
          </span>
        ),
      },
      {
        id: "result",
        header: t("columns.result"),
        cell: (row) => (
          <div>
            {row.inspection_result_cd ? (
              <Badge tone={resultTone(row.inspection_result_cd)} caps>
                {row.inspection_result || t("resultFallback")}
              </Badge>
            ) : (
              <Badge tone="warning">{t("pendingBadge")}</Badge>
            )}
            {row.recommended_amount != null ? (
              <span className="mt-0.5 block text-[11px] font-semibold text-muted">
                {t("recommendedShort", {
                  amount: money(row.recommended_amount),
                })}
              </span>
            ) : null}
          </div>
        ),
      },
    ],
    [money, t],
  );

  const selectedPendingRow = pendingApps.find(
    (r) => String(r.loan_application_id) === inspectAppId,
  );
  const currentAppIdNum = Number(inspectAppId);
  const effectiveDetail =
    currentAppIdNum > 0 && appDetail?.application_id === currentAppIdNum
      ? appDetail
      : null;
  const effectiveEligibility =
    currentAppIdNum > 0 && appEligibility?.application_id === currentAppIdNum
      ? appEligibility
      : null;
  const effectiveTimeline =
    currentAppIdNum > 0 && appDetail?.application_id === currentAppIdNum
      ? appTimeline
      : [];
  const allChecksTicked = areAllChecklistItemsVerified(checklist);
  const protectedPhotoSrc =
    editingInspectionId && hasExistingPhoto && !existingPhotoCleared
      ? getLoanInspectionPhotoUrl(editingInspectionId)
      : null;
  const activePreviewSrc = photoPreviewUrl ?? protectedPhotoSrc;

  return (
    <ModulePageShell page={pageMeta}>
      <PageToast message={toastMessage} />

      {!workspaceOpen ? (
        <>
          <div className="mb-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-border bg-surface p-3 shadow-xs">
              <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
                <ClipboardList className="h-3.5 w-3.5 text-amber-600" />
                {t("metrics.pending")}
              </span>
              <p className="mt-1 text-xl font-black text-amber-600 dark:text-amber-400">
                {pendingTotal}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3 shadow-xs">
              <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                {t("metrics.positive")}
              </span>
              <p className="mt-1 text-xl font-black text-emerald-700 dark:text-emerald-400">
                {metrics.positive}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3 shadow-xs">
              <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
                <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
                {t("metrics.negative")}
              </span>
              <p className="mt-1 text-xl font-black text-rose-700 dark:text-rose-400">
                {metrics.negative}
              </p>
            </div>
            <div className="rounded-xl border border-border bg-surface p-3 shadow-xs">
              <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
                <UserCheck className="h-3.5 w-3.5 text-indigo-600" />
                {t("metrics.reinspect")}
              </span>
              <p className="mt-1 text-xl font-black text-indigo-700 dark:text-indigo-400">
                {metrics.reinspect}
              </p>
            </div>
          </div>

          <LosFieldVerificationFilters
            values={filters}
            isHead={isHead}
            branchName={branchName}
            onChange={setFilters}
            onReset={() => {
              setFilters(emptyLosFieldVerificationFilters);
              setApplied(emptyLosFieldVerificationFilters);
              setPage(1);
            }}
          />

          <DataTable
            title={
              applied.status === "pending"
                ? t("table.pendingTitle")
                : t("table.historyTitle")
            }
            description={t("table.description")}
            actions={
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  icon={RotateCw}
                  onClick={() => void load()}
                >
                  {t("refresh")}
                </Button>
                <Button
                  type="button"
                  icon={Plus}
                  onClick={() => void openWorkspace()}
                >
                  {t("recordVisit")}
                </Button>
              </div>
            }
            data={rows}
            columns={columns}
            getRowKey={(row) =>
              String(row.inspection_id ?? `app-${row.loan_application_id}`)
            }
            loading={loading}
            error={loadError != null}
            errorMessage={loadError ?? undefined}
            onRetry={() => void load()}
            emptyTitle={t("emptyTitle")}
            emptyMessage={
              applied.status === "pending"
                ? t("emptyPending")
                : t("emptyHistory")
            }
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
              header: t("columns.actions"),
              render: (row) => (
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    icon={UserCheck}
                    onClick={() => void openWorkspace(row, false)}
                  >
                    {row.inspection_id ? t("actions.reInspect") : t("actions.inspect")}
                  </Button>
                  {row.inspection_id && row.appl_status_cd !== 2 && row.appl_status_cd !== 3 ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => void openWorkspace(row, true)}
                    >
                      {t("workspace.editVisit")}
                    </Button>
                  ) : null}
                </div>
              ),
            }}
          />
        </>
      ) : (
        <form
          autoComplete="off"
          onSubmit={handleSaveInspection}
          className="space-y-4 pb-20"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3.5 shadow-xs">
            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={ArrowLeft}
                onClick={() => setWorkspaceOpen(false)}
              >
                {t("workspace.backToQueue")}
              </Button>
              <div>
                <h2 className="text-sm font-bold text-foreground">
                  {t("workspace.entryTitle")}
                </h2>
                <p className="text-xs text-muted">{t("modal.subtitle")}</p>
              </div>
            </div>
            {effectiveDetail ? (
              <Badge tone="info" caps>
                {effectiveDetail.application_no}
              </Badge>
            ) : null}
          </div>

          {formError ? <Alert tone="error">{formError}</Alert> : null}

          <div className="grid min-w-0 gap-4 xl:grid-cols-12 xl:items-start">
            {/* LEFT COLUMN: Verification Entry, Checklist, Photo & GPS */}
            <div className="min-w-0 space-y-4 xl:col-span-7">
              <div className="rounded-xl border border-border bg-surface p-4 shadow-xs space-y-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <SelectField
                    label={t("modal.application")}
                    value={inspectAppId}
                    required
                    error={fieldErrors.loan_application_id}
                    options={[
                      {
                        value: "",
                        label: loadingPendingApps
                          ? t("modal.loadingApps")
                          : t("modal.applicationPlaceholder"),
                      },
                      ...pendingAppOptions,
                    ]}
                    disabled={loadingPendingApps || Boolean(editingInspectionId)}
                    onChange={(val) => {
                      setInspectAppId(val);
                      const selected = pendingApps.find(
                        (row) => String(row.loan_application_id) === val,
                      );
                      if (selected) {
                        setCustomerId(selected.customer_id);
                        if (selected.fo_id) setFoId(String(selected.fo_id));
                        if (selected.appl_amount != null) {
                          setRecommendedAmount(String(selected.appl_amount));
                        }
                      }
                    }}
                  />
                  <TextField
                    label={t("modal.inspectionDate")}
                    type="date"
                    value={inspectionDate}
                    required
                    error={fieldErrors.inspection_date}
                    onChange={setInspectionDate}
                  />
                  <TextField
                    label={t("workspace.scheduleVisitDate")}
                    type="date"
                    value={scheduleVisitDate}
                    error={fieldErrors.schedule_visit_date}
                    onChange={setScheduleVisitDate}
                  />
                  <SelectField
                    label={t("modal.officer")}
                    value={foId}
                    required
                    error={fieldErrors.fo_id}
                    options={[
                      { value: "", label: t("modal.officerPlaceholder") },
                      ...staffOptions,
                    ]}
                    onChange={setFoId}
                  />
                  <SelectField
                    label={t("modal.result")}
                    value={inspectionResultCd}
                    required
                    error={fieldErrors.inspection_result_cd}
                    options={
                      resultOptions.length > 0
                        ? resultOptions
                        : [
                            { value: "1", label: t("modal.results.positive") },
                            { value: "2", label: t("modal.results.negative") },
                            { value: "3", label: t("modal.results.reinspect") },
                          ]
                    }
                    onChange={setInspectionResultCd}
                  />
                  <TextField
                    label={t("modal.recommendedAmount")}
                    value={recommendedAmount}
                    restrict="decimal"
                    error={fieldErrors.recommended_amount}
                    placeholder={t("modal.recommendedPlaceholder")}
                    onChange={setRecommendedAmount}
                  />
                </div>

                <FormField
                  label={t("modal.notes")}
                  error={fieldErrors.inspection_notes}
                >
                  <Textarea
                    value={inspectionNotes}
                    placeholder={t("modal.notesPlaceholder")}
                    rows={3}
                    onChange={(e) => setInspectionNotes(e.target.value)}
                  />
                </FormField>
              </div>

              {/* Mandatory 5-Item Verification Checklist */}
              <div
                aria-labelledby={checklistGroupId}
                className="rounded-xl border border-border bg-surface p-4 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 id={checklistGroupId} className="text-sm font-bold text-foreground">
                      {t("workspace.checklistTitle")}
                    </h3>
                    <p className="text-xs text-muted">{t("workspace.checklistHint")}</p>
                  </div>
                  <Badge tone={allChecksTicked ? "success" : "warning"}>
                    {allChecksTicked
                      ? t("workspace.allVerifiedComplete")
                      : t("workspace.allVerifiedPending")}
                  </Badge>
                </div>

                {fieldErrors.checklist ? (
                  <Alert tone="error">{fieldErrors.checklist}</Alert>
                ) : null}

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {INSPECTION_CHECKLIST_FIELDS.map((key) => {
                    const checked = checklist[key];
                    return (
                      <label
                        key={key}
                        className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-surface-muted/40 p-2.5 text-xs font-medium text-foreground transition hover:bg-surface-muted"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            const isChecked = e.target.checked;
                            setChecklist((prev) => ({ ...prev, [key]: isChecked }));
                            setFieldErrors((prev) => {
                              const next = { ...prev };
                              delete next.checklist;
                              return next;
                            });
                          }}
                          className="h-4 w-4 rounded border-border text-teal-600 focus:ring-teal-500"
                        />
                        <span>{t(`workspace.checks.${key}`)}</span>
                      </label>
                    );
                  })}
                </div>

                <p className="text-[11px] text-muted">
                  {t("workspace.allVerifiedLabel")}:{" "}
                  <strong>
                    {allChecksTicked
                      ? t("workspace.allVerifiedComplete")
                      : t("workspace.allVerifiedPending")}
                  </strong>
                </p>
              </div>

              {/* Multipart Photograph Upload */}
              <div className="rounded-xl border border-border bg-surface p-4 shadow-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                      <ImageIcon className="h-4 w-4 text-teal-600" />
                      {t("workspace.photoSectionTitle")}
                    </h3>
                    <p className="text-xs text-muted">{t("workspace.photoHelp")}</p>
                  </div>
                </div>

                {photoError || fieldErrors.photo ? (
                  <Alert tone="error">{photoError || fieldErrors.photo}</Alert>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    className="sr-only"
                    onChange={(e) => {
                      handlePhotoSelected(e.target.files?.[0] ?? null);
                      e.target.value = "";
                    }}
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={INSPECTION_PHOTO_ACCEPT}
                    className="sr-only"
                    onChange={(e) => {
                      handlePhotoSelected(e.target.files?.[0] ?? null);
                      e.target.value = "";
                    }}
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={Camera}
                    onClick={() => cameraInputRef.current?.click()}
                  >
                    {t("workspace.takePhoto")}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    icon={Upload}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {activePreviewSrc ? t("workspace.replacePhoto") : t("workspace.chooseFile")}
                  </Button>
                  {activePreviewSrc ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      icon={Trash2}
                      onClick={() => {
                        setPhotoFile(null);
                        setPhotoPreviewUrl(null);
                        setPhotoError(null);
                        setExistingPhotoCleared(true);
                      }}
                    >
                      {t("workspace.removePhoto")}
                    </Button>
                  ) : null}
                </div>

                {activePreviewSrc ? (
                  <div className="space-y-2 rounded-lg border border-border bg-surface-muted/30 p-2.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={activePreviewSrc}
                      alt={t("workspace.photoSectionTitle")}
                      className="max-h-56 w-full rounded-md object-contain"
                    />
                    {photoFile ? (
                      <p className="text-[11px] text-muted">
                        {photoFile.name} ({(photoFile.size / 1024).toFixed(1)} KB)
                      </p>
                    ) : (
                      <p className="text-[11px] text-muted">
                        {t("workspace.existingPhotoNotice")}
                      </p>
                    )}
                  </div>
                ) : null}
              </div>

              {/* GPS Capture Section */}
              <div className="rounded-xl border border-border bg-surface p-4 shadow-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                      <MapPin className="h-4 w-4 text-teal-600" />
                      {t("modal.gpsTitle")}
                    </span>
                    <p className="text-xs text-muted">
                      {gpsSetting === "enabled"
                        ? t("workspace.gpsRequiredNote")
                        : gpsSetting === "disabled"
                          ? t("workspace.gpsOptionalNote")
                          : t("workspace.gpsUnknownNote")}
                    </p>
                    <p className="text-[11px] text-muted">
                      {t("workspace.gpsPermissionHint")}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={handleGetCurrentLocation}
                  >
                    {gpsStatusMsg ? t("workspace.retryGps") : t("modal.captureGps")}
                  </Button>
                </div>

                {gpsStatusMsg || fieldErrors.gps ? (
                  <Alert tone="error">{fieldErrors.gps || gpsStatusMsg}</Alert>
                ) : null}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <TextField
                    label={t("modal.latitude")}
                    value={latitude}
                    placeholder={t("modal.latitudePlaceholder")}
                    onChange={setLatitude}
                  />
                  <TextField
                    label={t("modal.longitude")}
                    value={longitude}
                    placeholder={t("modal.longitudePlaceholder")}
                    onChange={setLongitude}
                  />
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: Read-Only Verified Application Overview */}
            <aside className="min-w-0 space-y-4 xl:col-span-5">
              <div className="rounded-xl border border-border bg-surface p-4 shadow-xs space-y-3">
                <h3 className="text-sm font-bold text-foreground">
                  {t("workspace.overviewTitle")}
                </h3>

                {loadingOverview ? (
                  <div className="py-8 text-center text-xs text-muted">
                    {t("modal.loadingApps")}
                  </div>
                ) : effectiveDetail || selectedPendingRow ? (
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-2.5 text-xs">
                    <div>
                      <dt className="text-muted">{t("overview.applicationNo")}</dt>
                      <dd className="font-mono font-bold text-foreground">
                        {effectiveDetail?.application_no ?? selectedPendingRow?.application_no}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("overview.status")}</dt>
                      <dd className="font-semibold text-foreground">
                        {effectiveDetail?.appl_status ?? selectedPendingRow?.appl_status ?? t("dash")}
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-muted">{t("overview.applicant")}</dt>
                      <dd className="font-semibold text-foreground">
                        {effectiveDetail?.member_name ?? selectedPendingRow?.member_name}{" "}
                        {effectiveDetail?.member_ref_code ? (
                          <span className="font-mono text-muted">
                            ({effectiveDetail.member_ref_code})
                          </span>
                        ) : null}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("overview.applicationType")}</dt>
                      <dd className="font-medium text-foreground">
                        {(effectiveDetail?.cust_type_cd ?? selectedPendingRow?.cust_type_cd) === 2
                          ? t("overview.individualType")
                          : t("overview.groupMemberType")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("overview.groupBatchRef")}</dt>
                      <dd className="font-mono text-foreground">
                        {effectiveDetail?.group_id || effectiveDetail?.batch_id
                          ? [
                              effectiveDetail.group_id ? `G#${effectiveDetail.group_id}` : null,
                              effectiveDetail.batch_id ? `B#${effectiveDetail.batch_id}` : null,
                            ]
                              .filter(Boolean)
                              .join(" / ")
                          : selectedPendingRow?.group_name || t("dash")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("overview.branchCenter")}</dt>
                      <dd className="font-medium text-foreground">
                        {effectiveDetail?.branch_name ?? selectedPendingRow?.branch_name ?? t("dash")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("overview.fieldOfficer")}</dt>
                      <dd className="font-medium text-foreground">
                        {effectiveDetail?.fo_name ?? selectedPendingRow?.fo_name ?? t("unassigned")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("overview.scheme")}</dt>
                      <dd className="font-medium text-foreground">
                        {effectiveDetail?.scheme_name ?? selectedPendingRow?.scheme_name ?? t("dash")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("overview.purpose")}</dt>
                      <dd className="font-medium text-foreground">
                        {effectiveDetail?.purpose ?? effectiveDetail?.member_purposes ?? t("dash")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("overview.appliedAmount")}</dt>
                      <dd className="font-bold text-foreground">
                        {money(effectiveDetail?.appl_amount ?? selectedPendingRow?.appl_amount)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("overview.tenure")}</dt>
                      <dd className="font-medium text-foreground">
                        {effectiveDetail?.appl_tenure != null
                          ? `${effectiveDetail.appl_tenure} ${effectiveDetail.repay_duration || ""}`
                          : t("dash")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("overview.roi")}</dt>
                      <dd className="font-medium text-foreground">
                        {effectiveEligibility?.interest_rate != null
                          ? `${effectiveEligibility.interest_rate}%`
                          : t("overview.unavailable")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("overview.estimatedInstallment")}</dt>
                      <dd className="font-semibold text-foreground">
                        {effectiveEligibility?.proposed_monthly_installment != null
                          ? money(effectiveEligibility.proposed_monthly_installment)
                          : t("overview.unavailable")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("overview.loanCycle")}</dt>
                      <dd className="font-mono font-semibold text-foreground">
                        {effectiveDetail?.loan_cycle ?? effectiveEligibility?.loan_cycle ?? t("dash")}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted">{t("overview.existingOutstanding")}</dt>
                      <dd className="font-semibold text-foreground">
                        {effectiveEligibility?.outstanding_principal != null
                          ? money(effectiveEligibility.outstanding_principal)
                          : t("overview.unavailable")}
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="text-xs text-muted">{t("modal.applicationPlaceholder")}</p>
                )}

                {effectiveTimeline.length > 0 ? (
                  <div className="border-t border-border pt-3 space-y-1.5">
                    {effectiveTimeline.slice(-3).map((evt) => (
                      <div key={evt.seq} className="flex items-center justify-between text-[11px] text-muted">
                        <span className="font-medium text-foreground">
                          #{evt.seq} {evt.stage.replace(/_/g, " ")} {evt.result ? `(${evt.result})` : ""}
                        </span>
                        <span className="font-mono">{evt.date}</span>
                      </div>
                    ))}
                  </div>
                ) : null}
              </div>
            </aside>
          </div>

          <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 rounded-xl border border-border bg-surface/95 p-3 shadow-md backdrop-blur">
            <Button
              type="button"
              variant="secondary"
              disabled={submitting}
              onClick={() => setWorkspaceOpen(false)}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              type="submit"
              icon={ShieldCheck}
              loading={submitting}
              disabled={submitting}
            >
              {t("modal.submit")}
            </Button>
          </div>
        </form>
      )}
    </ModulePageShell>
  );
}
