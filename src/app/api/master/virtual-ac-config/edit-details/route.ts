import { NextResponse } from "next/server";
import { assertHeadOffice, requireSessionUser } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { getVirtualConfigEditDetails } from "@/features/master/virtual-ac-config/services/virtual-bank.service";

export async function GET(request: Request) {
  try {
    assertHeadOffice(await requireSessionUser());
    const id = Number(new URL(request.url).searchParams.get("id"));
    if (!Number.isSafeInteger(id) || id < 1) {
      return NextResponse.json({ success: false, message: "Invalid configuration" }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
    }
    const upstream = await getVirtualConfigEditDetails(id);
    const body = await upstream.json();
    if (body?.data && typeof body.data === "object" && !Array.isArray(body.data)) {
      delete body.data.secret_id;
      delete body.data.hex_key;
      delete body.data.hex_iv_key;
    }
    return NextResponse.json(body, { status: upstream.status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    const response = toBffErrorResponse(error);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}
