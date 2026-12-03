import { NextResponse } from "next/server";

import {
  getMemberKycFile,
  uploadMemberKycFile,
} from "@/features/onboarding/member-kyc/services/member-kyc.service";
import { listMembers } from "@/features/onboarding/member-registration/services/member.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import {
  requireSessionUser,
  resolveBranchFilter as scopedBranch,
} from "@/lib/auth/bff-scope";
import { withRequestSessionCache } from "@/lib/auth/session";

const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "application/pdf",
]);
const ALLOWED_EXT = /\.(jpg|jpeg|png|pdf)$/i;

function isAllowedKycFile(file: File): boolean {
  const mime = file.type.trim().toLowerCase();
  if (mime) return ALLOWED_TYPES.has(mime);
  return ALLOWED_EXT.test(file.name);
}

const SAFE_PATH =
  /^kyc\/([1-9]\d*)\/([A-Za-z0-9._-]+)\.(jpg|jpeg|png|pdf)$/i;

function validationError(message: string): ApiError {
  return new ApiError({
    message,
    status: 422,
    code: "VALIDATION",
  });
}

function parseSafePath(relative: string): { memberId: number; path: string } {
  if (!relative || relative.includes("..")) {
    throw new ApiError({
      message: "Invalid file",
      status: 404,
      code: "NOT_FOUND",
    });
  }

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

  return { memberId, path: relative };
}

async function assertMemberBranch(
  memberId: number,
  branchId: number | undefined,
): Promise<void> {
  if (branchId == null) return;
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

export async function POST(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      const user = await requireSessionUser();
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

      await assertMemberBranch(memberId, scopedBranch(user, undefined));

      if (!isAllowedKycFile(file)) {
        throw validationError("Use a JPG, PNG, or PDF");
      }
      if (file.size <= 0 || file.size > MAX_BYTES) {
        throw validationError("Image must be 2 MB or smaller");
      }

      const uploaded = await uploadMemberKycFile(memberId, file);

      return NextResponse.json({
        success: true,
        message: uploaded.message,
        data: {
          path: uploaded.path,
          ...(uploaded.url ? { url: uploaded.url } : {}),
          ...(uploaded.scanStatus ? { scan_status: uploaded.scanStatus } : {}),
        },
      });
    } catch (error) {
      return toBffErrorResponse(error);
    }
  });
}

export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      const user = await requireSessionUser();
      const rawPath = new URL(request.url).searchParams.get("path") ?? "";
      const { memberId, path } = parseSafePath(rawPath);

      await assertMemberBranch(memberId, scopedBranch(user, undefined));

      const file = await getMemberKycFile(memberId, path);

      return new NextResponse(file.body, {
        headers: {
          "Content-Type": file.contentType,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch (error) {
      return toBffErrorResponse(error);
    }
  });
}
