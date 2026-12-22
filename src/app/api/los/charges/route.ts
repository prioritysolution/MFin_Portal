import { NextResponse } from "next/server";
import {
  addLoanApplicationCharge,
  changeLoanApplicationChargeStatus,
  collectLoanFee,
  editLoanApplicationCharge,
  listLoanApplicationCharges,
} from "@/features/los/services/los.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser } from "@/lib/auth/bff-scope";
import { loanFeeCollectSchema } from "@/features/los/schemas/loan-fee-payment.schema";
import { ApiError } from "@/lib/api/errors";

export async function GET(request: Request) {
  try {
    await requireSessionUser();
    const { searchParams } = new URL(request.url);
    const applicationId = Number(searchParams.get("application_id"));
    if (!Number.isSafeInteger(applicationId) || applicationId <= 0) {
      return NextResponse.json(
        { success: false, message: "application_id is required", data: [] },
        { status: 422 },
      );
    }
    const charges = await listLoanApplicationCharges(applicationId, request.signal);
    return NextResponse.json({
      success: true,
      message: "Charges retrieved successfully",
      data: charges,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireSessionUser();
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid application fee request" });
    }
    const action = body.action;
    delete body.action;

    if (action === "collect_application" || action === "collect_sanction") {
      const parsed = loanFeeCollectSchema.safeParse(body);
      if (!parsed.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Check the fee payment", details: parsed.error.flatten() });
      const data = await collectLoanFee(action === "collect_application" ? "application" : "sanction", parsed.data, request.signal);
      return NextResponse.json({ success: true, message: "Fee payment recorded", data }, {
        status: 201, headers: { "Cache-Control": "private, no-store" },
      });
    }

    if (action === "edit") {
      const charge = await editLoanApplicationCharge(body as any);
      return NextResponse.json({
        success: true,
        message: "Charge updated successfully",
        data: charge,
      });
    }

    if (action === "status") {
      const charge = await changeLoanApplicationChargeStatus(body as any);
      return NextResponse.json({
        success: true,
        message: "Charge status updated successfully",
        data: charge,
      });
    }

    const charge = await addLoanApplicationCharge(body as any);
    return NextResponse.json(
      {
        success: true,
        message: "Charge added successfully",
        data: charge,
      },
      { status: 201 },
    );
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
