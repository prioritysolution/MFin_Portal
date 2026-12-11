import { NextResponse } from "next/server";
import { authorizeSupportRealtime } from "@/features/support/services/support-realtime.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser } from "@/lib/auth/bff-scope";
import { isApiError } from "@/lib/api/errors";

/** Echo requires `{ auth }` and rejects the usual success envelope. */
export async function POST(request: Request) {
  try {
    await requireSessionUser();
    const body: unknown = await request.json();
    const auth = await authorizeSupportRealtime(body, request.signal);
    return NextResponse.json(auth);
  } catch (error) {
    if ((isApiError(error) && (error.code === "NETWORK" || error.code === "TIMEOUT")) || error instanceof TypeError || (error instanceof DOMException && error.name === "TimeoutError")) {
      return NextResponse.json({ success: false, message: "Support backend unreachable", data: null }, { status: 502 });
    }
    return toBffErrorResponse(error);
  }
}
