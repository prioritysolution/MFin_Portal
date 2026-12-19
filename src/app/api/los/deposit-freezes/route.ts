import { NextResponse } from "next/server";
import {
  addLoanApplicationDepositFreeze,
  editLoanApplicationDepositFreeze,
  listLoanApplicationDepositFreezes,
  releaseLoanApplicationDepositFreeze,
} from "@/features/los/services/los.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser } from "@/lib/auth/bff-scope";
import { depositFreezeAddSchema, depositFreezeEditSchema, depositFreezeQuerySchema, depositFreezeReleaseSchema } from "@/features/los/schemas/loan-deposit-freeze.schema";

export async function GET(request: Request) {
  try {
    await requireSessionUser();
    const { searchParams } = new URL(request.url);
    const query = depositFreezeQuerySchema.safeParse(Object.fromEntries(["application_id", "freeze_id", "deposit_account_id"].filter((key) => searchParams.has(key)).map((key) => [key, Number(searchParams.get(key))])));
    if (!query.success) {
      return NextResponse.json(
        { success: false, message: "application_id or freeze_id is required", errors: null, data: null },
        { status: 422 },
      );
    }
    const freezes = await listLoanApplicationDepositFreezes(query.data, request.signal);
    return NextResponse.json({
      success: true,
      message: "Deposit freezes retrieved successfully",
      data: freezes,
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireSessionUser();
    const body = (await request.json()) as Record<string, unknown>;
    const action = body.action;
    delete body.action;

    if (action === "status" || action === "release") {
      const parsed = depositFreezeReleaseSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ success: false, message: "Invalid deposit lien release", errors: parsed.error.flatten(), data: null }, { status: 422 });
      const item = await releaseLoanApplicationDepositFreeze(parsed.data);
      return NextResponse.json({
        success: true,
        message: "Deposit freeze released successfully",
        data: item,
      });
    }

    if (action === "edit") {
      const parsed = depositFreezeEditSchema.safeParse(body);
      if (!parsed.success) return NextResponse.json({ success: false, message: "Invalid deposit lien edit", errors: parsed.error.flatten(), data: null }, { status: 422 });
      const item = await editLoanApplicationDepositFreeze(parsed.data);
      return NextResponse.json({ success: true, message: "Deposit freeze updated successfully", data: item });
    }
    if (action != null && action !== "add") return NextResponse.json({ success: false, message: "Unsupported deposit lien action", errors: null, data: null }, { status: 422 });
    const parsed = depositFreezeAddSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ success: false, message: "Invalid deposit lien", errors: parsed.error.flatten(), data: null }, { status: 422 });
    const item = await addLoanApplicationDepositFreeze(parsed.data);
    return NextResponse.json(
      {
        success: true,
        message: "Deposit freeze added successfully",
        data: item,
      },
      { status: 201 },
    );
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
