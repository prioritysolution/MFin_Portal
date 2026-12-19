import { isDepositThresholdChargeType } from "../constants";
import type {
  ChargeKind,
  ChargeSetup,
  ChargeSetupDto,
  ChargeSetupSaveInput,
} from "../types/charges-setup.types";

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function asActive(value: unknown): boolean {
  return value === true || value === 1 || value === "1";
}

export function mapChargeSetupDto(
  dto: ChargeSetupDto,
  kind: ChargeKind,
): ChargeSetup | null {
  const chargeId = asNumber(dto.charge_id);
  const chargeName = dto.charge_name?.trim() ?? "";
  if (chargeId == null || chargeId < 1 || !chargeName) return null;
  if (kind === "loan" && dto.max_amount != null && dto.max_amount !== "" && asNumber(dto.max_amount) == null) return null;

  const duringDesc =
    kind === "deposit"
      ? (dto.charges_during_desc ?? "")
      : (dto.deduct_during_desc ?? "");

  return {
    chargeId,
    chargeName,
    chargeType: kind === "deposit" ? asNumber(dto.type_cd) : null,
    chargeTypeDesc: kind === "deposit" ? (dto.type_desc ?? "") : "",
    chargeRate: asNumber(dto.charge_rate),
    figureCd: asNumber(dto.figure_cd),
    figureDesc: dto.figure_desc ?? "",
    ...(kind === "loan" ? { maxAmount: asNumber(dto.max_amount) } : {}),
    minBalance: kind === "deposit" ? asNumber(dto.min_balance) : null,
    periodBased: kind === "deposit" ? asNumber(dto.period_based) : null,
    taxPercent: asNumber(dto.tax_prcent) ?? 0,
    duringCd: asNumber(
      kind === "deposit" ? dto.charges_during_cd : dto.deduct_during_cd,
    ),
    duringDesc,
    chargesGl: asNumber(dto.charges_gl),
    chargesGlCode: dto.charges_gl_code ?? null,
    chargesGlName: dto.charges_gl_name ?? null,
    isRefundable: kind === "loan" && asActive(dto.is_refundable),
    isAdjustable: kind === "loan" && dto.is_adjustable != null ? asActive(dto.is_adjustable) : null,
    isActive: asActive(dto.is_active),
    createdBy: asNumber(dto.created_by),
    createdAt: dto.created_at ?? null,
  };
}

export function mapChargeSetupSaveToDto(
  kind: ChargeKind,
  input: ChargeSetupSaveInput,
): Record<string, unknown> {
  const isUpdate = input.chargeId != null;
  const isThresholdDeposit =
    kind === "deposit" &&
    (isDepositThresholdChargeType(input.chargeType) ||
      (input.chargeType === undefined &&
        (input.minBalance !== undefined || input.periodBased !== undefined)));

  const body: Record<string, unknown> = {
    charge_name: input.chargeName.trim(),
  };
  if (input.chargeRate !== undefined && input.figureCd !== undefined) {
    body.charge_rate = input.chargeRate;
    body.figure_cd = input.figureCd;
    body.tax_prcent = input.taxPercent ?? 0;
    if (kind === "loan") {
      body.max_amount = input.maxAmount ?? null;
    }
  }

  if (kind === "deposit") {
    body.charges_during_cd = input.duringCd;
    if (input.chargeType !== undefined) body.type_cd = input.chargeType;
    if (isThresholdDeposit) {
      if (input.minBalance !== undefined) body.min_balance = input.minBalance;
      if (input.periodBased !== undefined) body.period_based = input.periodBased;
    }
  } else {
    body.deduct_during_cd = input.duringCd;
    body.is_refundable = input.isRefundable === true;
    if (input.isAdjustable !== undefined) body.is_adjustable = input.isAdjustable;
  }

  if (isUpdate) {
    body.charge_id = input.chargeId;
    body.charges_gl = input.chargesGl ?? null;
    if (input.isActive != null) body.is_active = input.isActive;
  } else {
    if (kind === "loan" && input.maxAmount != null) body.max_amount = input.maxAmount;
    if (input.chargesGl != null) body.charges_gl = input.chargesGl;
    if (input.isActive != null) body.is_active = input.isActive;
  }

  return body;
}
