import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { fetchSavingsEntryOptions } from "@/features/deposits/savings-transaction/services/savings-transaction.service";

export async function GET(request: Request) {
  try {
    await requireSessionUser();
    return NextResponse.json({ success: true, data: await fetchSavingsEntryOptions(request.signal) });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
