import { NextResponse } from "next/server";
import { getFinancialCapabilities } from "@/lib/api/verified-financial-writes";
import { toBffErrorResponse } from "@/lib/api/bff-response";

export async function GET(request: Request) {
  try {
    const data = await getFinancialCapabilities(request.signal);
    return NextResponse.json({ success: true, data }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    const response = toBffErrorResponse(error);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}
