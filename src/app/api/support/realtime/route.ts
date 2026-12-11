import { NextResponse } from "next/server";
import { getSupportRealtime } from "@/features/support/services/support-realtime.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser } from "@/lib/auth/bff-scope";

export async function GET(request: Request) {
  try {
    await requireSessionUser();
    const number = new URL(request.url).searchParams.get("number");
    const result = await getSupportRealtime(number, request.signal);
    return NextResponse.json(result.body, { status: result.status, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
