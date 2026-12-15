import { NextResponse } from "next/server";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { collectSiSchedules, listSiSchedules } from "@/features/deposits/si-mandate/si-mandate.service";

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const query = Object.fromEntries(new URL(request.url).searchParams);
    const branch = resolveBranchFilter(user, query.branch_id ? Number(query.branch_id) : undefined);
    const data = await listSiSchedules({ ...query, branch_id: branch }, request.signal);
    return NextResponse.json({ success: true, data });
  } catch (error) { return toBffErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const data = await collectSiSchedules(await request.json().catch(() => null));
    return NextResponse.json({ success: true, data });
  } catch (error) { return toBffErrorResponse(error); }
}
