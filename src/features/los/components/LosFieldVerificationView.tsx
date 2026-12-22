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
import { DateField, FormField, SelectField, TextField } from "@/components/ui/Form";
import { Textarea } from "@/components/ui/Textarea";
import { PageToast, useToastText } from "@/components/ui/PageToast";
import { loanModulePage } from "@/features/loan/loan-screen.data";
import { fetchApplOptions } from "@/features/master/appl-options";
import { StaffSelector } from "@/features/lookups";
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
  buildInspectionPayload,
  checklistFromInspection,
  emptyInspectionChecklist,
  extractInspectionFieldErrors,
  INSPECTION_CHECKLIST_FIELDS,
  INSPECTION_PHOTO_ACCEPT,
  INSPECTION_EVIDENCE_ACCEPT,
  INSPECTION_EVIDENCE_LIMIT,
  FINDING_FIELDS,
  inspectionFindingDraft,
  inspectionGpsConsent,
  validateInspectionEvidence,
  type GpsConsent,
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

function canRecordVisit(row: LoanInspectionRow) {
  return !["sanctioned", "disbursed", "approved", "rejected"].includes(row.stage) &&
    (row.appl_status_cd == null || [1, 4].includes(row.appl_status_cd));
}

function todayInIndia() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Kolkata" }).format();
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
  const tHousehold = useTranslations("los.applications.workspace.householdContract");
  const tProject = useTranslations("los.applications.workspace.projects");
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
  const [originalVisit, setOriginalVisit] = useState<LoanInspectionRow | null>(null);
  const [readOnlyVisit, setReadOnlyVisit] = useState(false);
  const [findings, setFindings] = useState(() => inspectionFindingDraft());
  const [gpsConsent, setGpsConsent] = useState<GpsConsent>("");
  const [evidence, setEvidence] = useState<File[]>([]);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);
  const [uncertainVisit, setUncertainVisit] = useState<{ applicationId: number; knownIds: number[] } | null>(null);
  const [checkingHistory, setCheckingHistory] = useState(false);
  const [historyReviewed, setHistoryReviewed] = useState(false);
  const visitLoad = useRef<AbortController | null>(null);
  const listLoad = useRef<AbortController | null>(null);
  const locationAttempt = useRef(0);
  const [pendingApps, setPendingApps] = useState<LoanInspectionRow[]>([]);
  const [loadingPendingApps, setLoadingPendingApps] = useState(false);
  const [inspectAppId, setInspectAppId] = useState("");
  const [customerId, setCustomerId] = useState<number | null>(null);

  const { businessDate } = useBusinessDay();
  const [inspectionDate, setInspectionDate] = useState(businessDate);
  const [scheduleVisitDate, setScheduleVisitDate] = useState("");
  const [inheritedScheduleDate, setInheritedScheduleDate] = useState("");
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
  const [photoError, setPhotoError] = useState<string | null>(null);

  const [gpsSetting, setGpsSetting] = useState<"enabled" | "disabled" | "unknown">("unknown");
  const [appDetail, setAppDetail] = useState<LoanApplicationDetail | null>(null);
  const [appEligibility, setAppEligibility] = useState<LoanEligibilityResult | null>(null);
  const [appTimeline, setAppTimeline] = useState<LoanApplicationTimelineEvent[]>([]);
  const [loadingOverview, setLoadingOverview] = useState(false);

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
    listLoad.current?.abort();
    const controller = new AbortController();
    listLoad.current = controller;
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
          pending_only: pendingOnly,
          branch_id: resolvedBranchId,
          fo_id: applied.foId ? Number(applied.foId) : undefined,
          inspection_result_cd:
            !pendingOnly && applied.resultCd
              ? Number(applied.resultCd)
              : undefined,
          from_date: applied.fromDate || undefined,
          to_date: applied.toDate || undefined,
          keyword: applied.search || undefined,
        }, controller.signal),
        pendingOnly
          ? Promise.resolve(null)
          : fetchLoanInspections({
              page: 1,
              per_page: 1,
              pending_only: true,
              branch_id: resolvedBranchId,
            }, controller.signal).catch(() => null),
      ]);

      if (controller.signal.aborted) return;
      const items = Array.isArray(result?.items) ? result.items : [];
      setRows(items);
      setTotal(result?.total ?? items.length);
      if (pendingOnly) {
        setPendingTotal(result?.total ?? items.length);
      } else if (pendingSnap) {
        setPendingTotal(pendingSnap.total ?? 0);
      }
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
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
      if (!controller.signal.aborted) setLoading(false);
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
    return () => { clearTimeout(timer); listLoad.current?.abort(); };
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

  useEffect(() => () => visitLoad.current?.abort(), []);

  const openWorkspace = async (row?: LoanInspectionRow, editMode = false, readOnly = false) => {
    visitLoad.current?.abort();
    const controller = new AbortController();
    visitLoad.current = controller;
    const isEdit = Boolean(editMode && row?.inspection_id);
    if (isEdit && row?.inspection_id) {
      const id = row.inspection_id;
      try {
        const result = await fetchLoanInspections({ inspection_id: id, branch_id: row.branch_id, pending_only: false, per_page: 1, page: 1 }, controller.signal);
        if (controller.signal.aborted) return;
        const saved = result.items.find((visit) => visit.inspection_id === id);
        if (!saved || saved.loan_application_id !== row.loan_application_id) throw new Error(t("visit.loadError"));
        row = saved;
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(isLosClientError(error) ? error.message : t("visit.loadError"));
        return;
      }
    }
    setLoadError(null);
    locationAttempt.current += 1;
    setReadOnlyVisit(readOnly);
    setOriginalVisit(isEdit ? row ?? null : null);
    setFindings(inspectionFindingDraft(isEdit ? row?.verification_details : null));
    setGpsConsent(inspectionGpsConsent(isEdit ? row?.gps_consent : null));
    setEvidence([]);
    setEvidenceError(null);
    setEditingInspectionId(isEdit && row?.inspection_id ? row.inspection_id : null);
    setInspectAppId(row ? String(row.loan_application_id) : "");
    setCustomerId(row?.customer_id ?? null);

    const parsedDate =
      isEdit && row?.inspection_date
        ? (apiDateToIso(row.inspection_date)?.slice(0, 10) ?? businessDate)
        : businessDate;
    setInspectionDate(parsedDate);
    setScheduleVisitDate(
      (row?.schedule_visit_date || (!isEdit && row?.default_schedule_visit_date))
        ? (apiDateToIso(row?.schedule_visit_date ?? row?.default_schedule_visit_date)?.slice(0, 10) ?? "")
        : "",
    );
    setInheritedScheduleDate(!isEdit ? (apiDateToIso(row?.schedule_visit_date ?? row?.default_schedule_visit_date)?.slice(0, 10) ?? "") : "");

    setFoId(row?.fo_id ? String(row.fo_id) : "");
    setChecklist(isEdit ? checklistFromInspection(row) : emptyInspectionChecklist());
    setRecommendedAmount(isEdit && row?.recommended_amount != null ? String(row.recommended_amount) : "");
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
        }, controller.signal);
        if (!controller.signal.aborted) setPendingApps(Array.isArray(res.items) ? res.items : []);
      } catch {
        if (!controller.signal.aborted) { setPendingApps([]); setFormError(t("visit.loadError")); }
      } finally {
        if (!controller.signal.aborted) setLoadingPendingApps(false);
      }
    } else {
      setPendingApps([row]);
    }
  };

  const handleGetCurrentLocation = () => {
    if (gpsConsent !== "1") return;
    const attempt = ++locationAttempt.current;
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
        if (attempt !== locationAttempt.current) return;
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setGpsStatusMsg(null);
      },
      (err) => {
        if (attempt !== locationAttempt.current) return;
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
  };

  const handleSaveInspection = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (readOnlyVisit || submitLockRef.current || uncertainVisit?.applicationId === Number(inspectAppId)) return;
    setFormError(null);
    setFieldErrors({});

    const selectedPending = pendingApps.find(
      (row) => String(row.loan_application_id) === inspectAppId,
    );
    const currentDetail = appDetail?.application_id === Number(inspectAppId) ? appDetail : null;
    const appliedAmt = currentDetail?.appl_amount ?? selectedPending?.appl_amount ?? null;
    const gpsRequired = (originalVisit ?? selectedPending)?.is_gps_consent_required;

    const draft: FieldVerificationDraft = {
      inspectionId: editingInspectionId,
      loanApplicationId: inspectAppId,
      customerId: customerId ?? currentDetail?.cust_id_primary ?? null,
      inspectionDate,
      scheduleVisitDate,
      inheritedScheduleDate: editingInspectionId ? undefined : inheritedScheduleDate,
      foId,
      inspectionResultCd,
      recommendedAmount,
      inspectionNotes,
      latitude,
      longitude,
      checklist,
      photoFile,
      hasExistingPhoto,
      gpsConsent,
      findings,
      evidence,
      original: originalVisit,
    };

    const validationCodes = validateFieldVerificationDraft(draft, {
      appliedAmount: appliedAmt,
      gpsRequired: gpsRequired == null ? gpsSetting === "enabled" : gpsRequired === true || gpsRequired === 1,
      applicationDate: currentDetail?.application_date ?? selectedPending?.application_date,
      maxScheduleDate: currentDetail?.default_schedule_visit_date ?? selectedPending?.default_schedule_visit_date ?? originalVisit?.default_schedule_visit_date,
      today: todayInIndia(),
    });

    if (Object.keys(validationCodes).length > 0) {
      const mapped: Record<string, string> = {};
      for (const [k, code] of Object.entries(validationCodes)) {
        mapped[k] = ["consentRequired", "findingRequired", "findingCount", "findingAmount", "findingEarning", "visitDateRange", "scheduleDateRange", "notesLength"].includes(code)
          ? t(`visit.${code}`) : t(`validation.${code}`);
      }
      setFieldErrors(mapped);
      setFormError(Object.values(mapped)[0] ?? t("modal.errors.saveFailed"));
      return;
    }

    submitLockRef.current = true;
    setSubmitting(true);
    const applicationId = Number(inspectAppId);
    let knownIds: number[] | null = null;
    try {
      if (!editingInspectionId) {
        const history = await fetchLoanInspections({ application_id: applicationId, pending_only: false, page: 1, per_page: 50 });
        knownIds = history.items.flatMap((visit) => visit.inspection_id ? [visit.inspection_id] : []);
      }
      const payload = photoFile || evidence.length ? buildInspectionFormData(draft) : buildInspectionPayload(draft);
      const saved = await saveLoanInspection(
        payload,
        editingInspectionId ? "edit" : "add",
      );
      if (!saved?.inspection_id || saved.loan_application_id !== applicationId) throw new Error(t("visit.historyUnconfirmed"));
      knownIds = null;

      setToastMessage(t("toast.saved"));
      await Promise.all([
        load(),
        loadApplicationOverview(saved.loan_application_id),
      ]);
      setWorkspaceOpen(false);
    } catch (err: unknown) {
      if (knownIds && (!isLosClientError(err) || err.code === "SERVER" || err.status === 0 || err.status === 408 || err.status >= 500)) {
        setUncertainVisit({ applicationId, knownIds });
        setHistoryReviewed(false);
      }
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

  const checkVisitHistory = async () => {
    if (!uncertainVisit || checkingHistory) return;
    setCheckingHistory(true);
    try {
      const { items } = await fetchLoanInspections({ application_id: uncertainVisit.applicationId, pending_only: false, page: 1, per_page: 50 });
      const saved = items.find((visit) => visit.inspection_id && !uncertainVisit.knownIds.includes(visit.inspection_id));
      if (saved) {
        setHistoryReviewed(false);
        setUncertainVisit(null);
        await openWorkspace(saved, true, true);
        void load();
      } else {
        setHistoryReviewed(true);
        setFormError(t("visit.historyUnconfirmed"));
      }
    } catch (error) {
      setHistoryReviewed(false);
      setFormError(isLosClientError(error) ? error.message : t("visit.loadError"));
    } finally {
      setCheckingHistory(false);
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
              {[row.member_code, row.group_name, row.scheme_name, row.branch_name].filter(Boolean).join(" · ") ||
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
            {row.inspection_result_cd && row.verification_status !== "pending" ? (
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
    editingInspectionId && hasExistingPhoto
      ? getLoanInspectionPhotoUrl(editingInspectionId)
      : null;
  const activePreviewSrc = photoPreviewUrl ?? protectedPhotoSrc;
  const consentRequired = (originalVisit ?? selectedPendingRow)?.is_gps_consent_required;
  const needsConsent = consentRequired == null ? gpsSetting === "enabled" : consentRequired === true || consentRequired === 1;
  const isAwaitingHistory = uncertainVisit?.applicationId === currentAppIdNum;
  const earliestVisit = apiDateToIso(effectiveDetail?.application_date ?? selectedPendingRow?.application_date)?.slice(0, 10) ?? undefined;
  const scheduleLimit = apiDateToIso(effectiveDetail?.default_schedule_visit_date ?? selectedPendingRow?.default_schedule_visit_date ?? originalVisit?.default_schedule_visit_date)?.slice(0, 10) ?? undefined;
  const originalSchedule = apiDateToIso(originalVisit?.schedule_visit_date)?.slice(0, 10);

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
                  {canRecordVisit(row) ? <Button
                    type="button"
                    size="sm"
                    icon={UserCheck}
                    onClick={() => void openWorkspace(row, false)}
                  >
                    {row.inspection_id ? t("actions.reInspect") : t("actions.inspect")}
                  </Button> : null}
                  {row.inspection_id ? <Button type="button" size="sm" variant="secondary" onClick={() => void openWorkspace(row, true, true)}>
                    {t("visit.view")}
                  </Button> : null}
                  {row.inspection_id && canRecordVisit(row) ? (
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
                disabled={submitting || checkingHistory}
                onClick={() => setWorkspaceOpen(false)}
              >
                {t("workspace.backToQueue")}
              </Button>
              <div>
                <h2 className="text-sm font-bold text-foreground">
                  {t(readOnlyVisit ? "visit.view" : "workspace.entryTitle")}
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
          {isAwaitingHistory ? <Alert tone="warning">
            <p>{t("visit.historyUnconfirmed")}</p>
            <Button type="button" size="sm" variant="secondary" onClick={() => void checkVisitHistory()} loading={checkingHistory} disabled={checkingHistory}>
              {t("visit.checkHistory")}
            </Button>
            {historyReviewed ? <Button className="ms-2" type="button" size="sm" variant="secondary" disabled={checkingHistory} onClick={() => {
              if (!window.confirm(t("visit.confirmRetry"))) return;
              setUncertainVisit(null);
              setHistoryReviewed(false);
              setFormError(null);
            }}>{t("visit.retryVisit")}</Button> : null}
          </Alert> : null}

          <div className="grid min-w-0 gap-4 xl:grid-cols-12 xl:items-start">
            {/* LEFT COLUMN: Verification Entry, Checklist, Photo & GPS */}
            <fieldset disabled={readOnlyVisit || submitting || isAwaitingHistory} className="min-w-0 space-y-4 xl:col-span-7">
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
                      if (val === inspectAppId) return;
                      locationAttempt.current += 1;
                      setInspectAppId(val);
                      const pending = pendingApps.find((item) => String(item.loan_application_id) === val);
                      setScheduleVisitDate(apiDateToIso(pending?.schedule_visit_date ?? pending?.default_schedule_visit_date)?.slice(0, 10) ?? "");
                      setInheritedScheduleDate(apiDateToIso(pending?.schedule_visit_date ?? pending?.default_schedule_visit_date)?.slice(0, 10) ?? "");
                      setFindings(inspectionFindingDraft());
                      setChecklist(emptyInspectionChecklist());
                      setGpsConsent("");
                      setLatitude("");
                      setLongitude("");
                      setGpsStatusMsg(null);
                      setPhotoFile(null);
                      setPhotoPreviewUrl(null);
                      setPhotoError(null);
                      setEvidence([]);
                      setEvidenceError(null);
                      setFieldErrors({});
                      setInspectionNotes("");
                      setInspectionResultCd("1");
                      const selected = pendingApps.find(
                        (row) => String(row.loan_application_id) === val,
                      );
                      setCustomerId(selected?.customer_id ?? null);
                      setFoId(selected?.fo_id ? String(selected.fo_id) : "");
                      setRecommendedAmount("");
                    }}
                  />
                  <DateField
                    label={t("modal.inspectionDate")}
                    min={earliestVisit}
                    max={todayInIndia()}
                    value={inspectionDate}
                    required
                    error={fieldErrors.inspection_date}
                    onChange={setInspectionDate}
                  />
                  <DateField
                    label={t("workspace.scheduleVisitDate")}
                    min={earliestVisit}
                    max={scheduleLimit ? [originalSchedule, inheritedScheduleDate, scheduleLimit].filter((value): value is string => Boolean(value)).sort().at(-1) : undefined}
                    value={scheduleVisitDate}
                    error={fieldErrors.schedule_visit_date}
                    onChange={setScheduleVisitDate}
                  />
                  <StaffSelector
                    label={t("modal.officer")}
                    value={foId}
                    required
                    branchId={effectiveDetail?.branch_id ?? selectedPendingRow?.branch_id ?? branchId}
                    isFieldStaff={1}
                    disabled={!selectedPendingRow && !effectiveDetail}
                    error={fieldErrors.fo_id}
                    placeholder={t("modal.officerPlaceholder")}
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
                    maxLength={5000}
                    onChange={(e) => setInspectionNotes(e.target.value)}
                  />
                </FormField>
              </div>

              <section className="space-y-3 rounded-xl border border-border bg-surface p-4">
                <h3 className="text-sm font-semibold">{t("visit.findings")}</h3>
                <p className="text-xs text-muted">{t("visit.findingsHelp")}</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {FINDING_FIELDS.map((key) => (
                    <TextField
                      key={key}
                      label={t(`visit.${key}`)}
                      value={findings[key]}
                      required={!readOnlyVisit && inspectionResultCd === "1" && key !== "residence_status"}
                      error={fieldErrors[`verification_details.${key}`]}
                      restrict={key === "family_member" || key === "earning_member" ? "digits"
                        : key === "monthly_income" || key === "monthly_expenses" || key === "existing_loan_emi" ? "decimal" : undefined}
                      onChange={(value) => setFindings((prior) => ({ ...prior, [key]: value }))}
                    />
                  ))}
                </div>
              </section>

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
                  {photoFile ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      icon={Trash2}
                      onClick={() => {
                        setPhotoFile(null);
                        setPhotoPreviewUrl(null);
                        setPhotoError(null);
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
                <div className="space-y-2 border-t border-border pt-3">
                  <FormField label={t("visit.evidence")} error={evidenceError || fieldErrors.evidence || Object.entries(fieldErrors).find(([key]) => key.startsWith("evidence."))?.[1]}>
                    {!readOnlyVisit ? <input type="file" multiple accept={INSPECTION_EVIDENCE_ACCEPT} className="block w-full text-sm"
                      onChange={(event) => {
                        const selected = Array.from(event.target.files ?? []);
                        event.target.value = "";
                        const total = selected.length + evidence.length + (originalVisit?.evidence_files?.length ?? 0);
                        if (total > INSPECTION_EVIDENCE_LIMIT || selected.some((file) => !validateInspectionEvidence(file).valid)) {
                          setEvidenceError(t("visit.evidenceInvalid"));
                          return;
                        }
                        setEvidenceError(null);
                        setEvidence((previous) => [...previous, ...selected]);
                      }} /> : null}
                  </FormField>
                  {editingInspectionId && originalVisit?.evidence_files?.length ? <ul className="space-y-1 text-sm">
                    {originalVisit.evidence_files.map((file, index) => <li key={index}>
                      <a className="break-all text-brand-ink underline" href={getLoanInspectionPhotoUrl(editingInspectionId, index)}>{file.name}</a>
                    </li>)}
                  </ul> : null}
                  {evidence.length ? <ul className="space-y-1 text-sm">
                    {evidence.map((file, index) => <li key={index} className="flex items-center justify-between gap-2">
                      <span className="break-all">{file.name}</span>
                      <Button type="button" icon={Trash2} size="sm" variant="secondary" aria-label={t("visit.removeEvidence", { name: file.name })} onClick={() => setEvidence((previous) => previous.filter((_, position) => position !== index))} />
                    </li>)}
                  </ul> : null}
                </div>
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
                      {t(needsConsent ? "visit.consentRequired" : "visit.consentOptional")}
                    </p>
                    <p className="text-[11px] text-muted">
                      {t("workspace.gpsPermissionHint")}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={gpsConsent !== "1"}
                    onClick={handleGetCurrentLocation}
                  >
                    {gpsStatusMsg ? t("workspace.retryGps") : t("modal.captureGps")}
                  </Button>
                </div>

                <SelectField
                  label={t("visit.consent")}
                  value={gpsConsent}
                  required={needsConsent}
                  error={fieldErrors.gps_consent}
                  options={[{ value: "", label: t("visit.consentChoose") }, { value: "1", label: t("visit.consentGiven") }, { value: "0", label: t("visit.consentDeclined") }]}
                  onChange={(value) => {
                    locationAttempt.current += 1;
                    setGpsConsent(value === "0" || value === "1" ? value : "");
                    setGpsStatusMsg(null);
                    if (value !== "1") { setLatitude(""); setLongitude(""); }
                  }}
                />
                {gpsStatusMsg || fieldErrors.gps || fieldErrors.latitude || fieldErrors.longitude ? (
                  <Alert tone="error">{fieldErrors.gps || fieldErrors.latitude || fieldErrors.longitude || gpsStatusMsg}</Alert>
                ) : null}

                {gpsConsent === "1" || (readOnlyVisit && latitude && longitude) ? <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                </div> : null}
              </div>
            </fieldset>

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

                {effectiveDetail?.household ? <section className="space-y-2 border-t border-border pt-3">
                  <h4 className="text-xs font-semibold">{tHousehold("title")}</h4>
                  <dl className="grid grid-cols-2 gap-2 text-xs">
                    {(["family_member", "earning_member", "monthly_income", "monthly_expenses", "existing_loan_emi"] as const).map((key) => {
                      const value = effectiveDetail.household?.[key];
                      return <div key={key}><dt className="text-muted">{tHousehold(key)}</dt>
                        <dd className="font-medium">{key === "family_member" || key === "earning_member" ? value ?? t("dash") : money(value)}</dd></div>;
                    })}
                  </dl>
                </section> : null}
                {effectiveDetail?.project ? <section className="space-y-1 border-t border-border pt-3 text-xs">
                  <h4 className="font-semibold">{tProject("projectName")}</h4>
                  <p className="break-words font-medium">{effectiveDetail.project.project_name}</p>
                  {effectiveDetail.project.business_activity ? <p className="break-words text-muted">{effectiveDetail.project.business_activity}</p> : null}
                  {effectiveDetail.project.project_address ? <p className="break-words text-muted">{effectiveDetail.project.project_address}</p> : null}
                </section> : null}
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
            {!readOnlyVisit ? <Button
              type="submit"
              icon={ShieldCheck}
              loading={submitting}
              disabled={submitting || isAwaitingHistory}
            >
              {t("modal.submit")}
            </Button> : null}
          </div>
        </form>
      )}
    </ModulePageShell>
  );
}
