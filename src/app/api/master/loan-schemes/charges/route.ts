import { NextResponse } from "next/server";
import {
  listLoanSchemeCharges,
} from "@/features/master/loan-schemes/services/loan-schemes.service";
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

    const result = await listLoanSchemeCharges({
      page: readOptionalNumber(searchParams.get("page")),
      perPage: readOptionalNumber(searchParams.get("per_page")),
      id: readOptionalNumber(searchParams.get("id")),
      schemeId:
        readOptionalNumber(searchParams.get("scheme_id")) ??
        readOptionalNumber(searchParams.get("schemeId")),
      chargeId:
        readOptionalNumber(searchParams.get("charge_id")) ??
        readOptionalNumber(searchParams.get("chargeId")),
      isActive: readOptionalNumber(isActiveRaw),
    });

    return NextResponse.json({
      success: true,
      message: "Loan scheme charges retrieved successfully",
      data: result,
      meta: result.meta,
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}

export async function POST() {
  try {
    const user = await requireSessionUser();
    assertHeadOffice(user);
    return NextResponse.json({ success: false, message: "Scheme charge updates are unavailable. Use the slab charge setup." }, { status: 409 });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
