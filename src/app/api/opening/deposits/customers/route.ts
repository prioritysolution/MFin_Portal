import { NextResponse } from "next/server";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { hasApiCapability } from "@/lib/api/server-capabilities";
import { ApiError } from "@/lib/api/errors";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { listOpeningCustomers } from "@/features/legacy-opening/services/opening-deposit.service";

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const params = new URL(request.url).searchParams;
    const exact = params.get("exact_code")?.trim() || undefined;
    if (exact && exact.length > 150) throw new ApiError({ message: "Exact code is too long", status: 422, code: "VALIDATION" });
    const supported = Boolean(exact && hasApiCapability(user, params.get("cust_type_cd") === "1" ? "exact_group_lookup" : "exact_member_lookup"));
    const requestedBranch = params.get("branch_id");
    const branch = resolveBranchFilter(user, requestedBranch ? Number(requestedBranch) : undefined);
    const query = Object.fromEntries(params);
    delete query.exact_code;
    delete query.match_mode;
    if (branch != null) query.branch_id = String(branch);
    if (exact) {
      delete query.keyword;
      if (supported) { query.exact_code = exact; query.match_mode = "exact"; }
      else query.keyword = exact;
    }
    const result = await listOpeningCustomers(query, request.signal);
    return NextResponse.json({ success: true, data: { ...result, ...(exact ? { exactLookupSupported: supported } : {}) } });
  }
  catch (error) { return toBffErrorResponse(error); }
}
