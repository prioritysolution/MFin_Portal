import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { exportLoans } from "@/features/legacy-opening/services/opening-loan.service";

function optionalBranchId(value: string | null): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export async function GET(request: Request) {
  try {
    const user = await requireSessionUser();
    const params = new URL(request.url).searchParams;
    const ids = params.getAll("opening_ids[]");
    const branchId = resolveBranchFilter(user, optionalBranchId(params.get("branch_id")));
    const workbook = await exportLoans({
      ...Object.fromEntries(params),
      ...(branchId != null ? { branch_id: branchId } : {}),
      ...(ids.length ? { "opening_ids[]": ids } : {}),
    });
    return new Response(workbook.data, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": workbook.contentDisposition ?? 'attachment; filename="opening-loan-drafts.xlsx"',
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}

