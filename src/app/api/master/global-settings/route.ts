import { NextResponse } from "next/server";
import {
  listGlobalSettingLanguages,
  listGlobalSettings,
  updateGlobalSetting,
} from "@/features/master/global-settings/services/global-settings.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { assertHeadOffice, requireSessionUser } from "@/lib/auth/bff-scope";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: Request) {
  try {
    await requireSessionUser();
    const { searchParams } = new URL(request.url);
    if (searchParams.get("resource") === "languages") {
      const languages = await listGlobalSettingLanguages(request.signal);
      return NextResponse.json({
        success: true,
        message: "Languages retrieved successfully",
        data: languages,
      }, { headers });
    }
    const settings = await listGlobalSettings(request.signal);
    return NextResponse.json({
      success: true,
      message: "Global settings retrieved successfully",
      data: settings,
    }, { headers });
  } catch (error) {
    const response = toBffErrorResponse(error);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    assertHeadOffice(user);
    const body: unknown = await request.json();
    const setting = await updateGlobalSetting(body);
    return NextResponse.json({
      success: true,
      message: "Global setting updated successfully",
      data: setting,
    }, { headers });
  } catch (error) {
    const response = toBffErrorResponse(error);
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }
}
