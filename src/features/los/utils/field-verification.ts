import { apiDateToIso, isoDateToApi } from "@/lib/date-format";
import type { LoanInspectionFindings, LoanInspectionRow } from "../types/los.types";

export const INSPECTION_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const INSPECTION_PHOTO_ACCEPT = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";
export const INSPECTION_EVIDENCE_ACCEPT = `${INSPECTION_PHOTO_ACCEPT},.pdf,application/pdf`;
export const INSPECTION_EVIDENCE_LIMIT = 10;
export const FINDING_FIELDS = [
  "residence_address", "residence_status", "family_member", "earning_member",
  "income_sources", "monthly_income", "business_activity", "monthly_expenses",
  "existing_loan_emi", "financial_condition",
] as const;
type FindingKey = (typeof FINDING_FIELDS)[number];
export type InspectionFindingDraft = Record<FindingKey, string>;
export type GpsConsent = "" | "0" | "1";

export function inspectionFindingDraft(saved?: LoanInspectionFindings | null): InspectionFindingDraft {
  return Object.fromEntries(FINDING_FIELDS.map((field) => [field, String(saved?.[field] ?? "")])) as InspectionFindingDraft;
}

export function inspectionGpsConsent(value: LoanInspectionRow["gps_consent"]): GpsConsent {
  return value == null ? "" : value === true || value === 1 ? "1" : "0";
}

const ALLOWED_PHOTO_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);
const ALLOWED_PHOTO_EXT = /\.(jpg|jpeg|png|webp)$/i;

export const INSPECTION_CHECKLIST_FIELDS = [
  "applicant_verified",
  "residence_verified",
  "income_verified",
  "business_verified",
  "doc_photo_verified",
] as const;

export type InspectionChecklistKey = (typeof INSPECTION_CHECKLIST_FIELDS)[number];

export type InspectionChecklistState = Record<InspectionChecklistKey, boolean>;
const LEGACY_CHECKS: Record<InspectionChecklistKey, string> = {
  applicant_verified: "applicant_verification",
  residence_verified: "residance_verification",
  income_verified: "income_verification",
  business_verified: "busienss_verification",
  doc_photo_verified: "doc_photo_verification",
};

export function emptyInspectionChecklist(): InspectionChecklistState {
  return {
    applicant_verified: false,
    residence_verified: false,
    income_verified: false,
    business_verified: false,
    doc_photo_verified: false,
  };
}

export function checklistFromInspection(
  row?: Partial<LoanInspectionRow> | null,
): InspectionChecklistState {
  if (!row || !row.inspection_id) {
    return emptyInspectionChecklist();
  }
  const fields = row as Record<string, unknown>;
  return Object.fromEntries(INSPECTION_CHECKLIST_FIELDS.map((key) => {
    const value = fields[key] ?? fields[LEGACY_CHECKS[key]];
    return [key, value === true || value === 1 || value === "1"];
  })) as InspectionChecklistState;
}

export function areAllChecklistItemsVerified(checks: InspectionChecklistState): boolean {
  return INSPECTION_CHECKLIST_FIELDS.every((key) => checks[key] === true);
}

export type PhotoValidationResult =
  | { valid: true }
  | { valid: false; reason: "invalid_type" | "too_large" | "empty" };

/** Validate jpg/jpeg/png/webp up to 5 MB for field verification photo uploads. */
export function validateInspectionPhotoFile(file: {
  name: string;
  type: string;
  size: number;
}): PhotoValidationResult {
  const mime = file.type.trim().toLowerCase();
  const typeOk = mime ? ALLOWED_PHOTO_MIME.has(mime) : ALLOWED_PHOTO_EXT.test(file.name);
  if (!typeOk) return { valid: false, reason: "invalid_type" };
  if (file.size <= 0) return { valid: false, reason: "empty" };
  if (file.size > INSPECTION_PHOTO_MAX_BYTES) return { valid: false, reason: "too_large" };
  return { valid: true };
}

export function validateInspectionEvidence(file: File): PhotoValidationResult {
  if (file.type.toLowerCase() === "application/pdf" || (!file.type && /\.pdf$/i.test(file.name))) {
    if (file.size <= 0) return { valid: false, reason: "empty" };
    return file.size <= INSPECTION_PHOTO_MAX_BYTES ? { valid: true } : { valid: false, reason: "too_large" };
  }
  return validateInspectionPhotoFile(file);
}

export type FieldVerificationDraft = {
  inspectionId: number | null;
  loanApplicationId: string;
  customerId: number | null;
  inspectionDate: string;
  scheduleVisitDate: string;
  inheritedScheduleDate?: string;
  foId: string;
  inspectionResultCd: string;
  recommendedAmount: string;
  inspectionNotes: string;
  latitude: string;
  longitude: string;
  checklist: InspectionChecklistState;
  photoFile: File | null;
  hasExistingPhoto: boolean;
  gpsConsent: GpsConsent;
  findings: InspectionFindingDraft;
  evidence?: File[];
  original?: LoanInspectionRow | null;
};

