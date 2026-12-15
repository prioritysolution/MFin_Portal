import { NextResponse } from "next/server";
import {
  actOnFinanceApproval,
  listFinanceApprovals,
} from "@/features/finance-approval/services/finance-approval.service";
import type { FinanceApprovalItemType } from "@/features/finance-approval/types/finance-approval.types";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";

function readOptionalNumber(raw: string | null): number | undefined {
  if (raw == null || raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function readOptionalText(raw: string | null): string | undefined {
  const value = raw?.trim() ?? "";
  return value || undefined;
}

function readItemType(raw: string | null): FinanceApprovalItemType | undefined {
  const value = raw?.trim();
  return value ? (value as FinanceApprovalItemType) : undefined;
}

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const { searchParams } = new URL(request.url);
    const data = await listFinanceApprovals({
      itemType: readItemType(searchParams.get("item_type")),
      branchId: resolveBranchFilter(
        user,
        readOptionalNumber(searchParams.get("branch_id")),
      ),
      keyword: readOptionalText(searchParams.get("keyword")),
      page: readOptionalNumber(searchParams.get("page")),
      perPage: readOptionalNumber(searchParams.get("per_page")),
    }, undefined, request.signal);
    return NextResponse.json({
      success: true,
      message: "Finance approvals retrieved successfully",
      data,
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireSessionUser();
    const body = (await request.json()) as Record<string, unknown>;
    const result = await actOnFinanceApproval({
      itemType: body.itemType as FinanceApprovalItemType,
      recordId: body.recordId as number,
      approve: body.approve as boolean,
      remarks: typeof body.remarks === "string" ? body.remarks : undefined,
    });
    return NextResponse.json({
      success: true,
      message: result.message,
      data: result.data,
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
