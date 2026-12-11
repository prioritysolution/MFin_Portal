import { NextResponse } from "next/server";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser } from "@/lib/auth/bff-scope";
import {
  addOpeningLedgerBalance,
  deleteOpeningLedgerBalances,
  editOpeningLedgerBalance,
  listOpeningLedgerBalances,
  saveOpeningLedgerBalances,
} from "@/features/legacy-opening/services/opening-ledger.service";

export async function GET(request: Request) {
  try {
    await requireSessionUser();
    const params = Object.fromEntries(new URL(request.url).searchParams);
    const data = await listOpeningLedgerBalances(params, request.signal);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireSessionUser();
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || !("action" in body)) {
      return NextResponse.json(
        { success: false, message: "Invalid action" },
        { status: 422 },
      );
    }
    const { action, ...payload } = body as Record<string, unknown>;
    if (action === "add") {
      return NextResponse.json({
        success: true,
        data: await addOpeningLedgerBalance(payload),
      });
    }
    if (action === "edit") {
      return NextResponse.json({
        success: true,
        data: await editOpeningLedgerBalance(payload),
      });
    }
    if (action === "save") {
      return NextResponse.json({
        success: true,
        data: await saveOpeningLedgerBalances(payload),
      });
    }
    if (action === "delete") {
      return NextResponse.json({
        success: true,
        data: await deleteOpeningLedgerBalances(payload),
      });
    }
    return NextResponse.json(
      { success: false, message: "Invalid action" },
      { status: 422 },
    );
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
