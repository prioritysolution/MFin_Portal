import { withRequestSessionCache } from "@/lib/auth/session";
import { NextResponse } from "next/server";
import {
  changeLoanApplicationStatus,
  createLoanApplication,
  createLoanMemberBatch,
  editLoanApplication,
  listLoanApplications,
} from "@/features/los/services/los.service";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { loanMemberBatchSchema } from "@/features/los/schemas/loan-member-batch.schema";
import { loanFeePaymentSchema } from "@/features/los/schemas/loan-fee-payment.schema";
import { loanHouseholdSchema } from "@/features/los/schemas/loan-household.schema";
import { individualChildrenSchema } from "@/features/los/schemas/loan-individual-children.schema";
import { ecsPreferenceSchema, tentativeVisitDateSchema } from "@/features/los/schemas/loan-visit-preferences.schema";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import type { LoanMemberBatchInput, LoanApplicationAddInput, LoanApplicationEditInput, LoanApplicationStatusInput } from "@/features/los/types/los.types";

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

    if (action !== "bulk_create" && action !== "status") {
      for (const [key, schema] of [["ecs_mode", ecsPreferenceSchema], ["tentative_visit_date", tentativeVisitDateSchema]] as const) {
        if (!(key in body)) continue;
        const parsed = schema.safeParse(body[key]);
        if (!parsed.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid loan preference", details: { fieldErrors: { [key]: parsed.error.issues.map((issue) => issue.message) } } });
        body[key] = parsed.data;
      }
    }

    if (action === "bulk_create") {
      if ("household" in body) throw new ApiError({ status: 422, code: "VALIDATION", message: "Household is not supported on a group header" });
      assertNoProhibitedPaymentFields(body);
      const parsed = loanMemberBatchSchema.safeParse(body);
      if (!parsed.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid member batch", details: batchValidationDetails(parsed.error.issues) });
      const result = await createLoanMemberBatch(parsed.data as LoanMemberBatchInput, request.signal);
      return NextResponse.json({ success: true, data: { status: result.status, batch: result.data } }, { status: result.status });
    }

    if (action === "edit") {
      assertNoProhibitedPaymentFields(body, true);
      if ("application_charge_payment" in body) throw new ApiError({ status: 422, code: "VALIDATION", message: "Collect fees separately for a saved application" });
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
      const { application_id, appl_status_cd, remarks } = body;
      if (typeof application_id !== "number" || !Number.isInteger(application_id) || application_id <= 0 ||
          (appl_status_cd !== 1 && appl_status_cd !== 3 && appl_status_cd !== 4)) {
        throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid application status change" });
      }
      if ((appl_status_cd === 3 || appl_status_cd === 4) && (typeof remarks !== "string" || !remarks.trim())) {
        throw new ApiError({ status: 422, code: "VALIDATION", message: "Remarks are required for rejection or resubmission" });
      }
      const item = await changeLoanApplicationStatus(body as LoanApplicationStatusInput);
      return NextResponse.json({
        success: true,
        message: "Application status changed successfully",
        data: item,
      });
    }

    assertNoProhibitedPaymentFields(body, true);
    if (body.cust_type_cd !== 2) throw new ApiError({ status: 422, code: "VALIDATION", message: "Select an individual borrower for this application" });
    if ("application_charge_payment" in body) {
      const payment = loanFeePaymentSchema.safeParse(body.application_charge_payment);
      if (!payment.success) throw new ApiError({
        status: 422, code: "VALIDATION", message: "Check the application fee payment",
        details: batchValidationDetails(payment.error.issues.map((issue) => ({ ...issue, path: ["application_charge_payment", ...issue.path] }))),
      });
      body.application_charge_payment = payment.data;
    }
    if (Boolean(body.bank_account_no) !== Boolean(body.ifsc_code)) {
      throw new ApiError({ status: 422, code: "VALIDATION", message: "Bank account number and IFSC are required together" });
    }
    if (individualChildKeys.some((key) => key in body)) {
      const children = individualChildrenSchema.safeParse(Object.fromEntries(individualChildKeys.filter((key) => key in body).map((key) => [key, body[key]])));
      if (!children.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid application details", details: batchValidationDetails(children.error.issues) });
      if (children.data.project) delete children.data.project.expected_monthly_net_income;
      Object.assign(body, children.data);
    }
    if ("household" in body) {
      const household = loanHouseholdSchema.safeParse(body.household);
      if (!household.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid household assessment", details: batchValidationDetails(household.error.issues) });
      body.household = household.data;
    }
    const result = await createLoanApplication(body as LoanApplicationAddInput, request.signal);
    return NextResponse.json(
      {
        success: true,
        message: "Loan application submitted successfully",
        data: result.data,
      },
      { status: result.status },
    );
  } catch (error) {
    return toBffErrorResponse(error);
  }

  });
}