export type VerificationValidationErrorCode =
  | "appRequired"
  | "dateRequired"
  | "foRequired"
  | "resultRequired"
  | "recommendedInvalid"
  | "recommendedExceedsApplied"
  | "checklistIncomplete"
  | "photoRequired"
  | "gpsRequired"
  | "gpsRange"
  | "consentRequired"
  | "findingRequired"
  | "findingCount"
  | "findingAmount"
  | "findingEarning"
  | "visitDateRange"
  | "scheduleDateRange"
  | "notesLength";

export function validateFieldVerificationDraft(
  draft: FieldVerificationDraft,
  options: {
    appliedAmount?: number | null;
    gpsRequired: boolean;
    applicationDate?: string | null;
    maxScheduleDate?: string | null;
    today?: string;
  },
): Record<string, VerificationValidationErrorCode> {
  const errors: Record<string, VerificationValidationErrorCode> = {};

  const appId = Number(draft.loanApplicationId);
  if (!Number.isSafeInteger(appId) || appId <= 0) {
    errors.loan_application_id = "appRequired";
  }

  if (!draft.inspectionDate.trim()) {
    errors.inspection_date = "dateRequired";
  }
  const applicationDate = apiDateToIso(options.applicationDate)?.slice(0, 10);
  if (draft.inspectionDate && ((options.today && draft.inspectionDate > options.today) || (applicationDate && draft.inspectionDate < applicationDate))) {
    errors.inspection_date = "visitDateRange";
  }
  const maxScheduleDate = apiDateToIso(options.maxScheduleDate)?.slice(0, 10);
  const savedScheduleDate = apiDateToIso(draft.original?.schedule_visit_date)?.slice(0, 10);
  if (draft.scheduleVisitDate && draft.scheduleVisitDate !== savedScheduleDate && draft.scheduleVisitDate !== draft.inheritedScheduleDate && ((applicationDate && draft.scheduleVisitDate < applicationDate) || (maxScheduleDate && draft.scheduleVisitDate > maxScheduleDate))) errors.schedule_visit_date = "scheduleDateRange";
  if (draft.inspectionNotes.length > 5000) errors.inspection_notes = "notesLength";

  const foNum = Number(draft.foId);
  if (!Number.isSafeInteger(foNum) || foNum <= 0) {
    errors.fo_id = "foRequired";
  }

  const resultCd = Number(draft.inspectionResultCd);
  if (![1, 2, 3].includes(resultCd)) {
    errors.inspection_result_cd = "resultRequired";
  }

  if (draft.recommendedAmount.trim()) {
    const rec = Number(draft.recommendedAmount);
    if (!/^\d+(?:\.\d{1,2})?$/.test(draft.recommendedAmount.trim()) || !Number.isFinite(rec) || rec <= 0) {
      errors.recommended_amount = "recommendedInvalid";
    } else if (options.appliedAmount != null && rec > options.appliedAmount) {
      errors.recommended_amount = "recommendedExceedsApplied";
    }
  }

  const hasLat = draft.latitude.trim() !== "";
  const hasLng = draft.longitude.trim() !== "";
  if (draft.gpsConsent === "1" && (!hasLat || !hasLng)) errors.gps = "gpsRequired";
  if (draft.gpsConsent === "1" && hasLat && hasLng) {
    const lat = Number(draft.latitude);
    const lng = Number(draft.longitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      errors.gps = "gpsRange";
    }
  }
  if (options.gpsRequired && !draft.gpsConsent) errors.gps_consent = "consentRequired";

  if (draft.findings) {
    for (const key of FINDING_FIELDS) {
      const value = draft.findings[key].trim();
      const field = `verification_details.${key}`;
      if (!value) {
        if (resultCd === 1 && key !== "residence_status") errors[field] = "findingRequired";
      } else if (key === "family_member" || key === "earning_member") {
        if (!/^\d+$/.test(value) || Number(value) < (key === "family_member" ? 1 : 0) || Number(value) > 127) errors[field] = "findingCount";
      } else if (key === "monthly_income" || key === "monthly_expenses" || key === "existing_loan_emi") {
        if (!/^\d+(?:\.\d{1,2})?$/.test(value)) errors[field] = "findingAmount";
      }
    }
    if (draft.findings.family_member.trim() && draft.findings.earning_member.trim() &&
        Number(draft.findings.earning_member) > Number(draft.findings.family_member)) {
      errors["verification_details.earning_member"] = "findingEarning";
    }
  }

  if (resultCd === 1) {
    if (!areAllChecklistItemsVerified(draft.checklist)) {
      errors.checklist = "checklistIncomplete";
    }
    const photoAvailable = draft.photoFile != null || draft.hasExistingPhoto;
    if (!photoAvailable) {
      errors.photo = "photoRequired";
    }
  }

  return errors;
}

