import { NextResponse } from "next/server";
import {
  listAcctDefaults,
  updateAcctDefault,
} from "@/features/master/acct-default/services/acct-default.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { assertHeadOffice, requireSessionUser } from "@/lib/auth/bff-scope";

export async function GET() {
  try {
    await requireSessionUser();
    const settings = await listAcctDefaults();
    return NextResponse.json({
      success: true,
      message: "Default accounting settings retrieved successfully",
      data: settings,
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    assertHeadOffice(user);
    const body: unknown = await request.json();
    const setting = await updateAcctDefault(body);
    return NextResponse.json({
      success: true,
      message: "Default accounting setting updated successfully",
      data: setting,
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
