import { NextResponse } from "next/server";
import { exportGroupRegister, listGroupRegister } from "@/features/mis/group-register/group-register.service";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const branch = resolveBranchFilter(user, params.branch_id ? Number(params.branch_id) : undefined);
    if (params.format && params.format !== "json") {
      if ((params.format !== "xlsx" && params.format !== "pdf") || (params.export_scope && params.export_scope !== "all" && params.export_scope !== "page")) return NextResponse.json({ success: false, message: "Invalid export format or scope" }, { status: 422, headers: { "Cache-Control": "private, no-store" } });
      const file = await exportGroupRegister({ ...params, branch_id: branch }, params.format, params.export_scope === "page" ? "page" : "all", request.signal);
      if (file.contentType !== (params.format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")) throw new Error("Unexpected report file type");
      return new Response(file.data, { headers: { "Content-Type": file.contentType, "Content-Disposition": file.contentDisposition ?? `attachment; filename="group-register.${params.format}"`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
    }
    const data = await listGroupRegister({ ...params, branch_id: branch }, request.signal);
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const response = toBffErrorResponse(error); response.headers.set("Cache-Control", "private, no-store"); return response;
  }
}
