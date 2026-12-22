import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { fetchGroupAdmissionFeeOptions } from "@/features/onboarding/group-management/services/group.service";

export async function GET(request: Request) {
  try {
    await requireSessionUser();
    const data = await fetchGroupAdmissionFeeOptions(request.signal);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
