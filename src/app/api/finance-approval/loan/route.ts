import { NextResponse } from "next/server";
import { z } from "zod";
import { proxyApprovalQueue } from "@/features/finance-approval/services/finance-approval-proxy.service";
import { createLoanApproval } from "@/features/los/services/los.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { requireSessionUser } from "@/lib/auth/bff-scope";

const id = z.number().int().positive();
const decision = z.discriminatedUnion("approval_status_cd", [
  z.object({
    loan_application_id: id,
    approval_status_cd: z.literal(1),
    sanctioned_amount: z.number().positive(),
    interest_rate: z.number().nonnegative(),
    loan_duration: id,
    repay_schedule_cd: id,
    moratorium_days: z.number().int().nonnegative().optional(),
    first_due_date: z.string().trim().min(1).optional(),
    remarks: z.string().trim().optional(),
  }),
  z.object({
    loan_application_id: id,
    approval_status_cd: z.union([z.literal(2), z.literal(3)]),
    remarks: z.string().trim().min(1),
  }),
]);

export function GET(request: Request) {
  return proxyApprovalQueue(request, "loan");
}

export async function POST(request: Request) {
  try {
    await requireSessionUser();
    const parsed = decision.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new ApiError({ message: "Enter valid loan terms or decision remarks", status: 422, code: "VALIDATION", details: parsed.error.flatten() });
    const data = await createLoanApproval(parsed.data, true);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
