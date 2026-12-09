import { NextResponse } from "next/server";
import { approveDepositApprovalBatch } from "@/features/deposits/savings-transaction/services/savings-group-collection.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";

export async function POST(request: Request) {
  try {
    const result = await approveDepositApprovalBatch(await request.json().catch(() => null));
    return NextResponse.json({
      success: true,
      message: result.message,
      data: result.batch,
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
