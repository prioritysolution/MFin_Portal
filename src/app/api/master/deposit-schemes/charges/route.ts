import { NextResponse } from "next/server";
import {
  createDepositSchemeCharge,
  listDepositSchemeCharges,
  updateDepositSchemeCharge,
  toggleDepositSchemeChargeStatus,
} from "@/features/master/deposit-schemes/services/deposit-schemes.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { assertHeadOffice, requireSessionUser } from "@/lib/auth/bff-scope";

function readOptionalNumber(raw: string | null): number | undefined {
  if (raw == null || raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

export async function GET(request: Request) {
  try {
    await requireSessionUser();
    const { searchParams } = new URL(request.url);

    const isActiveRaw =
      searchParams.get("is_active") ?? searchParams.get("status");

    const result = await listDepositSchemeCharges({
      page: readOptionalNumber(searchParams.get("page")),
      perPage: readOptionalNumber(searchParams.get("per_page")),
      id: readOptionalNumber(searchParams.get("id")),
      schemeId:
        readOptionalNumber(searchParams.get("scheme_id")) ??
        readOptionalNumber(searchParams.get("schemeId")),
      chargesId:
        readOptionalNumber(searchParams.get("charges_id")) ??
        readOptionalNumber(searchParams.get("chargesId")),
      isActive: readOptionalNumber(isActiveRaw),
      includeDetails: ["1", "true"].includes(searchParams.get("include_details") ?? ""),
    });

    return NextResponse.json({
      success: true,
      message: "Deposit scheme charges retrieved successfully",
      data: result,
      meta: result.meta,
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    assertHeadOffice(user);
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || !["create", "update", "status"].includes(String(body.action))) {
      return NextResponse.json({ success: false, message: "Invalid action" }, { status: 422 });
    }
    if (body.action === "status") {
      if (typeof body.id !== "number" || !Number.isInteger(body.id) || body.id <= 0 || typeof body.isActive !== "boolean") {
        return NextResponse.json({ success: false, message: "Invalid status request" }, { status: 422 });
      }
      const item = await toggleDepositSchemeChargeStatus(body.id, body.isActive);
      return NextResponse.json({ success: true, data: item });
    }
    const item = body.action === "update"
      ? await updateDepositSchemeCharge(body)
      : await createDepositSchemeCharge(body);
    return NextResponse.json({ success: true, data: item }, { status: body.action === "create" ? 201 : 200 });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
