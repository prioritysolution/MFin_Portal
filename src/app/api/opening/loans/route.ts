import { NextResponse } from "next/server";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";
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
      const branchId = resolveBranchFilter(user, optionalBranchId(data.branch_id));
      return NextResponse.json({
        success: true,
        data: await finalizeLoans({
          ...data,
          ...(branchId != null ? { branch_id: branchId } : {}),
        }),
      });
    }
    return NextResponse.json({ success: false, message: "Invalid action" }, { status: 422 });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
