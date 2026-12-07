import type { GroupKycDocument } from "../types/group-kyc.types";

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
  return next === "" || next.toUpperCase() === "NULL" ? null : next;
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

export function mapGroupKycDocument(row: Raw): GroupKycDocument {
  const verify = numberValue(row, "verify_status") ?? 0;
  return {
    groupKycId: numberValue(row, "group_kyc_id") ?? 0,
    groupId: numberValue(row, "group_id") ?? 0,
    groupCode: text(row, "group_code"),
    groupName: text(row, "group_name") ?? "",
    branchId: numberValue(row, "branch_id"),
    branchName: text(row, "branch_name"),
    docTypeCd: numberValue(row, "doc_type_cd") ?? 0,
    docTypeDesc: text(row, "doc_type_desc"),
    kycNo: text(row, "kyc_no") ?? "",
    issueDate: text(row, "issue_date"),
    expiryDate: text(row, "expiry_date"),
    isExpired: boolValue(row, "is_expired"),
    verifyStatus: (verify === 1 || verify === 2 ? verify : 0),
    verifyRemarks: text(row, "verify_remarks"),
    verifiedByName: text(row, "verified_by_name"),
    verifiedAt: text(row, "verified_at"),
    photoPath: text(row, "photo_path"),
    backPhotoPath: text(row, "back_photo_path"),
    isActive: boolValue(row, "is_active"),
    createdByName: text(row, "created_by_name"),
    createdAt: text(row, "created_at"),
  };
}
