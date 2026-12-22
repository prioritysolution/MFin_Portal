import "server-only";

import { NextResponse } from "next/server";
import { z } from "zod";
import { toBffErrorResponse } from "@/lib/api/bff-response";
import { ApiError } from "@/lib/api/errors";
import { requireSessionUser, resolveBranchFilter } from "@/lib/auth/bff-scope";
import { withRequestSessionCache } from "@/lib/auth/session";
import { apiDateToIso, isoDateToApi } from "@/lib/date-format";
import { createLoanApproval, listLoanApprovals, previewLoanSanction } from "./los.service";
import { loanFeePaymentSchema } from "../schemas/loan-fee-payment.schema";

const integer = z.union([z.number(), z.string().trim().regex(/^\d+$/)]).transform(Number);
const whole = (min: number, max: number) => integer.refine((value) => Number.isSafeInteger(value) && value >= min && value <= max, `Enter a whole number from ${min} to ${max}`);
const id = whole(1, Number.MAX_SAFE_INTEGER);
const decimal = z.union([z.number(), z.string().trim().regex(/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/)])
  .transform(Number)
  .refine((value) => /^\d+(?:\.\d{1,2})?$/.test(String(value)), "Enter a number with up to two decimal places");
const date = z.string().trim().refine((value) => {
  const iso = apiDateToIso(value);
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const parsed = new Date(iso);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === iso;
}, "Enter a valid calendar date").transform((value) => isoDateToApi(value) ?? value);
const status = whole(1, 3);
const termFields = {
  sanctioned_amount: decimal.refine((value) => value > 0, "Amount must be greater than zero"),
  interest_rate: decimal.refine((value) => value >= 0 && value <= 100, "Enter a rate from 0 to 100"),
  loan_duration: whole(1, 3650),
  repay_schedule_cd: whole(1, 4),
  moratorium_days: whole(0, 3650),
  first_due_date: date,
};
const termsSchema = z.object(termFields).partial();
const previewSchema = termsSchema.extend({ application_id: id });
const approvalTermsSchema = termsSchema.extend({ sanction_charge_payment: loanFeePaymentSchema.optional() });
const listSchema = z.object({
  pending_only: z.enum(["0", "1", "true", "false"]).transform((value) => value === "1" || value === "true").optional(),
  application_id: id.optional(),
  loan_approval_id: id.optional(),
  approval_status_cd: status.optional(),
  branch_id: id.optional(),
  from_date: date.optional(),
  to_date: date.optional(),
  keyword: z.string().trim().max(150).optional(),
  page: id.optional(),
  per_page: whole(1, 200).optional(),
});
const decisionSchema = z.object({
  loan_application_id: id,
  approval_status_cd: status,
  remarks: z.string().trim().max(500).optional(),
}).superRefine((value, context) => {
  if (value.approval_status_cd !== 1 && !value.remarks) {
    context.addIssue({ code: "custom", path: ["remarks"], message: "Enter decision remarks" });
  }
});

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const fieldErrors: Record<string, string[]> = {};
  const formErrors: string[] = [];
  for (const issue of parsed.error.issues) {
    const path = issue.path.map(String).join(".");
    if (path) (fieldErrors[path] ??= []).push(issue.message);
    else formErrors.push(issue.message);
  }
  throw new ApiError({
    status: 422,
    code: "VALIDATION",
    message: "Check the highlighted request fields",
    details: { fieldErrors, formErrors },
  });
}

function approvalRoute(run: () => Promise<Response>) {
  return withRequestSessionCache(async () => {
    try {
      return await run();
    } catch (error) {
      return toBffErrorResponse(error);
    }
  });
}

function queryParams(request: Request) {
  return Object.fromEntries(
    [...new URL(request.url).searchParams].filter(([, value]) => value.trim() !== ""),
  );
}

const privateHeaders = { "Cache-Control": "private, no-store" };

export function getLoanApprovalList(request: Request, finance = false) {
  return approvalRoute(async () => {
    const user = await requireSessionUser();
    const query = queryParams(request);
    const filters = parse(listSchema, {
      ...query,
      application_id: query.application_id ?? query.loan_application_id,
      keyword: query.keyword ?? query.search,
      pending_only: finance ? "1" : query.pending_only,
    });
    const result = await listLoanApprovals({
      ...filters,
      branch_id: resolveBranchFilter(user, filters.branch_id),
    }, finance, request.signal);
    return NextResponse.json({
      success: true,
      message: "Loan approvals retrieved successfully",
      data: finance ? result.items : result,
      meta: result.meta,
    }, { headers: privateHeaders });
  });
}

export function getLoanSanctionPreview(request: Request, finance = false) {
  return approvalRoute(async () => {
    await requireSessionUser();
    const input = parse(previewSchema, queryParams(request));
    const data = await previewLoanSanction(input, finance, request.signal);
    return NextResponse.json({ success: true, message: "Sanction preview generated", data }, { headers: privateHeaders });
  });
}

export function postLoanApproval(request: Request, finance = false) {
  return approvalRoute(async () => {
    await requireSessionUser();
    const body = await request.json().catch(() => null);
    const decision = parse(decisionSchema, body && typeof body === "object" ? {
      ...body,
      loan_application_id: body.loan_application_id ?? body.application_id,
    } : body);
    const terms = decision.approval_status_cd === 1 ? parse(approvalTermsSchema, body) : {};
    const result = await createLoanApproval({ ...terms, ...decision }, finance, request.signal);
    return NextResponse.json({
      success: true,
      message: "Loan decision recorded",
      data: result,
    }, { status: 201, headers: privateHeaders });
  });
}
