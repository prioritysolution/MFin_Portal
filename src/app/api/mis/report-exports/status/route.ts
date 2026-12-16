import { NextResponse } from "next/server";
import { exportIdSchema, reportExportStatus } from "@/features/mis/customer-reports/report-export.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";

export async function GET(request: Request) {
  try {
    const id = exportIdSchema.safeParse(new URL(request.url).searchParams.get("export_id"));
    if (!id.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid export ID" });
    const data = await reportExportStatus(id.data, request.signal);
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "private, no-store", "Retry-After": String(data.retryAfter) } });
  } catch (error) { const response = toBffErrorResponse(error); response.headers.set("Cache-Control", "private, no-store"); return response; }
}
