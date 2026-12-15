import { NextResponse } from "next/server";
import { listPayouts, payPayouts } from "@/features/deposits/interest-payout/payout.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const requested = params.branch_id ? Number(params.branch_id) : undefined;
    const branch = resolveBranchFilter(user, requested);
    const data = await listPayouts({ ...params, branch_id: branch }, request.signal);
    return NextResponse.json({ success: true, data });
  } catch (error) { return toBffErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const result = await payPayouts(await request.json().catch(() => null));
    return NextResponse.json({ success: true, data: result });
  } catch (error) { return toBffErrorResponse(error); }
}
