import { NextResponse } from "next/server";
import { exportReport, listReport } from "@/features/mis/customer-reports/report.service";
import type { ReportKind } from "@/features/mis/customer-reports/report.types";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";

const kinds: ReportKind[] = ["group-members", "new-customers", "savings-collection", "loan-collection", "collection-summary"];
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request, context: { params: Promise<{ kind: string }> }) {
  try {
    const { kind } = await context.params;
    if (!kinds.includes(kind as ReportKind)) return NextResponse.json({ success: false, message: "Not found" }, { status: 404, headers });
    const user = await requireSessionUser();
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const branch = resolveBranchFilter(user, params.branch_id ? Number(params.branch_id) : undefined);
    if (params.format && params.format !== "json") {
      if ((params.format !== "xlsx" && params.format !== "pdf") || (params.export_scope && params.export_scope !== "all" && params.export_scope !== "page")) return NextResponse.json({ success: false, message: "Invalid export format or scope" }, { status: 422, headers });
      const file = await exportReport(kind as ReportKind, { ...params, branch_id: branch }, params.format, params.export_scope === "page" ? "page" : "all", request.signal);
      if (file.contentType !== (params.format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")) throw new Error("Unexpected report file type");
      return new Response(file.data, { headers: { ...headers, "Content-Type": file.contentType, "Content-Disposition": file.contentDisposition ?? `attachment; filename="${kind}.${params.format}"`, "X-Content-Type-Options": "nosniff" } });
    }
    const data = await listReport(kind as ReportKind, { ...params, branch_id: branch }, request.signal);
    return NextResponse.json({ success: true, data }, { headers });
  } catch (error) { const response = toBffErrorResponse(error); response.headers.set("Cache-Control", "private, no-store"); return response; }
}