export function buildInspectionPayload(draft: FieldVerificationDraft) {
  const saved = draft.original;
  const details = draft.findings && Object.fromEntries(FINDING_FIELDS.flatMap((key) => {
    const value = draft.findings?.[key].trim();
    return value ? [[key, value]] : [];
  }));
  const previous = inspectionFindingDraft(saved?.verification_details);
  const detailsChanged = draft.findings && FINDING_FIELDS.some((key) => draft.findings?.[key].trim() !== previous[key].trim());
  const fields: Record<string, unknown> = {};
  const setChanged = (key: string, value: string, oldValue?: string | number | null) => {
    if (saved ? value !== String(oldValue ?? "") : value !== "") fields[key] = value || null;
  };

  if (draft.inspectionId) fields.inspection_id = draft.inspectionId;
  else {
    fields.loan_application_id = Number(draft.loanApplicationId);
    if (draft.customerId) fields.customer_id = draft.customerId;
  }
  const date = (value: string | null | undefined) => isoDateToApi(apiDateToIso(value)?.slice(0, 10)) ?? "";
  setChanged("inspection_date", date(draft.inspectionDate), date(saved?.inspection_date));
  if (saved || draft.scheduleVisitDate !== draft.inheritedScheduleDate) setChanged("schedule_visit_date", date(draft.scheduleVisitDate), date(saved?.schedule_visit_date));
  setChanged("fo_id", draft.foId, saved?.fo_id);
  setChanged("inspection_result_cd", draft.inspectionResultCd, saved?.inspection_result_cd);
  setChanged("recommended_amount", draft.recommendedAmount.trim(), saved?.recommended_amount);
  setChanged("inspection_notes", draft.inspectionNotes.trim(), saved?.inspection_notes);
  const priorChecklist = checklistFromInspection(saved);
  for (const key of INSPECTION_CHECKLIST_FIELDS) {
    if (!saved || priorChecklist[key] !== draft.checklist[key]) fields[key] = draft.checklist[key] ? 1 : 0;
  }
  if (draft.gpsConsent === "0") {
    if (!saved || inspectionGpsConsent(saved.gps_consent) !== "0" || saved.latitude != null || saved.longitude != null) fields.gps_consent = 0;
  } else if (draft.gpsConsent === "1" && draft.latitude.trim() && draft.longitude.trim()) {
    if (!saved || inspectionGpsConsent(saved.gps_consent) !== "1" ||
        saved.latitude == null || saved.longitude == null ||
        Number(saved.latitude) !== Number(draft.latitude) || Number(saved.longitude) !== Number(draft.longitude)) {
      fields.gps_consent = 1;
      fields.latitude = Number(draft.latitude);
      fields.longitude = Number(draft.longitude);
    }
  }
  if (detailsChanged) fields.verification_details = details;
  return fields;
}

/** With files, Laravel receives each finding and each attachment as its own form field. */
export function buildInspectionFormData(draft: FieldVerificationDraft): FormData {
  const fd = new FormData();
  const { verification_details, ...fields } = buildInspectionPayload(draft);
  for (const [key, value] of Object.entries(fields)) fd.set(key, String(value ?? ""));
  if (verification_details && typeof verification_details === "object") {
    for (const key of FINDING_FIELDS) {
      const value = (verification_details as Record<string, unknown>)[key];
      fd.set(`verification_details[${key}]`, typeof value === "string" ? value : "");
    }
  }
  if (draft.photoFile) fd.set("photo", draft.photoFile);
  for (const file of draft.evidence ?? []) fd.append("evidence[]", file);
  return fd;
}

/** Extract field-level validation messages returned by Laravel / BFF. */
export function extractInspectionFieldErrors(details: unknown): Record<string, string> {
  if (!details || typeof details !== "object") return {};
  const obj = details as Record<string, unknown>;
  const source =
    obj.fieldErrors && typeof obj.fieldErrors === "object"
      ? (obj.fieldErrors as Record<string, unknown>)
      : obj.errors && typeof obj.errors === "object"
        ? (obj.errors as Record<string, unknown>)
        : obj;

  const out: Record<string, string> = {};
  for (const [key, rawVal] of Object.entries(source)) {
    if (Array.isArray(rawVal)) {
      const msg = rawVal.find((v): v is string => typeof v === "string" && v.trim().length > 0);
      if (msg) out[key] = msg;
    } else if (typeof rawVal === "string" && rawVal.trim()) {
      out[key] = rawVal;
    }
  }
  return out;
}
