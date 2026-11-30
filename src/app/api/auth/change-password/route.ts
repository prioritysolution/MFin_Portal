import { NextResponse } from "next/server";
import { changePasswordWithLaravel } from "@/features/auth/services/auth-service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { isApiError } from "@/lib/api/errors";
import { clearAuthSession } from "@/lib/auth/session";

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ success: false, message: "Validation failed", errors: null, data: null }, { status: 422 });
    }
    const input = body as Record<string, unknown>;
    if (typeof input.current_password !== "string" || typeof input.new_password !== "string" || typeof input.new_password_confirmation !== "string") {
      return NextResponse.json({ success: false, message: "Validation failed", errors: null, data: null }, { status: 422 });
    }
    await changePasswordWithLaravel({
      current_password: input.current_password,
      new_password: input.new_password,
      new_password_confirmation: input.new_password_confirmation,
    });
    return NextResponse.json({ success: true, message: "Password changed successfully", data: null });
  } catch (error) {
    if (isApiError(error) && error.isUnauthorized) await clearAuthSession();
    return toBffErrorResponse(error);
  }
}
