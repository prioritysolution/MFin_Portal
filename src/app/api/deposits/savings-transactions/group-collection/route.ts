import { NextResponse } from "next/server";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { groupCollectionIdSchema } from "@/features/deposits/savings-transaction/schemas/savings-group-collection.schema";
import {
  getDepositApprovalBatchDetails,
  getGroupCollectionBatch,
  getGroupCollectionBatchByRequestId,
  listGroupCollectionMembers,
  submitGroupCollectionBatch,
} from "@/features/deposits/savings-transaction/services/savings-group-collection.service";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    if (params.has("request_id")) {
      if (params.has("batch_id") || params.has("group_id") || params.get("scope") === "approval" || params.get("for") === "approval") {
        throw new ApiError({ status: 422, code: "VALIDATION", message: "Supply only one group, batch, or request ID." });
      }
      const data = await getGroupCollectionBatchByRequestId(params.get("request_id") ?? "", request.signal);
      return NextResponse.json({ success: true, data });
    }
    const isBatch = params.has("batch_id");
    const id = groupCollectionIdSchema.safeParse(params.get(isBatch ? "batch_id" : "group_id"));
    if (!id.success || (isBatch && params.has("group_id"))) {
      throw new ApiError({ status: 422, code: "VALIDATION", message: "Supply a valid group or batch ID." });
    }
    const approvalScope = params.get("scope") === "approval" || params.get("for") === "approval";
    // Laravel applies Savings Collection or Deposit Approval menu permissions and branch scope.
    const data = isBatch
      ? approvalScope
        ? await getDepositApprovalBatchDetails(id.data, request.signal)
        : await getGroupCollectionBatch(id.data, request.signal)
      : await listGroupCollectionMembers(id.data, request.signal);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const data = await submitGroupCollectionBatch(await request.json().catch(() => null), request.signal);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
