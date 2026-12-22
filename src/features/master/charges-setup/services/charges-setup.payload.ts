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

/**
 * Normalizes both canonical snake_case (`type_cd`, `charge_rate`, `charges_during_cd`, `tax_prcent`)
 * and camelCase form fields (`chargeType`, `chargeRate`, `duringCd`, `taxPercent`) + aliases
 * (`charge_type`), giving canonical snake_case precedence (including explicit `type_cd: null`).
 */
export function normalizeChargePostPayload(
  kind: ChargeKind,
  raw: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};

  const chargeId = readChargeId(raw);
  if (chargeId !== undefined) out.chargeId = chargeId;

  if ("charge_name" in raw) out.chargeName = raw.charge_name;
  else if ("chargeName" in raw) out.chargeName = raw.chargeName;

  if (kind === "deposit") {
    if ("type_cd" in raw) out.chargeType = raw.type_cd;
    else if ("charge_type" in raw) out.chargeType = raw.charge_type;
    else if ("chargeType" in raw) out.chargeType = raw.chargeType;

    const minBalanceRaw =
      "min_balance" in raw ? raw.min_balance : "minBalance" in raw ? raw.minBalance : undefined;
    if (minBalanceRaw !== undefined && minBalanceRaw !== "") {
      out.minBalance = minBalanceRaw;
    }

    const periodBasedRaw =
      "period_based" in raw ? raw.period_based : "periodBased" in raw ? raw.periodBased : undefined;
    if (periodBasedRaw !== undefined && periodBasedRaw !== "") {
      out.periodBased = periodBasedRaw;
    }
  }

  if ("charge_rate" in raw) out.chargeRate = raw.charge_rate;
  else if ("chargeRate" in raw) out.chargeRate = raw.chargeRate;

  if ("figure_cd" in raw) out.figureCd = raw.figure_cd;
  else if ("figureCd" in raw) out.figureCd = raw.figureCd;

  if (kind === "loan") {
    if ("max_amount" in raw) out.maxAmount = raw.max_amount;
    else if ("maxAmount" in raw) out.maxAmount = raw.maxAmount;
  }

  if ("tax_prcent" in raw) out.taxPercent = raw.tax_prcent;
  else if ("taxPercent" in raw) out.taxPercent = raw.taxPercent;

  const duringSnakeKey =
    kind === "deposit" ? "charges_during_cd" : "deduct_during_cd";
  if (duringSnakeKey in raw) out.duringCd = raw[duringSnakeKey];
  else if ("duringCd" in raw) out.duringCd = raw.duringCd;

  if ("charges_gl" in raw) out.chargesGl = raw.charges_gl;
  else if ("chargesGl" in raw) out.chargesGl = raw.chargesGl;

  if (kind === "loan") {
    const refundable = "is_refundable" in raw ? raw.is_refundable : raw.isRefundable;
    if (refundable !== undefined) out.isRefundable = refundable === 1 ? true : refundable === 0 ? false : refundable;

    const adjustable = "is_adjustable" in raw ? raw.is_adjustable : raw.isAdjustable;
    if (adjustable !== undefined) out.isAdjustable = adjustable === 1 ? true : adjustable === 0 ? false : adjustable;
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
