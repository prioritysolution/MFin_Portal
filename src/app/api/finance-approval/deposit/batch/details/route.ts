import { NextResponse } from "next/server";
import { groupCollectionIdSchema } from "@/features/deposits/savings-transaction/schemas/savings-group-collection.schema";
import { getDepositApprovalBatchDetails } from "@/features/deposits/savings-transaction/services/savings-group-collection.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const id = groupCollectionIdSchema.safeParse(params.get("batch_id"));
    if (!id.success) {
      throw new ApiError({ status: 422, code: "VALIDATION", message: "Supply a valid batch ID." });
    }
    const data = await getDepositApprovalBatchDetails(id.data, request.signal);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
