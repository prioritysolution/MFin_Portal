import { withRequestSessionCache } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import { getMemberLedger } from "@/features/deposits/member-ledger/services/member-ledger.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";

/** Laravel: GET /api/MemberLedger */
export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
  try {
    const memberId = Number(new URL(request.url).searchParams.get("member_id"));
    if (!Number.isInteger(memberId) || memberId <= 0) {
      return NextResponse.json(
        { success: false, message: "A valid member is required" },
        { status: 422 },
      );
    }
    const includeClosed = new URL(request.url).searchParams.get("include_closed") !== "0";
    const data = await getMemberLedger(memberId, includeClosed, request.signal);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return toBffErrorResponse(error);
  }

  });
}
