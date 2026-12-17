import { NextResponse } from "next/server";
import { withRequestSessionCache } from "@/lib/auth/session";
import { requireSessionUser } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import {
  createLoanPurpose,
  listLoanPurposes,
  updateLoanPurpose,
} from "@/features/master/loan-purposes/services/loan-purposes.service";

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

export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      await requireSessionUser();
      const { searchParams } = new URL(request.url);
      const isActiveRaw =
        searchParams.get("is_active") ?? searchParams.get("status");
      const parsedActive =
        isActiveRaw === "0" ? 0 : isActiveRaw === "1" ? 1 : undefined;

      const result = await listLoanPurposes(
        {
          page: readOptionalNumber(searchParams.get("page")),
          perPage: readOptionalNumber(searchParams.get("per_page")),
          purposeId: readOptionalNumber(searchParams.get("purpose_id")),
          keyword:
            readOptionalText(searchParams.get("keyword")) ??
            readOptionalText(searchParams.get("search")),
          isActive: parsedActive,
        },
        request.signal,
      );

      return NextResponse.json({
        success: true,
        message: "Loan purposes retrieved successfully",
        data: result,
        meta: result.meta,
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
      const body = (await request.json()) as Record<string, unknown>;
      const isEdit =
        body.action === "edit" ||
        typeof body.purposeId === "number" ||
        typeof body.purpose_id === "number";

      if (isEdit) {
        const item = await updateLoanPurpose({
          purposeId:
            typeof body.purposeId === "number"
              ? body.purposeId
              : body.purpose_id,
          purposeName: body.purposeName ?? body.purpose_name,
          purpCate:
            body.purpCate !== undefined ? body.purpCate : (body.purp_cate ?? null),
          projectRequired:
            body.projectRequired !== undefined
              ? body.projectRequired
              : body.project_required,
          verificationRequired:
            body.verificationRequired !== undefined
              ? body.verificationRequired
              : body.verification_required,
          isActive:
            body.isActive !== undefined ? body.isActive : body.is_active,
        });

        return NextResponse.json({
          success: true,
          message: "Loan purpose updated successfully",
          data: item,
        });
      }

      const item = await createLoanPurpose({
        purposeName: body.purposeName ?? body.purpose_name,
        purpCate:
          body.purpCate !== undefined ? body.purpCate : (body.purp_cate ?? null),
        projectRequired:
          body.projectRequired !== undefined
            ? body.projectRequired
            : body.project_required,
        verificationRequired:
          body.verificationRequired !== undefined
            ? body.verificationRequired
            : body.verification_required,
        isActive:
          body.isActive !== undefined ? body.isActive : (body.is_active ?? true),
      });

      return NextResponse.json(
        {
          success: true,
          message: "Loan purpose created successfully",
          data: item,
        },
        { status: 201 },
      );
    } catch (error) {
      return toBffErrorResponse(error);
    }
  });
}
