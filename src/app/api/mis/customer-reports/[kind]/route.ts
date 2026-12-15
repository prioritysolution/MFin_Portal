import { NextResponse } from "next/server";
import { listReport } from "@/features/mis/customer-reports/report.service";
import type { ReportKind } from "@/features/mis/customer-reports/report.types";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";

const kinds: ReportKind[] = ["group-members", "new-customers", "savings-collection"];
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request, context: { params: Promise<{ kind: string }> }) {
  try {
    const { kind } = await context.params;
    if (!kinds.includes(kind as ReportKind)) return NextResponse.json({ success: false, message: "Not found" }, { status: 404, headers });
    const user = await requireSessionUser();
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const branch = resolveBranchFilter(user, params.branch_id ? Number(params.branch_id) : undefined);
    const data = await listReport(kind as ReportKind, { ...params, branch_id: branch }, request.signal);
    return NextResponse.json({ success: true, data }, { headers });
  } catch (error) { const response = toBffErrorResponse(error); response.headers.set("Cache-Control", "private, no-store"); return response; }
}
