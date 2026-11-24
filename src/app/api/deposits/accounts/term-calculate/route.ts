import { NextResponse } from "next/server";
import { calculateTermDeposit } from "@/features/deposits/savings/services/deposit-account.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser } from "@/lib/auth/bff-scope";

export async function POST(request: Request) {
  try {
    await requireSessionUser();
    const data = await calculateTermDeposit(await request.json());
    return NextResponse.json({ success: true, message: "Term deposit calculated", data });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
