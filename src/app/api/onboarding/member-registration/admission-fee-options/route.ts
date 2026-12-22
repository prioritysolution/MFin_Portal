import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { fetchMemberAdmissionFeeOptions } from "@/features/onboarding/member-registration/services/member.service";

export async function GET(request: Request) {
  try {
    await requireSessionUser();
    return NextResponse.json({ success: true, data: await fetchMemberAdmissionFeeOptions(request.signal) });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
