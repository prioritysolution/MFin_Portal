import { NextResponse } from "next/server";
import {
  createLoanInspection,
  editLoanInspection,
  listLoanInspections,
} from "@/features/los/services/los.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { withRequestSessionCache } from "@/lib/auth/session";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_PHOTO_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);
const ALLOWED_PHOTO_EXT = /\.(jpg|jpeg|png|webp)$/i;

function readOptionalNumber(raw: string | null): number | undefined {
  if (raw == null || raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function readOptionalText(raw: string | null): string | undefined {
  if (raw == null) return undefined;
  const trimmed = raw.trim();
  return trimmed === "" ? undefined : trimmed;
}

function isAllowedInspectionPhoto(file: File): boolean {
  const mime = file.type.trim().toLowerCase();
  if (mime) {
    return ALLOWED_PHOTO_TYPES.has(mime);
  }
  return ALLOWED_PHOTO_EXT.test(file.name);
}

function validationError(message: string, fieldErrors?: Record<string, string[]>): ApiError {
  return new ApiError({
    message,
    status: 422,
    code: "VALIDATION",
    details: fieldErrors ? { fieldErrors } : undefined,
  });
}

export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      const user = await requireSessionUser();
      const { searchParams } = new URL(request.url);
      const search =
        readOptionalText(searchParams.get("search")) ??
        readOptionalText(searchParams.get("keyword"));

      const pendingOnlyRaw = searchParams.get("pending_only");
      const pendingOnly =
        pendingOnlyRaw === "1" || pendingOnlyRaw === "true" ? true : undefined;

      const result = await listLoanInspections(
        {
          pending_only: pendingOnly,
          application_id: readOptionalNumber(
            searchParams.get("application_id") ??
              searchParams.get("loan_application_id"),
          ),
          inspection_id: readOptionalNumber(searchParams.get("inspection_id")),
          fo_id: readOptionalNumber(searchParams.get("fo_id")),
          branch_id: resolveBranchFilter(
            user,
            readOptionalNumber(searchParams.get("branch_id")),
          ),
          inspection_result_cd: readOptionalNumber(
            searchParams.get("inspection_result_cd"),
          ),
          from_date: readOptionalText(searchParams.get("from_date")),
          to_date: readOptionalText(searchParams.get("to_date")),
          keyword: search,
          page: readOptionalNumber(searchParams.get("page")),
          per_page: readOptionalNumber(searchParams.get("per_page")),
        },
        request.signal,
      );

      return NextResponse.json({
        success: true,
        message: "Loan inspections retrieved successfully",
        data: result,
        meta: { total: result.total },
      });
    } catch (error) {
      return toBffErrorResponse(error);
    }
  });
}

export async function POST(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      await requireSessionUser();
      const contentType = request.headers.get("content-type") || "";
      if (contentType.includes("multipart/form-data")) {
        const formData = await request.formData();
        const action = formData.get("action");
        formData.delete("action");

        if (formData.has("photo_path")) {
          throw validationError("Direct photo_path upload is prohibited", {
            photo: ["Upload a JPG, JPEG, PNG, or WEBP photograph instead of photo_path."],
          });
        }

        const photoEntry = formData.get("photo");
        if (photoEntry instanceof File) {
          if (!isAllowedInspectionPhoto(photoEntry)) {
            throw validationError("Invalid photograph format", {
              photo: ["Only JPG, JPEG, PNG, or WEBP images are supported."],
            });
          }
          if (photoEntry.size <= 0 || photoEntry.size > MAX_PHOTO_BYTES) {
            throw validationError("Photograph size exceeds 5 MB", {
              photo: ["Photograph must be 5 MB or smaller."],
            });
          }
        } else if (photoEntry !== null) {
          formData.delete("photo");
        }

        if (action === "edit" || formData.has("inspection_id")) {
          const item = await editLoanInspection(formData, request.signal);
          return NextResponse.json({
            success: true,
            message: "Field verification updated successfully",
            data: item,
          });
        }

        const item = await createLoanInspection(formData, request.signal);
        return NextResponse.json(
          {
            success: true,
            message: "Field verification saved successfully",
            data: item,
          },
          { status: 201 },
        );
      }

      const body = (await request.json()) as Record<string, unknown>;
      const action = body.action;
      delete body.action;

      if ("photo_path" in body && body.photo_path != null) {
        throw validationError("Direct photo_path upload is prohibited", {
          photo: ["Upload a JPG, JPEG, PNG, or WEBP photograph instead of photo_path."],
        });
      }

      if (action === "edit" || typeof body.inspection_id === "number") {
        const item = await editLoanInspection(body, request.signal);
        return NextResponse.json({
          success: true,
          message: "Field verification updated successfully",
          data: item,
        });
      }

      const item = await createLoanInspection(body, request.signal);
      return NextResponse.json(
        {
          success: true,
          message: "Field verification saved successfully",
          data: item,
        },
        { status: 201 },
      );
    } catch (error) {
      return toBffErrorResponse(error);
    }
  });
}
