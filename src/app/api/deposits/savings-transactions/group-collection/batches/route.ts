import { NextResponse } from "next/server";
import { listGroupCollectionBatches } from "@/features/deposits/savings-transaction/services/savings-group-collection.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const data = await listGroupCollectionBatches(Object.fromEntries(searchParams), request.signal);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
