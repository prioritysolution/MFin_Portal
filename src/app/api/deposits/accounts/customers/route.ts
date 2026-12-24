import { NextResponse } from "next/server";
import { listDepositCustomers } from "@/features/deposits/savings/services/deposit-account.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { hasApiCapability } from "@/lib/api/server-capabilities";
import { ApiError } from "@/lib/api/errors";

function readOptionalNumber(raw: string | null): number | undefined {
  if (raw == null || raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const { searchParams } = new URL(request.url);
    const kind = searchParams.get("kind") === "group" ? "group" : "member";
    const keyword = searchParams.get("keyword")?.trim() || undefined;
    const exactCode = searchParams.get("exact_code")?.trim() || undefined;
    const savingsSchemeRaw = searchParams.get("savings_scheme_id");
    const termSchemeRaw = searchParams.get("term_scheme_id");
    const unassigned = searchParams.get("unassigned");
    for (const value of [savingsSchemeRaw, termSchemeRaw]) {
      if (value != null && (!/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(Number(value)))) throw new ApiError({ message: "Invalid scheme filter", status: 422, code: "VALIDATION" });
    }
    if ((savingsSchemeRaw && termSchemeRaw) || (kind !== "member" && (savingsSchemeRaw || termSchemeRaw)) || ((savingsSchemeRaw || termSchemeRaw) && (unassigned === "1" || unassigned === "true"))) throw new ApiError({ message: "Invalid customer scheme filter", status: 422, code: "VALIDATION" });
    if (exactCode && exactCode.length > 150) throw new ApiError({ message: "Exact code is too long", status: 422, code: "VALIDATION" });
    const exactLookupSupported = Boolean(exactCode && hasApiCapability(user, kind === "member" ? "exact_member_lookup" : "exact_group_lookup"));

    const result = await listDepositCustomers(
      {
        kind,
        savingsSchemeId: savingsSchemeRaw ? Number(savingsSchemeRaw) : undefined,
        termSchemeId: termSchemeRaw ? Number(termSchemeRaw) : undefined,
        keyword: exactCode && !exactLookupSupported ? exactCode : keyword,
        exactCode: exactLookupSupported ? exactCode : undefined,
        customerId: readOptionalNumber(searchParams.get("customer_id")),
        branchId: resolveBranchFilter(user, readOptionalNumber(searchParams.get("branch_id"))),
        page: readOptionalNumber(searchParams.get("page")),
        perPage: readOptionalNumber(searchParams.get("per_page")) ?? 50,
      },
      request.signal,
    );

    return NextResponse.json({
      success: true,
      message: "Customers retrieved successfully",
      data: searchParams.get("include_meta") === "1" ? { ...result, ...(exactCode ? { exactLookupSupported } : {}) } : result.items,
      meta: result.meta,
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
