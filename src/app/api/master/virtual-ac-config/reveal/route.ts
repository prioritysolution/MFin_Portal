import { NextResponse } from "next/server";
import { z } from "zod";
import { assertHeadOffice, requireSessionUser } from "@/lib/auth/bff-scope";
import { clearAuthSession } from "@/lib/auth/session";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { revealVirtualConfig } from "@/features/master/virtual-ac-config/services/virtual-bank.service";

const headers = { "Cache-Control": "private, no-store", "Pragma": "no-cache", "X-Content-Type-Options": "nosniff" };
const schema = z.object({ id: z.number().int().min(1).max(32767), password: z.string().min(1).max(1024) }).strict();

export async function POST(request: Request) {
  try {
    assertHeadOffice(await requireSessionUser());
    const input = schema.safeParse(await request.json());
    if (!input.success) return NextResponse.json({ success: false, code: "invalid_request" }, { status: 400, headers });
    const upstream = await revealVirtualConfig(input.data.id, input.data.password);
    if (upstream.status === 401) await clearAuthSession();
    let body: unknown;
    try { body = await upstream.json(); } catch { body = null; }
    if (!body || typeof body !== "object" || Array.isArray(body)) return NextResponse.json({ success: false, code: upstream.status === 401 ? "invalid_session" : "unexpected_response" }, { status: upstream.status === 401 ? 401 : 502, headers });
    const result = body as Record<string, unknown>;
    if (upstream.ok) {
      const data = result.data;
      if (result.success !== true || !data || typeof data !== "object" || Array.isArray(data)) return NextResponse.json({ success: false, code: "unexpected_response" }, { status: 502, headers });
      const row = data as Record<string, unknown>;
      if (["secret_id", "hex_key", "hex_iv_key"].some((key) => !Object.hasOwn(row, key) || (row[key] !== null && typeof row[key] !== "string"))) return NextResponse.json({ success: false, code: "unexpected_response" }, { status: 502, headers });
      return NextResponse.json({ success: true, data: { secret_id: row.secret_id, hex_key: row.hex_key, hex_iv_key: row.hex_iv_key } }, { headers });
    }
    return NextResponse.json({ success: false, code: typeof result.code === "string" ? result.code : upstream.status === 401 ? "invalid_session" : "request_failed", attempts_remaining: typeof result.attempts_remaining === "number" ? result.attempts_remaining : null }, { status: upstream.status, headers });
  } catch (error) {
    const response = toBffErrorResponse(error);
    if (response.status === 401) await clearAuthSession();
    for (const [key, value] of Object.entries(headers)) response.headers.set(key, value);
    return response;
  }
}
