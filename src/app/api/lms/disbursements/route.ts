import { withRequestSessionCache } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import {
  createDisbursement,
  fetchDisbursementList,
} from "@/features/lms/disbursement/services/disbursement.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";

function readOptionalNumber(raw: string | null): number | undefined {
  if (raw == null || raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : undefined;
}

function readOptionalText(raw: string | null): string | undefined {
  if (raw == null) return undefined;
  const trimmed = raw.trim();
  return trimmed === "" ? undefined : trimmed;
}

export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
  try {
    const user = await requireSessionUser();
    const { searchParams } = new URL(request.url);
    const search =
      readOptionalText(searchParams.get("search")) ??
      readOptionalText(searchParams.get("keyword"));

    const approval = searchParams.get("approval");
    const isFinalRaw = searchParams.get("is_final");
    const isFinal =
      isFinalRaw === "1" || isFinalRaw === "true"
        ? true
        : isFinalRaw === "0" || isFinalRaw === "false"
          ? false
          : undefined;

    const result = await fetchDisbursementList(
      {
        disbursement_id: approval === "ready" ? undefined : readOptionalNumber(searchParams.get("disbursement_id")),
        loan_account_id: readOptionalNumber(searchParams.get("loan_account_id")),
        branch_id: resolveBranchFilter(
          user,
          readOptionalNumber(searchParams.get("branch_id")),
        ),
        approval: approval === "ready" || approval === "pending" || approval === "approved" ? approval : undefined,
        is_final: approval === "ready" ? undefined : isFinal,
        payment_mode_cd: approval === "ready" ? undefined : readOptionalNumber(searchParams.get("payment_mode_cd")),
        from_date: readOptionalText(searchParams.get("from_date")),
        to_date: readOptionalText(searchParams.get("to_date")),
        keyword: search,
        page: readOptionalNumber(searchParams.get("page")),
        per_page: readOptionalNumber(searchParams.get("per_page")),
      },
      request.signal,
    );

    return NextResponse.json({
      success: true,
      message: "Disbursements retrieved successfully",
      data: result,
      meta: result.meta,
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }

  });
}

export async function POST(request: Request) {
  return withRequestSessionCache(async () => {
  try {
    await requireSessionUser();
    const body = (await request.json()) as Record<string, unknown>;
    const loanAccountId = Number(body.loan_account_id);
    const grossAmount = Number(body.gross_amount);
    const paymentModeCd = Number(body.payment_mode_cd);
    const validMoney = (value: unknown) => (typeof value === "number" || typeof value === "string") && /^\d+(?:\.\d{1,2})?$/.test(String(value).trim()) && Number.isFinite(Number(value));

    if (!Number.isInteger(loanAccountId) || loanAccountId < 1) {
      return NextResponse.json(
        { success: false, message: "loan_account_id is required" },
        { status: 422 },
      );
    }
    if (!validMoney(body.gross_amount) || grossAmount <= 0) {
      return NextResponse.json(
        { success: false, message: "gross_amount must be greater than zero" },
        { status: 422 },
      );
    }
    if (body.other_deduction != null && !validMoney(body.other_deduction)) {
      return NextResponse.json({ success: false, message: "other_deduction must be non-negative with up to two decimal places" }, { status: 422 });
    }
    if (body.is_final != null && typeof body.is_final !== "boolean") {
      return NextResponse.json({ success: false, message: "is_final must be a boolean" }, { status: 422 });
    }
    if (body.cheque_no != null && String(body.cheque_no).trim() !== "") {
      return NextResponse.json(
        { success: false, message: "Cheque disbursement is not supported for loan accounts" },
        { status: 422 },
      );
    }
    if (paymentModeCd !== 1 && paymentModeCd !== 3 && paymentModeCd !== 4) {
      return NextResponse.json(
        { success: false, message: "payment_mode_cd must be 1 (Cash), 3 (Bank transfer), or 4 (S/B account)" },
        { status: 422 },
      );
    }

    const referenceNo =
      typeof body.reference_no === "string" ? body.reference_no.trim() : "";
    if (paymentModeCd === 3 && !referenceNo) {
      return NextResponse.json(
        { success: false, message: "reference_no is required for bank transfer disbursement" },
        { status: 422 },
      );
    }
    if (referenceNo.length > 20) {
      return NextResponse.json(
        { success: false, message: "reference_no must not exceed 20 characters" },
        { status: 422 },
      );
    }

    const sbAccountId = body.sb_account_id != null ? Number(body.sb_account_id) : undefined;
    if (paymentModeCd === 4 && (!sbAccountId || !Number.isInteger(sbAccountId) || sbAccountId < 1)) {
      return NextResponse.json(
        { success: false, message: "sb_account_id is required for S/B account disbursement" },
        { status: 422 },
      );
    }

    const remarks = typeof body.remarks === "string" ? body.remarks.trim() : undefined;
    if (remarks && remarks.length > 200) {
      return NextResponse.json(
        { success: false, message: "remarks must not exceed 200 characters" },
        { status: 422 },
      );
    }

    const result = await createDisbursement(
      {
        loan_account_id: loanAccountId,
        disbursement_date: typeof body.disbursement_date === "string" ? body.disbursement_date : undefined,
        gross_amount: grossAmount,
        other_deduction: body.other_deduction != null ? Number(body.other_deduction) : undefined,
        payment_mode_cd: paymentModeCd,
        ...(paymentModeCd === 3 ? { reference_no: referenceNo } : {}),
        ...(paymentModeCd === 4 ? { sb_account_id: sbAccountId } : {}),
        is_final: typeof body.is_final === "boolean" ? body.is_final : undefined,
        remarks: remarks || undefined,
      },
      request.signal,
    );

    return NextResponse.json(
      {
        success: true,
        message: "Disbursement recorded successfully",
        data: result,
      },
      { status: 201 },
    );
  } catch (error) {
    return toBffErrorResponse(error);
  }

  });
}
