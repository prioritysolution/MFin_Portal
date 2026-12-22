import { withRequestSessionCache } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import {
  addSavingsTransaction,
  approveSavingsTransaction,
  listSavingsTransactions,
  getSavingsAccountBalance,
} from "@/features/deposits/savings-transaction/services/savings-transaction.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { groupCollectionIdSchema } from "@/features/deposits/savings-transaction/schemas/savings-group-collection.schema";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { listDepositAccounts } from "@/features/deposits/savings/services/deposit-account.service";

function readOptionalNumber(raw: string | null): number | undefined {
  if (raw == null || raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function readOptionalText(raw: string | null): string | undefined {
  const trimmed = raw?.trim() ?? "";
  return trimmed === "" ? undefined : trimmed;
}

export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
  try {
    const user = await requireSessionUser();
    const { searchParams } = new URL(request.url);
    const collectionGroupId = groupCollectionIdSchema.optional().safeParse(searchParams.get("collection_group_id") ?? undefined);
    if (!collectionGroupId.success) {
      throw new ApiError({ status: 422, code: "VALIDATION", message: "Supply a valid collection group ID." });
    }
    const result = await listSavingsTransactions({
      page: readOptionalNumber(searchParams.get("page")),
      perPage: readOptionalNumber(searchParams.get("per_page")),
      transId: readOptionalNumber(searchParams.get("trans_id")),
      accountId: readOptionalNumber(searchParams.get("account_id")),
      memberId: readOptionalNumber(searchParams.get("member_id")),
      groupId: readOptionalNumber(searchParams.get("group_id")),
      collectionGroupId: collectionGroupId.data,
      branchId: resolveBranchFilter(
        user,
        readOptionalNumber(searchParams.get("branch_id")),
      ),
      foId: readOptionalNumber(searchParams.get("fo_id")),
      depositTypeCd: readOptionalNumber(searchParams.get("deposit_type_cd")),
      transTypeCd: readOptionalNumber(searchParams.get("trans_type_cd")),
      transMode: readOptionalText(searchParams.get("trans_mode")),
      statusCd: readOptionalNumber(
        searchParams.get("status_cd") ?? searchParams.get("status"),
      ),
      fromDate: readOptionalText(searchParams.get("from_date")),
      toDate: readOptionalText(searchParams.get("to_date")),
      search:
        readOptionalText(searchParams.get("search")) ??
        readOptionalText(searchParams.get("keyword")),
    }, request.signal);
    return NextResponse.json({
      success: true,
      message: "Transactions retrieved successfully",
      data: result,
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
    const { action, ...payload } = body;
    if (action !== "add" && action !== "approve") {
      return NextResponse.json({ success: false, message: "Invalid action" }, { status: 422 });
    }
    const branchId = resolveBranchFilter(user, undefined);
    if (action === "approve") {
      const transId = Number(payload.transId);
      if (!Number.isInteger(transId) || transId <= 0) {
        return NextResponse.json({ success: false, message: "A valid transaction is required" }, { status: 422 });
      }
      // The list is creator-scoped for non-admins, so it cannot establish checker access.
      // Laravel checks approval permissions and record scope for every decision.
      if (user.isAdmin) {
        const result = await listSavingsTransactions({ transId, branchId, perPage: 1 }, request.signal);
        if (!result.items.some((item) => item.transId === transId)) {
          return NextResponse.json({ success: false, message: "Transaction not found" }, { status: 404 });
        }
      }
    } else {
      const accountId = Number(payload.accountId);
      if (!Number.isInteger(accountId) || accountId <= 0) {
        return NextResponse.json({ success: false, message: "A valid account is required" }, { status: 422 });
      }
      if (Number(payload.transTypeCd) === 2) {
        // The savings-only balance endpoint enforces withdrawal-read access, account type and branch scope.
        const balance = await getSavingsAccountBalance(accountId, request.signal, true);
        if (balance.accountId !== accountId || balance.isClosed || !balance.canWithdraw) return NextResponse.json({ success: false, message: "Withdrawal is not available for this account" }, { status: 422 });
      } else {
        const result = await listDepositAccounts({ accountId, branchId, perPage: 1 }, request.signal);
        const account = result.items.find((item) => item.accountId === accountId);
        if (!account) return NextResponse.json({ success: false, message: "Deposit account not found" }, { status: 404 });
        if (account.depositTypeCd !== 1 || account.isClosed) return NextResponse.json({ success: false, message: "Only open savings accounts can be used for savings transactions" }, { status: 422 });
      }
    }
    const result =
      action === "approve"
        ? await approveSavingsTransaction(payload)
        : await addSavingsTransaction(payload);
    return NextResponse.json(
      { success: true, message: result.message, data: result.item },
      { status: action === "approve" ? 200 : 201 },
    );
  } catch (error) {
    return toBffErrorResponse(error);
  }

  });
}
