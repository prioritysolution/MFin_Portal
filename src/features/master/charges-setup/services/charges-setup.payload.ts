import { ApiError } from "@/lib/api/errors";
import type { ChargeKind } from "../types/charges-setup.types";

export function readChargeId(body: Record<string, unknown>): number | undefined {
  if (typeof body.charge_id === "number" && body.charge_id > 0) {
    return body.charge_id;
  }
  if (typeof body.chargeId === "number" && body.chargeId > 0) {
    return body.chargeId;
  }
  return undefined;
}

function hasNonEmptyReadOnlyField(
  body: Record<string, unknown>,
  snake: string,
  camel: string,
): boolean {
  for (const key of [snake, camel]) {
    if (key in body) {
      const value = body[key];
      if (value !== undefined && value !== null && value !== "") {
        return true;
      }
    }
  }
  return false;
}

/**
 * Normalizes both canonical snake_case (`type_cd`, `charge_rate`, `charges_during_cd`, `tax_prcent`)
 * and camelCase form fields (`chargeType`, `chargeRate`, `duringCd`, `taxPercent`) + aliases
 * (`charge_type`), giving canonical snake_case precedence (including explicit `type_cd: null`).
 */
export function normalizeChargePostPayload(
  kind: ChargeKind,
  raw: Record<string, unknown>,
): Record<string, unknown> {
  if (kind === "deposit") {
    const fieldErrors: Record<string, string[]> = {};
    if (hasNonEmptyReadOnlyField(raw, "min_balance", "minBalance")) {
      fieldErrors.min_balance = [
        "min_balance is read-only until backend write support is released.",
      ];
    }
    if (hasNonEmptyReadOnlyField(raw, "period_based", "periodBased")) {
      fieldErrors.period_based = [
        "period_based is read-only until backend write support is released.",
      ];
    }
    if (Object.keys(fieldErrors).length > 0) {
      throw new ApiError({
        message: "min_balance and period_based are read-only and cannot be set",
        status: 422,
        code: "VALIDATION",
        details: { formErrors: [], fieldErrors },
      });
    }
  }

  const out: Record<string, unknown> = {};

  const chargeId = readChargeId(raw);
  if (chargeId !== undefined) out.chargeId = chargeId;

  if ("charge_name" in raw) out.chargeName = raw.charge_name;
  else if ("chargeName" in raw) out.chargeName = raw.chargeName;

  if (kind === "deposit") {
    if ("type_cd" in raw) out.chargeType = raw.type_cd;
    else if ("charge_type" in raw) out.chargeType = raw.charge_type;
    else if ("chargeType" in raw) out.chargeType = raw.chargeType;
  }

  if ("charge_rate" in raw) out.chargeRate = raw.charge_rate;
  else if ("chargeRate" in raw) out.chargeRate = raw.chargeRate;

  if ("figure_cd" in raw) out.figureCd = raw.figure_cd;
  else if ("figureCd" in raw) out.figureCd = raw.figureCd;

  if ("max_amount" in raw) out.maxAmount = raw.max_amount;
  else if ("maxAmount" in raw) out.maxAmount = raw.maxAmount;

  if ("tax_prcent" in raw) out.taxPercent = raw.tax_prcent;
  else if ("taxPercent" in raw) out.taxPercent = raw.taxPercent;

  const duringSnakeKey =
    kind === "deposit" ? "charges_during_cd" : "deduct_during_cd";
  if (duringSnakeKey in raw) out.duringCd = raw[duringSnakeKey];
  else if ("duringCd" in raw) out.duringCd = raw.duringCd;

  if ("charges_gl" in raw) out.chargesGl = raw.charges_gl;
  else if ("chargesGl" in raw) out.chargesGl = raw.chargesGl;

  if (kind === "loan") {
    if ("is_refundable" in raw) out.isRefundable = raw.is_refundable;
    else if ("isRefundable" in raw) out.isRefundable = raw.isRefundable;

    if ("is_adjustable" in raw) out.isAdjustable = raw.is_adjustable;
    else if ("isAdjustable" in raw) out.isAdjustable = raw.isAdjustable;
  }

  if ("is_active" in raw) out.isActive = raw.is_active;
  else if ("isActive" in raw) out.isActive = raw.isActive;

  return out;
}

const SERVER_FIELD_KEY_MAP: Record<string, string> = {
  charge_name: "chargeName",
  chargeName: "chargeName",
  type_cd: "chargeType",
  charge_type: "chargeType",
  chargeType: "chargeType",
  charge_rate: "chargeRate",
  chargeRate: "chargeRate",
  figure_cd: "figureCd",
  figureCd: "figureCd",
  max_amount: "maxAmount",
  maxAmount: "maxAmount",
  tax_prcent: "taxPercent",
  taxPercent: "taxPercent",
  charges_during_cd: "duringCd",
  deduct_during_cd: "duringCd",
  duringCd: "duringCd",
  charges_gl: "chargesGl",
  chargesGl: "chargesGl",
  min_balance: "minBalance",
  minBalance: "minBalance",
  period_based: "periodBased",
  periodBased: "periodBased",
};

/**
 * Maps Laravel/BFF 422 `errors` payloads (either `{ fieldErrors: {...} }` or flat `{ field: [...] }`)
 * onto `ChargesSetupForm` control keys.
 */
export function mapChargeServerFieldErrors(
  details: unknown,
): Record<string, string> {
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    return {};
  }

  const record = details as Record<string, unknown>;
  const rawFields =
    record.fieldErrors &&
    typeof record.fieldErrors === "object" &&
    !Array.isArray(record.fieldErrors)
      ? (record.fieldErrors as Record<string, unknown>)
      : record;

  const mapped: Record<string, string> = {};
  for (const [key, value] of Object.entries(rawFields)) {
    if (key === "formErrors" || key === "fieldErrors") continue;
    const formKey = SERVER_FIELD_KEY_MAP[key];
    if (!formKey) continue;
    if (Array.isArray(value)) {
      const first = value.find((item): item is string => typeof item === "string" && item.trim() !== "");
      if (first) mapped[formKey] = first.trim();
    } else if (typeof value === "string" && value.trim() !== "") {
      mapped[formKey] = value.trim();
    }
  }
  return mapped;
}
