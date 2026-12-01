import { NextResponse } from "next/server";
import { requireSessionUser } from "@/lib/auth/bff-scope";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { changeSlabChargeStatus, listSlabCharges, saveSlabCharges } from "@/features/master/loan-roi-slabs/services/slab-charges.service";
import { slabChargeTermsSchema } from "@/features/master/loan-roi-slabs/schemas/slab-charge-terms.schema";
import { z } from "zod";

export async function GET(request: Request) {
  try {
    await requireSessionUser();
    if (process.env.LOAN_SLAB_CHARGES_DEPLOYED !== "true") return NextResponse.json({ success: false, message: "Slab charge setup is unavailable until the updated backend is deployed and verified." }, { status: 503 });
    const slabId = Number(new URL(request.url).searchParams.get("slab_id"));
    if (!Number.isInteger(slabId) || slabId <= 0) return NextResponse.json({ success: false, message: "Invalid slab" }, { status: 422 });
    return NextResponse.json({ success: true, data: await listSlabCharges(slabId) });
  } catch (error) { return toBffErrorResponse(error); }
}

export async function POST(request: Request) {
  try {
    await requireSessionUser();
    if (process.env.LOAN_SLAB_CHARGES_DEPLOYED !== "true") return NextResponse.json({ success: false, message: "Slab charge setup is unavailable until the updated backend is deployed and verified." }, { status: 503 });
    const body = await request.json().catch(() => null) as { slabId?: unknown; chargeIds?: unknown; action?: unknown; id?: unknown; isActive?: unknown; terms?: unknown } | null;
    if (body?.action === "status") {
      if (typeof body.id !== "number" || !Number.isInteger(body.id) || body.id <= 0 || typeof body.isActive !== "boolean") return NextResponse.json({ success: false, message: "Invalid status request" }, { status: 422 });
      return NextResponse.json({ success: true, data: await changeSlabChargeStatus(body.id, body.isActive) });
    }
    if (!body || (body.action !== "add" && body.action !== "edit") || typeof body.slabId !== "number" || !Number.isInteger(body.slabId) || body.slabId <= 0 || !Array.isArray(body.chargeIds) || body.chargeIds.length > 200 || (body.action === "add" && body.chargeIds.length === 0) || body.chargeIds.some((id: unknown) => typeof id !== "number" || !Number.isInteger(id) || id <= 0) || new Set(body.chargeIds).size !== body.chargeIds.length) return NextResponse.json({ success: false, message: "Invalid charge selection" }, { status: 422 });
    const chargeIds = body.chargeIds as number[];
    let terms;
    if (body.terms !== undefined) {
      if (process.env.LOAN_SLAB_CHARGE_TERMS_DEPLOYED !== "true") return NextResponse.json({ success: false, message: "Slab pricing is unavailable until the updated backend is deployed." }, { status: 503 });
      const parsed = z.array(slabChargeTermsSchema).max(200).safeParse(body.terms);
      if (!parsed.success || parsed.data.length !== chargeIds.length || new Set(parsed.data.map((item) => item.chargeId)).size !== parsed.data.length || parsed.data.some((item) => !chargeIds.includes(item.chargeId))) return NextResponse.json({ success: false, message: "Invalid slab pricing" }, { status: 422 });
      terms = parsed.data;
    }
    const data = await saveSlabCharges(body.slabId, chargeIds, body.action, terms);
    return NextResponse.json({ success: true, data });
  } catch (error) { return toBffErrorResponse(error); }
}
