import { NextResponse } from "next/server";
import { ApiError, mapStatusToApiErrorCode } from "@/lib/api/errors";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { joinApiUrl } from "@/lib/api/endpoints";
import { requireAuthSession } from "@/lib/auth/bff-scope";
import { env } from "@/lib/config/env";
import { laravelProxyHeaders } from "@/lib/api/laravel-proxy-key";

export async function GET(request: Request) {
  try {
    const session = await requireAuthSession();
    const params = new URL(request.url).searchParams;
    const id = Number(params.get("member_id"));
    const kind = params.get("kind");
    if (!Number.isSafeInteger(id) || id < 1 || (kind !== "photo" && kind !== "signature")) {
      throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid member image request" });
    }
    const url = new URL(joinApiUrl(env.NEXT_PUBLIC_API_BASE_URL, "/api/MemberMediaGet"));
    url.searchParams.set("member_id", String(id));
    url.searchParams.set("kind", kind);
    for (const key of ["account_id", "signatory_id"]) {
      const value = params.get(key);
      if (value != null) {
        const parsed = Number(value);
        if (!Number.isSafeInteger(parsed) || parsed < 1) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid image scope" });
        url.searchParams.set(key, String(parsed));
      }
    }
    const response = await fetch(url, { headers: laravelProxyHeaders({ Authorization: `Bearer ${session.token}`, Accept: "image/jpeg,image/png,image/webp" }),
      cache: "no-store", redirect: "error", signal: AbortSignal.any([request.signal, AbortSignal.timeout(20000)]) });
    if (!response.ok) throw new ApiError({ status: response.status, code: mapStatusToApiErrorCode(response.status), message: "Member image unavailable" });
    const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (!type || !["image/jpeg", "image/png", "image/webp"].includes(type)) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Invalid member image response" });
    return new NextResponse(response.body, { headers: { "Content-Type": type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
