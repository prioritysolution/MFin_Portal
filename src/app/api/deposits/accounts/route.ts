import { withRequestSessionCache } from "@/lib/auth/session";
import { resolveBranchFilter as scopedBranch } from "@/lib/auth/bff-scope";
import { NextResponse } from "next/server";
import { SAVINGS_DEPOSIT_TYPE } from "@/features/deposits/savings/deposit-account.constants";
import {
  assertDepositAccountInScope,
  changeDepositAccountStatus,
  closeDepositAccount,
  createDepositAccount,
  listDepositAccounts,
  updateDepositAccount,
  syncDepositAccountMembers,
  viewDepositAccount,
} from "@/features/deposits/savings/services/deposit-account.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { hasApiCapability } from "@/lib/api/server-capabilities";
import { ApiError } from "@/lib/api/errors";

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

function readClosed(raw: string | null): boolean | undefined {
  if (raw == null || raw === "") return undefined;
  if (raw === "1" || raw === "true") return true;
  if (raw === "0" || raw === "false") return false;
  return undefined;
}

export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
  try {
    const user = await requireSessionUser();
    const { searchParams } = new URL(request.url);
    const search =
      readOptionalText(searchParams.get("search")) ??
      readOptionalText(searchParams.get("keyword"));

    const requestedType = readOptionalNumber(searchParams.get("deposit_type_cd"));
    const allTypes = searchParams.get("all_types") === "1";
    const exactAccountNo = readOptionalText(searchParams.get("exact_account_no"));
    if (exactAccountNo && exactAccountNo.length > 150) throw new ApiError({ message: "Exact account number is too long", status: 422, code: "VALIDATION" });
    const exactLookupSupported = Boolean(exactAccountNo && hasApiCapability(user, "exact_account_lookup"));
    const result = await listDepositAccounts({
      page: readOptionalNumber(searchParams.get("page")),
      perPage: readOptionalNumber(searchParams.get("per_page")),
      accountId: readOptionalNumber(searchParams.get("account_id")),
      branchId: resolveBranchFilter(
        user,
        readOptionalNumber(searchParams.get("branch_id")),
      ),
      foId: readOptionalNumber(searchParams.get("fo_id")),
      prodTypeCd: readOptionalNumber(searchParams.get("prod_type_cd")),
      schemeId: readOptionalNumber(searchParams.get("scheme_id")),
      depositTypeCd:
        requestedType ?? (allTypes ? undefined : SAVINGS_DEPOSIT_TYPE),
      custTypeCd: readOptionalNumber(searchParams.get("cust_type_cd")),
      memberId: readOptionalNumber(searchParams.get("member_id")),
      groupId: readOptionalNumber(searchParams.get("group_id")),
      opModeCd: readOptionalNumber(searchParams.get("op_mode_cd")),
      statusCd: readOptionalNumber(
        searchParams.get("status_cd") ?? searchParams.get("status"),
      ),
      isClosed: readClosed(searchParams.get("is_closed")),
      fromDate: readOptionalText(searchParams.get("from_date")),
      toDate: readOptionalText(searchParams.get("to_date")),
      search: exactAccountNo ? (exactLookupSupported ? undefined : exactAccountNo) : search,
      exactAccountNo: exactLookupSupported ? exactAccountNo : undefined,
    }, request.signal);

    return NextResponse.json({
      success: true,
      message: "Deposit accounts retrieved successfully",
      data: { ...result, ...(exactAccountNo ? { exactLookupSupported } : {}) },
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
    const user = await requireSessionUser();
    const body = (await request.json()) as Record<string, unknown>;
    const payload = { ...body };
    delete payload.action;
    const branchScope = scopedBranch(user, undefined);
    if (typeof payload.accountId === "number") {
      await assertDepositAccountInScope(payload.accountId, branchScope);
    }

    if (body.action === "status") {
      const item = await changeDepositAccountStatus(payload);
      return NextResponse.json({
        success: true,
        message: "Deposit account status updated",
        data: item,
      });
    }

    if (body.action === "sync-members") {
      const res = await syncDepositAccountMembers(Number(payload.accountId));
      return NextResponse.json({
        success: true,
        message: res.message,
        data: res.members,
      });
    }

    if (body.action === "close") {
      const accountId = Number(payload.accountId);
      if (!Number.isInteger(accountId) || accountId <= 0) throw new ApiError({ status: 422, code: "VALIDATION", message: "Valid account is required" });
      const account = await viewDepositAccount(accountId, 1, request.signal);
      if (!user.isHead && !user.isAdmin && (user.branchId == null || account.branchId !== user.branchId)) throw new ApiError({ status: 404, code: "NOT_FOUND", message: "Deposit account not found" });
      if (account.depositTypeCd === SAVINGS_DEPOSIT_TYPE) throw new ApiError({ status: 422, code: "VALIDATION", message: "Savings account closure is not available until the payout and approval workflow is implemented." });
      const item = await closeDepositAccount(payload);
      return NextResponse.json({
        success: true,
        message: "Deposit account closed",
        data: item,
      });
    }

    if (body.action === "update" || typeof payload.accountId === "number") {
      if (branchScope != null && payload.branchId != null) {
        payload.branchId = branchScope;
      }
      const result = await updateDepositAccount(payload);
      return NextResponse.json({
        success: true,
        message: "Deposit account updated",
        data: result,
      });
    }

    if (branchScope != null) payload.branchId = branchScope;
    const result = await createDepositAccount(payload);
    return NextResponse.json(
      {
        success: true,
        message: "Deposit account created",
        data: result,
      },
      { status: 201 },
    );
  } catch (error) {
    return toBffErrorResponse(error);
  }

  });
}
