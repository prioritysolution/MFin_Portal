import { isoDateToApi } from "@/lib/date-format";
import type { LoanInspectionRow } from "../types/los.types";

export const INSPECTION_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const INSPECTION_PHOTO_ACCEPT = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";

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
  return {
    applicant_verified: Boolean(row.applicant_verified),
    residence_verified: Boolean(row.residence_verified),
    income_verified: Boolean(row.income_verified),
    business_verified: Boolean(row.business_verified),
    doc_photo_verified: Boolean(row.doc_photo_verified),
  };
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

export type FieldVerificationDraft = {
  inspectionId: number | null;
  loanApplicationId: string;
  customerId: number | null;
  inspectionDate: string;
  scheduleVisitDate: string;
  foId: string;
  inspectionResultCd: string;
  recommendedAmount: string;
  inspectionNotes: string;
  latitude: string;
  longitude: string;
  checklist: InspectionChecklistState;
  photoFile: File | null;
  hasExistingPhoto: boolean;
  existingPhotoCleared: boolean;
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
  | "gpsRange";

export function validateFieldVerificationDraft(
  draft: FieldVerificationDraft,
  options: {
    appliedAmount?: number | null;
    gpsRequired: boolean;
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
    if (!Number.isFinite(rec) || rec <= 0) {
      errors.recommended_amount = "recommendedInvalid";
    } else if (options.appliedAmount != null && rec > options.appliedAmount) {
      errors.recommended_amount = "recommendedExceedsApplied";
    }
  }

  const hasLat = draft.latitude.trim() !== "";
  const hasLng = draft.longitude.trim() !== "";
  if (hasLat || hasLng) {
    const lat = Number(draft.latitude);
    const lng = Number(draft.longitude);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
      errors.gps = "gpsRange";
    }
  }

  if (resultCd === 1) {
    if (!areAllChecklistItemsVerified(draft.checklist)) {
      errors.checklist = "checklistIncomplete";
    }
    const photoAvailable =
      draft.photoFile != null || (draft.hasExistingPhoto && !draft.existingPhotoCleared);
    if (!photoAvailable) {
      errors.photo = "photoRequired";
    }
    if (options.gpsRequired && (!hasLat || !hasLng)) {
      errors.gps = "gpsRequired";
    }
  }

  return errors;
}

/** Build multipart/form-data payload adhering strictly to LoanInspectionAdd/Edit. */
export function buildInspectionFormData(draft: FieldVerificationDraft): FormData {
  const fd = new FormData();
  if (draft.inspectionId && draft.inspectionId > 0) {
    fd.set("inspection_id", String(draft.inspectionId));
  }
  fd.set("loan_application_id", String(Number(draft.loanApplicationId)));
  if (draft.customerId && draft.customerId > 0) {
    fd.set("customer_id", String(draft.customerId));
  }
  fd.set("inspection_date", isoDateToApi(draft.inspectionDate.trim()) ?? draft.inspectionDate.trim());
  if (draft.scheduleVisitDate.trim()) {
    fd.set(
      "schedule_visit_date",
      isoDateToApi(draft.scheduleVisitDate.trim()) ?? draft.scheduleVisitDate.trim(),
    );
  }
  fd.set("fo_id", String(Number(draft.foId)));
  fd.set("inspection_result_cd", String(Number(draft.inspectionResultCd)));

  for (const flag of INSPECTION_CHECKLIST_FIELDS) {
    fd.set(flag, draft.checklist[flag] ? "1" : "0");
  }

  if (draft.recommendedAmount.trim()) {
    fd.set("recommended_amount", draft.recommendedAmount.trim());
  }
  if (draft.inspectionNotes.trim()) {
    fd.set("inspection_notes", draft.inspectionNotes.trim());
  }
  if (draft.latitude.trim() && draft.longitude.trim()) {
    fd.set("latitude", draft.latitude.trim());
    fd.set("longitude", draft.longitude.trim());
  }
  if (draft.photoFile) {
    fd.set("photo", draft.photoFile);
  }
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
