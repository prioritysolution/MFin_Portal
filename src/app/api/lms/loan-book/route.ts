import { NextResponse } from "next/server";
import { withRequestSessionCache } from "@/lib/auth/session";
import { listLoanBook } from "@/features/lms/loan-book/services/loan-book.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";

function optNum(raw: string | null): number | undefined {
  if (raw == null || raw === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}

function optBool(raw: string | null): boolean | undefined {
  if (raw == null || raw === "") return undefined;
  if (raw === "1" || raw === "true") return true;
  if (raw === "0" || raw === "false") return false;
  return undefined;
}

function optStr(raw: string | null): string | undefined {
  if (raw == null) return undefined;
  const t = raw.trim();
  return t === "" ? undefined : t;
}

export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      const user = await requireSessionUser();
      const { searchParams } = new URL(request.url);

      const data = await listLoanBook(
        {
          loan_account_id: optNum(searchParams.get("loan_account_id")),
          branch_id: resolveBranchFilter(user, optNum(searchParams.get("branch_id"))),
          group_id: optNum(searchParams.get("group_id")),
          center_id: optNum(searchParams.get("center_id")),
          scheme_id: optNum(searchParams.get("scheme_id")),
          fo_id: optNum(searchParams.get("fo_id")),
          member_id: optNum(searchParams.get("member_id")),
          ln_status_cd: optNum(searchParams.get("ln_status_cd")),
          bucket: optStr(searchParams.get("bucket")),
          is_defaulter: optBool(searchParams.get("is_defaulter")),
          is_npa: optBool(searchParams.get("is_npa")),
          as_on_date: optStr(searchParams.get("as_on_date")),
          keyword: optStr(searchParams.get("keyword") ?? searchParams.get("search")),
          page: optNum(searchParams.get("page")),
          per_page: optNum(searchParams.get("per_page")),
        },
        request.signal,
      );

      return NextResponse.json({
        success: true,
        message: "Loan book retrieved successfully",
        data,
      });
    } catch (error) {
      return toBffErrorResponse(error);
    }
  });
}
