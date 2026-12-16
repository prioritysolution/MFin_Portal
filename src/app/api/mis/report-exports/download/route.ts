import { exportIdSchema, downloadReportExport } from "@/features/mis/customer-reports/report-export.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";

export async function GET(request: Request) {
  try {
    const id = exportIdSchema.safeParse(new URL(request.url).searchParams.get("export_id"));
    if (!id.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid export ID" });
    const file = await downloadReportExport(id.data, request.signal);
    const extension = file.contentType === "application/pdf" ? "pdf" : "xlsx";
    return new Response(file.data, { headers: { "Content-Type": file.contentType, "Content-Disposition": file.contentDisposition ?? `attachment; filename="report.${extension}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) { const response = toBffErrorResponse(error); response.headers.set("Cache-Control", "private, no-store"); return response; }
}
