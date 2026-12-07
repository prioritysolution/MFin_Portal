import { apiDateToIso } from "@/lib/date-format";
import type { MemberKycDocument } from "../types/member-kyc.types";

type Raw = Record<string, unknown>;

function getField(row: Raw, ...aliases: string[]): unknown {
  for (const alias of aliases) {
    if (row[alias] !== undefined && row[alias] !== null) return row[alias];
  }
  const targets = new Set(aliases.map((alias) => alias.toLowerCase().replace(/_/g, "")));
  for (const [key, value] of Object.entries(row)) {
    if (value == null) continue;
    if (targets.has(key.toLowerCase().replace(/_/g, ""))) return value;
  }
  return undefined;
}

function text(row: Raw, ...keys: string[]): string | null {
  const value = getField(row, ...keys);
  if (value == null) return null;
  const next = String(value).trim();
  return next === "" ? null : next;
}

function numberValue(row: Raw, ...keys: string[]): number | null {
  const value = getField(row, ...keys);
  if (value == null || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function boolValue(row: Raw, ...keys: string[]): boolean {
  const value = getField(row, ...keys);
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value === 1;
  if (typeof value === "string") return value === "1" || value.toLowerCase() === "true";
  return false;
}

export function mapMemberKycDocument(row: Raw): MemberKycDocument {
  const verify = numberValue(row, "verify_status") ?? 0;
  return {
    memberKycId: numberValue(row, "member_kyc_id") ?? 0,
    memberId: numberValue(row, "member_id") ?? 0,
    memberCode: text(row, "member_code"),
    refCode: text(row, "ref_code"),
    memberName: text(row, "member_name") ?? "",
    mobileNo: text(row, "mobile_no"),
    memberStatusCd: numberValue(row, "member_status_cd"),
    memberStatusDesc: text(row, "member_status_desc"),
    branchId: numberValue(row, "branch_id"),
    branchCode: text(row, "branch_code"),
    branchName: text(row, "branch_name"),
    docTypeCd: numberValue(row, "doc_type_cd") ?? 0,
    docTypeDesc: text(row, "doc_type_desc"),
    kycNo: text(row, "kyc_no") ?? "",
    kycNoMasked: text(row, "kyc_no_masked"),
    issueDate: apiDateToIso(text(row, "issue_date")),
    expiryDate: apiDateToIso(text(row, "expiry_date")),
    isExpired: boolValue(row, "is_expired"),
    verifyStatus: (verify === 1 || verify === 2 ? verify : 0),
    verifyStatusDesc: text(row, "verify_status_desc"),
    verifyRemarks: text(row, "verify_remarks"),
    verifiedBy: text(row, "verified_by"),
    verifiedByName: text(row, "verified_by_name"),
    verifiedAt: apiDateToIso(text(row, "verified_at")),
    photoPath: text(row, "photo_path"),
    backPhotoPath: text(row, "back_photo_path"),
    isActive: boolValue(row, "is_active"),
    createdBy: text(row, "created_by"),
    createdByName: text(row, "created_by_name"),
    createdAt: apiDateToIso(text(row, "created_at")),
    updatedBy: text(row, "updated_by"),
    updatedAt: apiDateToIso(text(row, "updated_at")),
  };
}
