import { NextResponse } from "next/server";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/api/endpoints";
import { ApiError } from "@/lib/api/errors";
import { requireAuthSession } from "@/lib/auth/bff-scope";

const SPECIMEN_PATH = /^specimen\/([1-9]\d{0,9})\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.(jpg|png)$/;
const MAX_BYTES = 2 * 1024 * 1024;

export async function POST(request: Request) {
  try {
    const { token } = await requireAuthSession();
    const form = await request.formData().catch(() => {
      throw new ApiError({ message: "Send the account and image as multipart form data", status: 422, code: "VALIDATION" });
    });
    const accountId = form.get("account_id");
    const file = form.get("file");
    if (typeof accountId !== "string" || !/^[1-9]\d{0,9}$/.test(accountId) ||
        Number(accountId) > 2147483647 || !(file instanceof File)) {
      throw new ApiError({ message: "Account and image are required", status: 422, code: "VALIDATION" });
    }
    if (file.type !== "image/jpeg" && file.type !== "image/png") {
      throw new ApiError({ message: "Use a JPG or PNG image", status: 422, code: "VALIDATION" });
    }
    if (file.size === 0 || file.size > MAX_BYTES) {
      throw new ApiError({ message: "Image must be 2 MB or smaller", status: 422, code: "VALIDATION" });
    }

    const body = new FormData();
    body.set("account_id", accountId);
    body.set("file", file);
    const data = await api.post<{ path: string }>(endpoints.depositAccount.signatoryFileUpload, body, {
      accessToken: token,
      signal: request.signal,
    });
    if (typeof data?.path !== "string" || SPECIMEN_PATH.exec(data.path)?.[1] !== accountId) {
      throw new ApiError({ message: "Invalid specimen upload response", status: 502, code: "SERVER" });
    }
    return NextResponse.json({ success: true, message: "Image uploaded", data });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}

export async function GET(request: Request) {
  try {
    const { token } = await requireAuthSession();
    const path = new URL(request.url).searchParams.get("path") ?? "";
    const match = SPECIMEN_PATH.exec(path);
    if (!match || Number(match[1]) > 2147483647) {
      throw new ApiError({ message: "Specimen image not found", status: 404, code: "NOT_FOUND" });
    }

    const image = await api.get<{ data: ArrayBuffer; contentType: string }>(endpoints.depositAccount.signatoryFileGet, {
      searchParams: { account_id: match[1], path },
      accessToken: token,
      responseType: "image",
      signal: request.signal,
    });
    return new NextResponse(image.data, {
      headers: {
        "Content-Type": image.contentType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
