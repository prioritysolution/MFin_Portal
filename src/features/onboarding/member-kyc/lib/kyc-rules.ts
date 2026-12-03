export type KycDocKind =
  | "aadhaar"
  | "pan"
  | "voter"
  | "ration"
  | "passport"
  | "dl"
  | "others";

/**
 * Resolve semantic document kind from `ApplOptionsList` description first
 * (since `doc_type_cd` codes are tenant-configured), falling back to the
 * configured tenant mapping: 1 Aadhaar, 2 PAN, 3 Voter ID, 4 Ration Card,
 * 5 Passport, 6 Driving License.
 */
export function resolveKycDocKind(docTypeCd: number, label?: string | null): KycDocKind {
  const lower = (label ?? "").trim().toLowerCase();
  if (lower) {
    if (lower.includes("aadhar") || lower.includes("aadhaar") || /\buid\b/.test(lower)) {
      return "aadhaar";
    }
    if (/\bpan\b/.test(lower) || lower.includes("permanent account")) return "pan";
    if (lower.includes("voter") || lower.includes("epic")) return "voter";
    if (lower.includes("ration")) return "ration";
    if (lower.includes("passport")) return "passport";
    if (
      lower.includes("driving") ||
      lower.includes("licence") ||
      lower.includes("license") ||
      /\bdl\b/.test(lower)
    ) {
      return "dl";
    }
    if (lower.includes("other")) return "others";
  }
  if (docTypeCd === 1) return "aadhaar";
  if (docTypeCd === 2) return "pan";
  if (docTypeCd === 3) return "voter";
  if (docTypeCd === 4) return "ration";
  if (docTypeCd === 5) return "passport";
  if (docTypeCd === 6) return "dl";
  return "others";
}

/** Passport and driving licence must have an expiry date. */
export const EXPIRY_REQUIRED_TYPES = new Set([5, 6]);

export function isExpiryRequiredType(docTypeCd: number, label?: string | null): boolean {
  const kind = resolveKycDocKind(docTypeCd, label);
  return kind === "passport" || kind === "dl";
}

export function isRepeatableKycType(docTypeCd: number, label?: string | null): boolean {
  return resolveKycDocKind(docTypeCd, label) === "others";
}

export function isPhotoIdKycType(docTypeCd: number, label?: string | null): boolean {
  const kind = resolveKycDocKind(docTypeCd, label);
  return kind === "aadhaar" || kind === "voter";
}

export function todayYmd(): string {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Spaces removed and upper-cased. Hyphens also removed for Aadhaar, voter ID, passport, and licence. */
export function normalizeKycNo(docTypeCd: number, raw: string, label?: string | null): string {
  const upper = raw.trim().toUpperCase();
  const kind = resolveKycDocKind(docTypeCd, label);
  if (kind === "aadhaar" || kind === "voter" || kind === "passport" || kind === "dl") {
    return upper.replace(/[\s-]/g, "");
  }
  return upper.replace(/\s/g, "");
}

export function kycNumberError(
  docTypeCd: number,
  raw: string,
  label?: string | null,
): "required" | "format" | null {
  const value = normalizeKycNo(docTypeCd, raw, label);
  if (!value) return "required";
  const kind = resolveKycDocKind(docTypeCd, label);
  if (kind === "aadhaar" && !/^[2-9]\d{11}$/.test(value)) return "format";
  if (kind === "pan" && !/^[A-Z]{5}\d{4}[A-Z]$/.test(value)) return "format";
  if (kind === "voter" && !/^[A-Z]{3}\d{7}$/.test(value)) return "format";
  if (kind === "ration" && !/^[A-Z0-9/-]{4,20}$/.test(value)) return "format";
  if (kind === "passport" && !/^[A-Z]\d{7}$/.test(value)) return "format";
  if (kind === "dl" && !/^[A-Z]{2}\d{2}[A-Z0-9]{9,12}$/.test(value)) return "format";
  if (kind === "others" && !/^[A-Z0-9/-]{3,25}$/.test(value)) return "format";
  return null;
}
