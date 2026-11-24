import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { listApplOptionsBatch } from "@/features/master/appl-options/services/appl-options.service";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    await requireSessionUser();
    const params = new URL(request.url).searchParams;
    const rawIds = params.getAll("opt_grp_ids[]");
    const ids = rawIds.map(Number);
    const activeValues = params.getAll("include_inactive");
    const active = activeValues[0]?.toLowerCase();
    if (rawIds.length < 1 || rawIds.length > 20 || rawIds.some((id) => !/^\d+$/.test(id)) || ids.some((id) => !Number.isInteger(id) || id < 1 || id > 32767) || new Set(ids).size !== ids.length || activeValues.length > 1 || (active !== undefined && !["true", "false", "1", "0"].includes(active))) {
      return NextResponse.json({ success: false, message: "Invalid option groups or include_inactive" }, { status: 422, headers });
    }
    return NextResponse.json({ success: true, data: await listApplOptionsBatch(ids, active === "true" || active === "1") }, { headers });
  } catch (error) {
    const response = toBffErrorResponse(error);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}
