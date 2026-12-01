import { NextResponse } from "next/server";
import {
  listChargeBands,
  writeChargeBand,
} from "@/features/master/deposit-interest/services/deposit-charge-band.service";
import { assertHeadOffice, requireSessionUser } from "@/lib/auth/bff-scope";
import { sanitizeClientErrors, toBffErrorResponse } from "@/lib/api/bff-response";
import { isApiError } from "@/lib/api/errors";

async function chargeBandError(error: unknown) {
  const response = toBffErrorResponse(error);
  if (!isApiError(error) || error.status !== 404) return response;
  const payload = await response.json();
  return NextResponse.json({ ...payload, errors: sanitizeClientErrors(error.details) }, { status: 404 });
}

function readOptionalNumber(raw: string | null): number | undefined {
  if (raw == null || raw.trim() === "") return undefined;
  const num = Number(raw);
  return Number.isFinite(num) ? num : undefined;
}

export async function GET(request: Request) {
  try {
    await requireSessionUser();
    const params = new URL(request.url).searchParams;

    const result = await listChargeBands({
      scheme_id: readOptionalNumber(params.get("scheme_id")),
      slab_id: readOptionalNumber(params.get("slab_id")),
      band_id: readOptionalNumber(params.get("band_id")),
      is_active: readOptionalNumber(params.get("is_active")),
      page: readOptionalNumber(params.get("page")),
      per_page: readOptionalNumber(params.get("per_page")),
    });

    return NextResponse.json({
      success: true,
      message: "Charge bands retrieved",
      data: result,
    });
  } catch (error) {
    return chargeBandError(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    assertHeadOffice(user);
    const body = (await request.json()) as Record<string, unknown>;
    const result = await writeChargeBand(body);
    return NextResponse.json(
      { success: true, message: "Charge band saved", data: result },
      { status: body.action === "add" ? 201 : 200 },
    );
  } catch (error) {
    return chargeBandError(error);
  }
}
