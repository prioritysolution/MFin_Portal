import { NextResponse } from "next/server";
import {
  createCharge,
  listCharges,
  toggleChargeStatus,
  updateCharge,
} from "@/features/master/charges-setup/services/charges-setup.service";
import type { ChargeKind } from "@/features/master/charges-setup/types/charges-setup.types";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { assertHeadOffice, requireSessionUser } from "@/lib/auth/bff-scope";
import { ApiError } from "@/lib/api/errors";
import { normalizeChargePostPayload, readChargeId } from "./charges-setup.payload";

export { normalizeChargePostPayload };

function readOptionalNumber(raw: string | null): number | undefined {
  if (raw == null || raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function readOptionalText(raw: string | null): string | undefined {
  if (raw == null) return undefined;
  const trimmed = raw.trim();
  return trimmed === "" ? undefined : trimmed;
}

function label(kind: ChargeKind): string {
  return kind === "deposit" ? "Deposit charges" : "Loan charges";
}

export async function handleChargesGet(kind: ChargeKind, request: Request) {
  try {
    await requireSessionUser();
    const { searchParams } = new URL(request.url);
    const search =
      readOptionalText(searchParams.get("keyword")) ??
      readOptionalText(searchParams.get("search"));
    const isActiveRaw =
      searchParams.get("is_active") ?? searchParams.get("status");
    const duringRaw =
      kind === "deposit"
        ? (searchParams.get("charges_during_cd") ??
          searchParams.get("chargesDuringCd"))
        : (searchParams.get("deduct_during_cd") ??
          searchParams.get("deductDuringCd"));

    const refundableRaw = searchParams.get("is_refundable");
    const isRefundable =
      kind !== "loan" || refundableRaw == null || refundableRaw === ""
        ? undefined
        : refundableRaw === "1" || refundableRaw === "true";
    const result = await listCharges(
      kind,
      {
        page: readOptionalNumber(searchParams.get("page")),
        perPage: readOptionalNumber(searchParams.get("per_page")),
        chargeId: readOptionalNumber(searchParams.get("charge_id")),
        search,
        figureCd: readOptionalNumber(searchParams.get("figure_cd")),
        duringCd: readOptionalNumber(duringRaw),
        isRefundable,
        isActive: readOptionalNumber(isActiveRaw),
      },
      request.signal,
    );

    return NextResponse.json({
      success: true,
      message: `${label(kind)} retrieved successfully`,
      data: result,
      meta: result.meta,
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}

export async function handleChargesPost(kind: ChargeKind, request: Request) {
  try {
    const user = await requireSessionUser();
    assertHeadOffice(user);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid charge request" });

    if (body.action === "status") {
      const chargeId = readChargeId(body);
      const active = body.is_active ?? body.isActive;
      if (active !== true && active !== false && active !== 1 && active !== 0) {
        throw new ApiError({ status: 422, code: "VALIDATION", message: "is_active must be true, false, 1 or 0" });
      }
      const isActive = active === true || active === 1;
      if (!chargeId) {
        return NextResponse.json(
          { success: false, message: "charge_id is required" },
          { status: 422 },
        );
      }
      const item = await toggleChargeStatus(kind, chargeId, isActive);
      return NextResponse.json({
        success: true,
        message: isActive
          ? `${label(kind)} activated successfully`
          : `${label(kind)} deactivated successfully`,
        data: item,
      });
    }

    const payload = { ...body };
    delete payload.action;
    const normalized = normalizeChargePostPayload(kind, payload);
    const chargeId =
      typeof normalized.chargeId === "number" ? normalized.chargeId : undefined;
    const isUpdate = body.action === "update" || chargeId != null;

    if (isUpdate) {
      const item = await updateCharge(kind, { ...normalized, chargeId });
      return NextResponse.json({
        success: true,
        message: `${label(kind)} updated successfully`,
        data: item,
      });
    }

    const item = await createCharge(kind, normalized);
    return NextResponse.json(
      {
        success: true,
        message: `${label(kind)} created successfully`,
        data: item,
      },
      { status: 201 },
    );
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
