import { NextResponse } from "next/server";
import { z } from "zod";
import { proxyApprovalQueue } from "@/features/finance-approval/services/finance-approval-proxy.service";
import { verifyMemberKyc } from "@/features/onboarding/member-kyc/services/member-kyc.service";
import { verifyGroupKyc } from "@/features/onboarding/group-kyc/services/group-kyc.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { requireSessionUser } from "@/lib/auth/bff-scope";

type Context = { params: Promise<{ kind: string }> };
const id = z.number().int().positive();
const decision = z.object({
  id: id.optional(),
  ids: z.array(id).min(1).max(200).optional(),
  status: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  remarks: z.string().trim().max(200).optional(),
});

function invalid(message: string) {
  return new ApiError({ message, status: 422, code: "VALIDATION" });
}

function readKind(kind: string) {
  if (kind === "members" || kind === "groups") return kind;
  throw new ApiError({ message: "KYC queue not found", status: 404, code: "NOT_FOUND" });
}

export async function GET(request: Request, context: Context) {
  return proxyApprovalQueue(request, `kyc/${(await context.params).kind}`);
}

export async function POST(request: Request, context: Context) {
  try {
    const kind = readKind((await context.params).kind);
    await requireSessionUser();
    const parsed = decision.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw invalid("A document and a valid decision are required");
    const { id, ids, status, remarks } = parsed.data;
    if (status !== 1 && !remarks) throw invalid("Enter remarks when rejecting or reopening a document");
    if (kind === "members") {
      if ((id == null) === (ids == null)) throw invalid("Provide a document ID or a list of document IDs");
      const result = await verifyMemberKyc({ memberKycId: id, memberKycIds: ids, verifyStatus: status, remarks }, true);
      return NextResponse.json({ success: true, data: result.message || "" });
    }
    if (id == null || ids != null) throw invalid("A single group KYC document ID is required");
    const result = await verifyGroupKyc({ groupKycId: id, verifyStatus: status, remarks }, true);
    return NextResponse.json({ success: true, data: result.message || "" });
  } catch (error) {
    return toBffErrorResponse(error);
  }
}
