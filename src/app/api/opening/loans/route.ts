import { NextResponse } from "next/server";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { isApiError } from "@/lib/api/errors";
import {
  deleteLoans,
  finalizeLoans,
  listLoans,
  saveLoan,
} from "@/features/legacy-opening/services/opening-loan.service";

function optionalBranchId(value: unknown): number | undefined {
  if (value == null || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parsePositiveId(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value > 0) return value;
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    const parsed = Number(value.trim());
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const parsed = parsePositiveId(item);
      if (parsed != null) return parsed;
    }
  }
  return null;
}

function extractOpeningIdFromError(error: unknown): number | null {
  if (!isApiError(error) || !error.details || typeof error.details !== "object") return null;
  const details = error.details as Record<string, unknown>;
  const direct = parsePositiveId(details.opening_id);
  if (direct != null) return direct;
  if (details.fieldErrors && typeof details.fieldErrors === "object") {
    return parsePositiveId((details.fieldErrors as Record<string, unknown>).opening_id);
  }
  return null;
}

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const params = new URL(request.url).searchParams;
    const ids = params.getAll("opening_ids[]");
    const branchId = resolveBranchFilter(user, optionalBranchId(params.get("branch_id")));
    return NextResponse.json({
      success: true,
      data: await listLoans({
        ...Object.fromEntries(params),
        ...(branchId != null ? { branch_id: branchId } : {}),
        ...(ids.length ? { "opening_ids[]": ids } : {}),
      }),
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json({ success: false, message: "Invalid action" }, { status: 422 });
    }
    const { action, ...data } = body as Record<string, unknown>;
    if (action === "save") return NextResponse.json({ success: true, data: await saveLoan(data) });
    if (action === "delete") return NextResponse.json({ success: true, data: await deleteLoans(data) });
    if (action === "finalize") {
      const requestedBranch = optionalBranchId(data.branch_id);
      if (!user.isHead && !user.isAdmin && requestedBranch != null) {
        resolveBranchFilter(user, requestedBranch);
      }
      const branchId = (user.isHead || user.isAdmin) && requestedBranch != null ? requestedBranch : undefined;
      return NextResponse.json({
        success: true,
        data: await finalizeLoans({
          opening_ids: data.opening_ids,
          ...(branchId != null ? { branch_id: branchId } : {}),
        }),
      });
    }
    return NextResponse.json({ success: false, message: "Invalid action" }, { status: 422 });
  } catch (error) {
    const response = toBffErrorResponse(error);
    const affectedOpeningId = extractOpeningIdFromError(error);
    if (affectedOpeningId == null) return response;

    const payload = (await response.json().catch(() => null)) as Record<string, unknown> | null;
    if (!payload) return response;
    const existingErrors =
      payload.errors && typeof payload.errors === "object" && !Array.isArray(payload.errors)
        ? (payload.errors as Record<string, unknown>)
        : {};
    return NextResponse.json(
      {
        ...payload,
        errors: {
          ...existingErrors,
          opening_id: affectedOpeningId,
        },
      },
      { status: response.status },
    );
  }
}
