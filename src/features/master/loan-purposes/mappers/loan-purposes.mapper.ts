import type {
  LoanPurpose,
  LoanPurposePaginationMeta,
  LoanPurposeSaveInput,
} from "../types/loan-purposes.types";

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asFlag(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const clean = value.trim().toLowerCase();
    if (clean === "true" || clean === "1" || clean === "yes") return true;
    if (clean === "false" || clean === "0" || clean === "no") return false;
  }
  return fallback;
}

export function parseLoanPurposeRow(raw: unknown): LoanPurpose | null {
  if (!raw || typeof raw !== "object") return null;
  const dto = raw as Record<string, unknown>;
  const id = asNumber(dto.purpose_id ?? dto.id);
  if (id == null || id < 1) return null;

  const purpCateRaw = dto.purp_cate;
  const purpCate = purpCateRaw == null ? null : asNumber(purpCateRaw);

  return {
    id,
    purposeName: asText(dto.purpose_name),
    purpCate,
    projectRequired: [true, false, 0, 1, "0", "1", "true", "false"].includes(dto.project_required as string | number | boolean) ? asFlag(dto.project_required, false) : null,
    projectRequirementKnown: [true, false, 0, 1, "0", "1", "true", "false"].includes(dto.project_required as string | number | boolean),
    verificationRequired: asFlag(dto.verification_required, false),
    isActive: asFlag(dto.is_active, true),
    createdBy: asNumber(dto.created_by),
    createdAt: asText(dto.created_at) || null,
  };
}

export function mapLoanPurposeMeta(
  rawMeta: unknown,
  fallbackCount: number,
  page = 1,
  perPage = 50,
): LoanPurposePaginationMeta {
  const m =
    rawMeta && typeof rawMeta === "object"
      ? (rawMeta as Record<string, unknown>)
      : {};
  const total = asNumber(m.total) ?? fallbackCount;
  const currentPage = asNumber(m.page) ?? page;
  const size = asNumber(m.per_page ?? m.perPage) ?? perPage;
  const lastPage =
    asNumber(m.last_page ?? m.lastPage) ?? (Math.ceil(total / size) || 1);
  const hasMore =
    typeof m.has_more === "boolean"
      ? m.has_more
      : typeof m.hasMore === "boolean"
        ? m.hasMore
        : currentPage < lastPage;
  return {
    total,
    page: currentPage,
    perPage: size,
    lastPage,
    hasMore,
  };
}

/**
 * Full-replacement DTO mapper matching Laravel `LoanPurposeAdd` & `LoanPurposeEdit`.
 * Never supplies `created_by` (derived server-side from authenticated user).
 */
export function mapLoanPurposeSaveToDto(
  input: LoanPurposeSaveInput,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    purpose_name: input.purposeName.trim(),
    purp_cate: input.purpCate,
    project_required: Boolean(input.projectRequired),
    verification_required: Boolean(input.verificationRequired),
    is_active: Boolean(input.isActive),
  };

  if (input.purposeId != null) {
    payload.purpose_id = input.purposeId;
  }

  return payload;
}
