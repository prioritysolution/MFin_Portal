import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth/bff-scope";
import { withRequestSessionCache } from "@/lib/auth/session";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { loanQuoteRequestSchema } from "@/features/los/schemas/loan-quote.schema";
import { quoteLoanApplication } from "@/features/los/services/los.service";

export async function POST(request: Request) {
  return withRequestSessionCache(async () => {
    try {
      await requireSessionUser();
      const parsed = loanQuoteRequestSchema.safeParse(await request.json());
      if (!parsed.success) return NextResponse.json({ success: false, message: "Invalid quotation request", errors: parsed.error.flatten().fieldErrors, data: null }, { status: 422 });
      const data = await quoteLoanApplication(parsed.data, request.signal);
      return NextResponse.json({ success: true, data });
    } catch (error) {
      return toBffErrorResponse(error);
    }
  });
}
