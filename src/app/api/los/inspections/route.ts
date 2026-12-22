import { NextResponse } from "next/server";
import { createLoanInspection, editLoanInspection, listLoanInspections } from "@/features/los/services/los.service";
import { INSPECTION_EVIDENCE_LIMIT, validateInspectionEvidence, validateInspectionPhotoFile } from "@/features/los/utils/field-verification";
import { getInspectionStorageError } from "@/features/los/utils/inspection-storage-error";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { withRequestSessionCache } from "@/lib/auth/session";

function readNumber(value: string | null): number | undefined {
  return value && Number.isFinite(Number(value)) ? Number(value) : undefined;
}

function validationError(message: string, field?: string) {
  return new ApiError({
    message, status: 422, code: "VALIDATION",
    details: field ? { fieldErrors: { [field]: [message] } } : undefined,
  });
}

export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      const user = await requireSessionUser();
      const params = new URL(request.url).searchParams;
      const pending = params.get("pending_only");
      const result = await listLoanInspections({
        pending_only: pending === "1" || pending === "true" ? true
          : pending === "0" || pending === "false" ? false : undefined,
        application_id: readNumber(params.get("application_id") ?? params.get("loan_application_id")),
        inspection_id: readNumber(params.get("inspection_id")),
        fo_id: readNumber(params.get("fo_id")),
        branch_id: resolveBranchFilter(user, readNumber(params.get("branch_id"))),
        inspection_result_cd: readNumber(params.get("inspection_result_cd") ?? params.get("result_cd")),
        from_date: params.get("from_date")?.trim() || undefined,
        to_date: params.get("to_date")?.trim() || undefined,
        keyword: params.get("search")?.trim() || params.get("keyword")?.trim() || undefined,
        page: readNumber(params.get("page")),
        per_page: readNumber(params.get("per_page")),
      }, request.signal);
      return NextResponse.json({ success: true, message: "Loan inspections retrieved successfully", data: result, meta: result.meta });
    } catch (error) {
      return toBffErrorResponse(error);
    }
  });
}

export async function POST(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      await requireSessionUser();
      if (request.headers.get("content-type")?.includes("multipart/form-data")) {
        const form = await request.formData();
        const edit = form.get("action") === "edit" || form.has("inspection_id");
        form.delete("action");
        if (Array.from(form.keys()).some((key) => /^(?:photo_path|evidence_files)(?:$|\[)/.test(key))) {
          throw validationError("Upload files instead of supplying stored evidence references");
        }
        const photos = form.getAll("photo");
        if (photos.length > 1 || photos.some((file) => !(file instanceof File) || !validateInspectionPhotoFile(file).valid)) {
          throw validationError("Upload one JPG, PNG, or WEBP photograph up to 5 MB", "photo");
        }
        const evidence = Array.from(form.entries()).filter(([key]) => /^evidence(?:$|\[)/.test(key));
        if (evidence.length > INSPECTION_EVIDENCE_LIMIT || evidence.some(([, file]) => !(file instanceof File) || !validateInspectionEvidence(file).valid)) {
          throw validationError("Upload up to 10 JPG, PNG, WEBP, or PDF files, each up to 5 MB", "evidence");
        }
        const result = await (edit ? editLoanInspection : createLoanInspection)(form, request.signal);
        return NextResponse.json({ success: true, message: "Field verification saved", data: result.data }, { status: result.status });
      }

      const { action, ...body } = await request.json() as Record<string, unknown>;
      if (["photo_path", "evidence_files", "photo", "evidence"].some((key) => key in body)) {
        throw validationError("Use a multipart upload for photos and evidence");
      }
      const edit = action === "edit" || "inspection_id" in body;
      const result = await (edit ? editLoanInspection : createLoanInspection)(body, request.signal);
      return NextResponse.json({ success: true, message: "Field verification saved", data: result.data }, { status: result.status });
    } catch (error) {
      const storageError = getInspectionStorageError(error);
      if (storageError) return NextResponse.json(storageError.body, { status: storageError.status });
      return toBffErrorResponse(error);
    }
  });
}
