import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth/bff-scope";
import { withRequestSessionCache } from "@/lib/auth/session";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { editAgentCommission, listAgentCommissions } from "@/features/master/agent-commission/agent-commission.service";
const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      await requireSessionUser();
      const data = await listAgentCommissions(Object.fromEntries(new URL(request.url).searchParams), request.signal);
      return NextResponse.json({ success: true, data }, { headers });
    } catch (error) {
      const response = toBffErrorResponse(error);
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    }
  });
}
export async function POST(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      await requireSessionUser();
      const data = await editAgentCommission(await request.json().catch(() => null), request.signal);
      return NextResponse.json({ success: true, data }, { headers });
    } catch (error) {
      const response = toBffErrorResponse(error);
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    }
  });
}
