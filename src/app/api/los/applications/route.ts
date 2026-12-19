import { withRequestSessionCache } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import {
  changeLoanApplicationStatus,
  createLoanApplication,
  createLoanApplicationBulk,
  createLoanMemberBatch,
  editLoanApplication,
  listLoanApplications,
} from "@/features/los/services/los.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { loanLegacyBatchSchema, loanMemberBatchSchema } from "@/features/los/schemas/loan-member-batch.schema";
import { loanHouseholdSchema } from "@/features/los/schemas/loan-household.schema";
import { individualChildrenSchema } from "@/features/los/schemas/loan-individual-children.schema";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import type { LoanMemberBatchInput, LoanApplicationAddInput, LoanApplicationBulkAddInput, LoanApplicationEditInput, LoanApplicationStatusInput } from "@/features/los/types/los.types";

const individualChildKeys = ["guarantors", "mortgages", "project", "deposit_freezes"] as const;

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

function batchValidationDetails(issues: readonly { path: readonly PropertyKey[]; message: string }[]) {
  const fieldErrors: Record<string, string[]> = {};
  const formErrors: string[] = [];
  for (const issue of issues) {
    const path = issue.path.map(String).join(".");
    if (path) (fieldErrors[path] ??= []).push(issue.message);
    else formErrors.push(issue.message);
  }
  return { fieldErrors, formErrors };
}

export async function GET(request: Request) {
  return withRequestSessionCache(async () => {
  try {
    const user = await requireSessionUser();
    const { searchParams } = new URL(request.url);
    const search =
      readOptionalText(searchParams.get("search")) ??
      readOptionalText(searchParams.get("keyword"));

    const result = await listLoanApplications({
      page: readOptionalNumber(searchParams.get("page")),
      per_page: readOptionalNumber(searchParams.get("per_page")),
      keyword: search,
      stage: readOptionalText(searchParams.get("stage")),
      application_id: readOptionalNumber(searchParams.get("application_id")),
      scheme_id: readOptionalNumber(searchParams.get("scheme_id")),
      purpose_id: readOptionalNumber(searchParams.get("purpose_id")),
      branch_id: resolveBranchFilter(
        user,
        readOptionalNumber(searchParams.get("branch_id")),
      ),
      fo_id: readOptionalNumber(searchParams.get("fo_id")),
      cust_type_cd: readOptionalNumber(searchParams.get("cust_type_cd")),
      appl_status_cd: readOptionalNumber(searchParams.get("appl_status_cd")),
      member_id: readOptionalNumber(searchParams.get("member_id")),
      group_id: readOptionalNumber(searchParams.get("group_id")),
      from_date: readOptionalText(searchParams.get("from_date")),
      to_date: readOptionalText(searchParams.get("to_date")),
    }, request.signal);

    return NextResponse.json({
      success: true,
      message: "Loan applications retrieved successfully",
      data: result,
      meta: result.meta,
    });
  } catch (error) {
    return toBffErrorResponse(error);
  }

  });
}

function assertNoProhibitedPaymentFields(body: Record<string, unknown>, application = false) {
  if (["pay_mode_cd", "adjustment_ref", ...(application ? ["payment_mode_cd", "bank_name", "prev_account_id"] : [])].some((key) => key in body)) {
    throw new ApiError({ status: 422, code: "VALIDATION", message: "Unsupported payment field" });
  }
  if (typeof body.bank_account_no === "string" && body.bank_account_no.includes("*")) {
    throw new ApiError({ status: 422, code: "VALIDATION", message: "Do not submit a masked bank account number" });
  }
}

export async function POST(request: Request) {
  return withRequestSessionCache(async () => {
  try {
    await requireSessionUser();
    const body = (await request.json()) as Record<string, unknown>;
    const action = body.action;
    delete body.action;

    if (action === "bulk_create") {
      if ("household" in body) throw new ApiError({ status: 422, code: "VALIDATION", message: "Household is not supported on a group header" });
      assertNoProhibitedPaymentFields(body);
      if (body.member_terms_mode === "member") {
        const parsed = loanMemberBatchSchema.safeParse(body);
        if (!parsed.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid member batch", details: batchValidationDetails(parsed.error.issues) });
        const result = await createLoanMemberBatch(parsed.data as LoanMemberBatchInput, request.signal);
        return NextResponse.json({ success: true, data: { status: result.status, batch: result.data } }, { status: result.status });
      }
      const parsed = loanLegacyBatchSchema.safeParse(body);
      if (!parsed.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid legacy group application", details: batchValidationDetails(parsed.error.issues) });
      const item = await createLoanApplicationBulk(parsed.data as LoanApplicationBulkAddInput);
      return NextResponse.json(
        {
          success: true,
          message: "Loan application submitted successfully",
          data: item,
        },
        { status: 201 },
      );
    }

    if (action === "edit") {
      assertNoProhibitedPaymentFields(body, true);
      if (individualChildKeys.some((key) => key in body)) throw new ApiError({ status: 422, code: "VALIDATION", message: "Nested children are supported only during individual creation" });
      if (body.cust_id_primary != null && body.cust_type_cd == null) {
        throw new ApiError({ status: 422, code: "VALIDATION", message: "Customer type is required when primary borrower is specified" });
      }
      if (body.household != null) {
        if (body.cust_type_cd === 1) {
          throw new ApiError({ status: 422, code: "VALIDATION", message: "Household is not supported on a group application" });
        }
        const household = loanHouseholdSchema.safeParse(body.household);
        if (!household.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid household assessment", details: household.error.flatten() });
        body.household = household.data;
      }
      const item = await editLoanApplication(body as LoanApplicationEditInput);
      return NextResponse.json({
        success: true,
        message: "Loan application updated successfully",
        data: item,
      });
    }

    if (action === "status") {
      const item = await changeLoanApplicationStatus(body as LoanApplicationStatusInput);
      return NextResponse.json({
        success: true,
        message: "Application status changed successfully",
        data: item,
      });
    }

    assertNoProhibitedPaymentFields(body, true);
    if (individualChildKeys.some((key) => key in body)) {
      if (body.cust_type_cd !== 2) throw new ApiError({ status: 422, code: "VALIDATION", message: "Nested children require an individual application" });
      const children = individualChildrenSchema.safeParse(Object.fromEntries(individualChildKeys.filter((key) => key in body).map((key) => [key, body[key]])));
      if (!children.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid application details", details: batchValidationDetails(children.error.issues) });
      Object.assign(body, children.data);
    }
    if ("household" in body) {
      const household = loanHouseholdSchema.safeParse(body.household);
      if (body.cust_type_cd !== 2 || !household.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid household assessment" });
      body.household = household.data;
    }
    const item = await createLoanApplication(body as LoanApplicationAddInput);
    return NextResponse.json(
      {
        success: true,
        message: "Loan application submitted successfully",
        data: item,
      },
      { status: 201 },
    );
  } catch (error) {
    return toBffErrorResponse(error);
  }

  });
}
