import { NextResponse } from "next/server";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { groupCollectionIdSchema } from "@/features/deposits/savings-transaction/schemas/savings-group-collection.schema";
import {
  getGroupCollectionBatch,
  listGroupCollectionMembers,
  submitGroupCollectionBatch,
} from "@/features/deposits/savings-transaction/services/savings-group-collection.service";

export async function GET(request: Request) {
  try {
    const params = new URL(request.url).searchParams;
    const isBatch = params.has("batch_id");
    const id = groupCollectionIdSchema.safeParse(params.get(isBatch ? "batch_id" : "group_id"));
    if (!id.success || (isBatch && params.has("group_id"))) {
      throw new ApiError({ status: 422, code: "VALIDATION", message: "Supply a valid group or batch ID." });
    }
    // Laravel applies Savings Collection menu permissions and tenant branch scope.
    const data = isBatch ? await getGroupCollectionBatch(id.data) : await listGroupCollectionMembers(id.data);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    const data = await submitGroupCollectionBatch(await request.json().catch(() => null));
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
