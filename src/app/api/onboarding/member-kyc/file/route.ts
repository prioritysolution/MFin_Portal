import { get, put } from "@vercel/blob";
import { randomUUID } from "crypto";
import { NextResponse } from "next/server";

import { listMembers } from "@/features/onboarding/member-registration/services/member.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import {
  requireSessionUser,
  resolveBranchFilter as scopedBranch,
} from "@/lib/auth/bff-scope";

export const runtime = "nodejs";

const MAX_BYTES = 2 * 1024 * 1024;

const TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "application/pdf": "pdf",
};

const SAFE_PATH =
  /^kyc\/([1-9]\d*)\/([0-9a-f-]{36})\.(jpg|png|pdf)$/;

function validationError(message: string): ApiError {
  return new ApiError({
    message,
    status: 422,
    code: "VALIDATION",
  });
}

/**
 * orgId must come from the authenticated server-side session,
 * never from the request body or query string.
 */
function organizationId(user: unknown): number {
  const value = (user as { orgId?: unknown } | null)?.orgId;
  const id = Number(value);

  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new ApiError({
      message: "Organization context is unavailable",
      status: 403,
      code: "FORBIDDEN",
    });
  }

  return id;
}

async function assertMember(
  memberId: number,
  branchId: number | undefined,
): Promise<void> {
  // Check the member for head-office users too. The Laravel API must
  // enforce the authenticated tenant and branch scope.
  const result = await listMembers({
    memberId,
    branchId,
    perPage: 1,
    page: 1,
  });

  if (!result.items.some((member) => member.memberId === memberId)) {
    throw new ApiError({
      message: "Member not found or access denied",
      status: 403,
      code: "FORBIDDEN",
    });
  }
}

function blobPath(orgId: number, relative: string): string {
  if (!SAFE_PATH.test(relative)) {
    throw new ApiError({
      message: "Invalid file",
      status: 404,
      code: "NOT_FOUND",
    });
  }

  // Organization ID is server-derived, so overlapping member IDs
  // in different tenants do not share a storage namespace.
  return `organizations/${orgId}/${relative}`;
}

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    const orgId = organizationId(user);

    const form = await request.formData();
    const memberId = Number(form.get("member_id"));
    const file = form.get("file");

    if (
      !Number.isSafeInteger(memberId) ||
      memberId <= 0 ||
      !(file instanceof File)
    ) {
      throw validationError("Member and image are required");
    }

    const extension = TYPES[file.type];

    if (!extension) {
      throw validationError("Use a JPG, PNG, or PDF");
    }

    if (file.size <= 0 || file.size > MAX_BYTES) {
      throw validationError("File must be 2 MB or smaller");
    }

    await assertMember(memberId, scopedBranch(user, undefined));

    const relative = `kyc/${memberId}/${randomUUID()}.${extension}`;

    await put(blobPath(orgId, relative), file, {
      access: "private",
      contentType: file.type,
      addRandomSuffix: false,
    });

    return NextResponse.json({
      success: true,
      message: "Image uploaded",
      data: { path: relative },
    });
  } catch (error) {
    // Log only the error type; do not log tokens or document contents.
    console.error("Member KYC upload failed", {
      errorType: error instanceof Error ? error.name : "UnknownError",
    });

    return toBffErrorResponse(error);
  }
}

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const orgId = organizationId(user);

    const relative = new URL(request.url).searchParams.get("path") ?? "";
    const match = SAFE_PATH.exec(relative);

    if (!match) {
      throw new ApiError({
        message: "Invalid file",
        status: 404,
        code: "NOT_FOUND",
      });
    }

    const memberId = Number(match[1]);

    if (!Number.isSafeInteger(memberId) || memberId <= 0) {
      throw new ApiError({
        message: "Invalid file",
        status: 404,
        code: "NOT_FOUND",
      });
    }

    await assertMember(memberId, scopedBranch(user, undefined));

    const result = await get(blobPath(orgId, relative), {
      access: "private",
    });

    if (!result || result.statusCode !== 200) {
      throw new ApiError({
        message: "File not found",
        status: 404,
        code: "NOT_FOUND",
      });
    }

    const extension = match[3];
    const contentType =
      extension === "png"
        ? "image/png"
        : extension === "pdf"
          ? "application/pdf"
          : "image/jpeg";

    return new NextResponse(result.stream, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Member KYC file read failed", {
      errorType: error instanceof Error ? error.name : "UnknownError",
    });

    return toBffErrorResponse(error);
  }
}