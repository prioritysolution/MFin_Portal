import { NextResponse } from "next/server";
import {
  createAcctLedger,
  listAcctLedgers,
  updateAcctLedger,
} from "@/features/master/acct-ledger/services/acct-ledger.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { assertHeadOffice, requireSessionUser } from "@/lib/auth/bff-scope";
import { hasApiCapability } from "@/lib/api/server-capabilities";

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
  try {
    const user = await requireSessionUser();
    const { searchParams } = new URL(request.url);

    const keyword =
      readOptionalText(searchParams.get("keyword")) ??
      readOptionalText(searchParams.get("search"));

    const isActiveRaw =
      searchParams.get("is_active") ?? searchParams.get("status");

    const ledgerType = readOptionalText(searchParams.get("ledger_type"));
    if (ledgerType && (!/^\d+$/.test(ledgerType) || Number(ledgerType) < 1 || Number(ledgerType) > 127)) {
      throw new ApiError({ message: "Invalid ledger type", status: 422, code: "VALIDATION" });
    }

    const categoryId = readOptionalNumber(searchParams.get("categ_id"));
    const useCategoryId = categoryId != null && Number.isSafeInteger(categoryId) && categoryId > 0 && hasApiCapability(user, "ledger_category_id_filter");
    const result = await listAcctLedgers(
      {
        page: readOptionalNumber(searchParams.get("page")),
        perPage: readOptionalNumber(searchParams.get("per_page")),
        ledgerId: readOptionalNumber(searchParams.get("ledger_id")),
        mainhdId: readOptionalNumber(searchParams.get("mainhd_id")),
        keyword,
        ledgerType,
        categId: useCategoryId ? categoryId : undefined,
        categName: useCategoryId ? undefined : readOptionalText(searchParams.get("categ_name")),
        isActive: readOptionalNumber(isActiveRaw),
      },
      request.signal,
    );

    return NextResponse.json({
      success: true,
      message: "Account ledgers retrieved successfully",
      data: { ...result, categoryIdFilterSupported: useCategoryId },
      meta: result.meta,
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireSessionUser();
    assertHeadOffice(user);
    const body = (await request.json()) as Record<string, unknown>;
    const action = body.action === "update" ? "update" : "create";

    if (action === "update") {
      const { action: _a, ...rest } = body;
      const item = await updateAcctLedger(rest);
      return NextResponse.json({
        success: true,
        message: "Account ledger updated successfully",
        data: item,
      });
    }

    const { action: _a, ...rest } = body;
    const item = await createAcctLedger(rest);
    return NextResponse.json(
      {
        success: true,
        message: "Account ledger created successfully",
        data: item,
      },
      { status: 201 },
    );
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
