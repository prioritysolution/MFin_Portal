import { NextResponse } from "next/server";
import { exportKinds, submitReportExport, type ExportKind } from "@/features/mis/customer-reports/report-export.service";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    const body: unknown = await request.json().catch((error: unknown) => {
      if (error instanceof SyntaxError) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid JSON request" });
      throw error;
    });
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid export request" });
    const input = body as Record<string, unknown>;
    if (typeof input.kind !== "string" || !exportKinds.includes(input.kind as ExportKind) || (input.format !== "xlsx" && input.format !== "pdf")) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid export report or format" });
    const requestedBranch = input.branch_id == null || input.branch_id === "" ? undefined : Number(input.branch_id);
    const branch = resolveBranchFilter(user, requestedBranch);
    const data = await submitReportExport(input.kind as ExportKind, input.format, { ...input, branch_id: branch }, request.signal);
    return NextResponse.json({ success: true, message: "Report export queued", data }, { status: 202, headers: { "Cache-Control": "private, no-store", "Retry-After": String(data.retryAfter) } });
  } catch (error) { const response = toBffErrorResponse(error); response.headers.set("Cache-Control", "private, no-store"); return response; }
}
