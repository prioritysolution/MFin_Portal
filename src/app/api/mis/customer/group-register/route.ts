import { NextResponse } from "next/server";
import { listGroupRegister } from "@/features/mis/group-register/group-register.service";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const branch = resolveBranchFilter(user, params.branch_id ? Number(params.branch_id) : undefined);
    const data = await listGroupRegister({ ...params, branch_id: branch }, request.signal);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
