import "server-only";

import { api } from "@/lib/api/client";
import { endpoints, joinApiUrl } from "@/lib/api/endpoints";
import { financeApprovalEndpoints } from "@/lib/api/finance-approval-endpoints";
import {
  ApiError,
  mapStatusToApiErrorCode,
  toNetworkApiError,
  toTimeoutApiError,
} from "@/lib/api/errors";
import { env } from "@/lib/config/env";
import { loanQuoteResponseSchema } from "../schemas/loan-quote.schema";
import { depositCandidateSchema, type DepositCandidate, type DepositCandidateQuery } from "../schemas/loan-deposit-freeze.schema";
import { loanMemberBatchSchema } from "../schemas/loan-member-batch.schema";
import { loanBatchRecoverySchema, type LoanBatchLookup } from "../schemas/loan-batch-recovery.schema";
import { creditAssessmentHistoryRowSchema, creditAssessmentPageSchema, type CreditAssessmentRequest } from "../schemas/credit-assessment.schema";
import { clearAuthSession, getAccessToken } from "@/lib/auth/session";
import type { LaravelResponse } from "@/types/api";
import type {
  LoanApplicationAddInput,
  LoanApplicationQuoteInput,
  LoanApplicationQuote,
  LoanMemberBatchInput,
  LoanMemberBatchResult,
  LoanApplicationBulkAddInput,
  LoanApplicationCharge,
  LoanApplicationDepositFreeze,
  LoanApplicationDetail,
  LoanApplicationEditInput,
  LoanApplicationGuarantor,
  LoanApplicationListQuery,
  LoanApplicationListResult,
  LoanApplicationSummary,
  LoanApplicationMortgage,
  LoanApplicationProject,
  LoanApplicationRow,
  LoanApplicationStatusInput,
  LoanApplicationTimelineEvent,
  LoanApprovalAddInput,
  LoanApprovalAddResult,
  LoanApprovalListQuery,
  LoanApprovalRow,
  LoanBorrowerLookupItem,
  LoanBorrowerLookupQuery,
  LoanEligibilityResult,
  LoanInspectionListQuery,
  LoanInspectionRow,
  LoanSanctionPreviewQuery,
  LoanSanctionPreviewResult,
} from "../types/los.types";

async function requireAccessToken(): Promise<string> {
  const token = await getAccessToken();
  if (!token) {
    throw new ApiError({
      message: "Unauthorized. Bearer token required.",
      status: 401,
      code: "UNAUTHORIZED",
    });
  }
  return token;
}

export async function quoteLoanApplication(input: LoanApplicationQuoteInput, signal?: AbortSignal): Promise<LoanApplicationQuote> {
  return withUnauthorizedClear(async () => {
    const accessToken = await requireAccessToken();
    let result: unknown;
    try {
      result = await api.post<unknown>(endpoints.loanApplication.quote, input, { accessToken, signal });
    } catch (error) {
      if (error instanceof ApiError && error.status === 422 && error.details && typeof error.details === "object" && "errors" in error.details) {
        throw new ApiError({ message: error.message, status: error.status, code: error.code, details: error.details.errors, upstream: error.upstream });
      }
      throw error;
    }
    const parsed = loanQuoteResponseSchema.safeParse(result);
    if (!parsed.success) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Loan quotation response was unexpected" });
    return parsed.data;
  });
}

async function withUnauthorizedClear<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof ApiError && error.isUnauthorized) {
      await clearAuthSession();
    }
    throw error;
  }
}

function assertSuccess<T>(payload: LaravelResponse<T>, fallback = "Request failed"): asserts payload is Extract<LaravelResponse<T>, { success: true }> {
  if (!payload || !payload.success) {
    throw new ApiError({
      message: (payload && payload.message) || fallback,
      status: 422,
      code: "VALIDATION",
      details: payload?.errors,
    });
  }
}

/* ─── Borrower Lookup ─────────────────────────────────────────────────── */

export async function lookupLoanBorrowers(
  query: LoanBorrowerLookupQuery = {},
  signal?: AbortSignal,
): Promise<{ items: LoanBorrowerLookupItem[]; total: number }> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<LoanBorrowerLookupItem[]>>(
      endpoints.loanBorrowerLookup,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: {
          keyword: query.keyword,
          branch_id: query.branch_id,
          group_id: query.group_id,
          center_id: query.center_id,
          cust_type_cd: query.cust_type_cd,
          eligible_only: query.eligible_only !== undefined ? (query.eligible_only ? 1 : 0) : undefined,
          page: query.page ?? 1,
          per_page: query.per_page ?? 50,
        },
      },
    );
    assertSuccess(payload, "Failed to lookup borrowers");
    const rows = Array.isArray(payload.data) ? payload.data : [];
    return {
      items: rows,
      total: payload.meta?.total ?? rows.length,
    };
  });
}

/* ─── Loan Applications ───────────────────────────────────────────────── */

export async function listLoanApplications(
  query: LoanApplicationListQuery = {},
  signal?: AbortSignal,
): Promise<LoanApplicationListResult> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<LoanApplicationRow[]>>(
      endpoints.loanApplication.list,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: {
          page: query.page ?? 1,
          per_page: query.per_page ?? 50,
          keyword: query.keyword,
          stage: query.stage,
          application_id: query.application_id,
          scheme_id: query.scheme_id,
          purpose_id: query.purpose_id,
          branch_id: query.branch_id,
          fo_id: query.fo_id,
          cust_type_cd: query.cust_type_cd,
          appl_status_cd: query.appl_status_cd,
          member_id: query.member_id,
          group_id: query.group_id,
          from_date: query.from_date,
          to_date: query.to_date,
        },
      },
    );
    assertSuccess(payload, "Failed to load loan applications");
    const rows = Array.isArray(payload.data) ? payload.data.map((row) => ({ ...row, prev_outs_amt: row.prev_outs_amt ?? row.prev_outsamt ?? null })) : [];
    return {
      items: rows,
      meta: {
        total: payload.meta?.total ?? rows.length,
        page: payload.meta?.page ?? query.page ?? 1,
        per_page: payload.meta?.per_page ?? query.per_page ?? 50,
        last_page: payload.meta?.last_page ?? 1,
        has_more: payload.meta?.has_more ?? false,
        summary: (payload.meta as (typeof payload.meta & { summary?: LoanApplicationSummary }))?.summary,
      },
    };
  });
}

export async function getLoanApplication(
  applicationId: number,
  signal?: AbortSignal,
): Promise<LoanApplicationDetail> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<LoanApplicationDetail>>(
      endpoints.loanApplication.get,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: { application_id: applicationId },
      },
    );
    assertSuccess(payload, "Failed to retrieve loan application");
    return { ...payload.data, prev_outs_amt: payload.data.prev_outs_amt ?? payload.data.prev_outsamt ?? null };
  });
}

export async function createLoanApplication(
  input: LoanApplicationAddInput,
): Promise<LoanApplicationDetail> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationDetail>>(
      endpoints.loanApplication.add,
      input,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to submit loan application");
    return payload.data;
  });
}

export async function createLoanApplicationBulk(
  input: LoanApplicationBulkAddInput,
): Promise<LoanApplicationDetail> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationDetail>>(
      endpoints.loanApplication.bulkAdd,
      input,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to submit bulk group loan application");
    return payload.data;
  });
}

export async function createLoanMemberBatch(input: LoanMemberBatchInput, signal?: AbortSignal): Promise<{ status: number; data: LoanMemberBatchResult }> {
  return withUnauthorizedClear(async () => {
    const validated = loanMemberBatchSchema.safeParse(input);
    if (!validated.success) throw new ApiError({ status: 422, code: "VALIDATION", message: "Invalid member batch", details: validated.error.flatten() });
    const accessToken = await requireAccessToken();
    let response: { status: number; data: LoanMemberBatchResult };
    try {
      response = await api.post<{ status: number; data: LoanMemberBatchResult }>(endpoints.loanApplication.bulkAdd, validated.data, { accessToken, signal, includeStatus: true });
    } catch (error) {
      if (error instanceof ApiError && error.status === 422 && error.details && typeof error.details === "object" && "errors" in error.details) {
        throw new ApiError({ message: error.message, status: error.status, code: error.code, details: error.details.errors, upstream: error.upstream });
      }
      throw error;
    }
    if ((response.status !== 200 && response.status !== 201) || !response.data || !Array.isArray(response.data.applications) || typeof response.data.replayed !== "boolean" || response.data.request_id !== input.request_id) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Unexpected member batch response" });
    return response;
  });
}

export async function editLoanApplication(
  input: LoanApplicationEditInput,
): Promise<LoanApplicationDetail> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationDetail>>(
      endpoints.loanApplication.edit,
      input,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to update loan application");
    return payload.data;
  });
}

export async function changeLoanApplicationStatus(
  input: LoanApplicationStatusInput,
): Promise<LoanApplicationRow> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationRow>>(
      endpoints.loanApplication.status,
      input,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to change loan application status");
    return payload.data;
  });
}

export async function getLoanApplicationTimeline(
  applicationId: number,
  signal?: AbortSignal,
): Promise<LoanApplicationTimelineEvent[]> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<LoanApplicationTimelineEvent[]>>(
      endpoints.loanApplication.timeline,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: { application_id: applicationId },
      },
    );
    assertSuccess(payload, "Failed to load application timeline");
    return Array.isArray(payload.data) ? payload.data : [];
  });
}

export async function getLoanApplicationBatch(query: LoanBatchLookup, signal?: AbortSignal) {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<unknown>>(endpoints.loanApplication.batchGet, {
      accessToken: token, expectEnvelope: false, signal,
      searchParams: query,
    });
    assertSuccess(payload, "Failed to recover application batch");
    return loanBatchRecoverySchema.parse(payload.data);
  });
}

export async function listCreditAssessments(applicationId: number, page: number, perPage: number, signal?: AbortSignal) {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<unknown>>(endpoints.loanApplication.creditAssessmentList, { accessToken: token, expectEnvelope: false, signal, searchParams: { application_id: applicationId, page, per_page: perPage } });
    assertSuccess(payload, "Failed to load credit assessment history");
    const parsed = creditAssessmentPageSchema.safeParse({ items: payload.data, meta: payload.meta });
    if (!parsed.success) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Unexpected credit assessment history" });
    return parsed.data;
  });
}

export async function createCreditAssessment(input: CreditAssessmentRequest, signal?: AbortSignal) {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    let payload: LaravelResponse<unknown>;
    try { payload = await api.post<LaravelResponse<unknown>>(endpoints.loanApplication.creditAssessmentAdd, input, { accessToken: token, expectEnvelope: false, signal }); }
    catch (error) {
      if (error instanceof ApiError && error.status === 422 && error.details && typeof error.details === "object" && "errors" in error.details) throw new ApiError({ message: error.message, status: error.status, code: error.code, details: error.details.errors, upstream: error.upstream });
      throw error;
    }
    assertSuccess(payload, "Failed to save credit assessment");
    const parsed = creditAssessmentHistoryRowSchema.safeParse(payload.data);
    if (!parsed.success) throw new ApiError({ status: 502, code: "UNEXPECTED", message: "Unexpected credit assessment response" });
    return parsed.data;
  });
}

export async function checkLoanEligibility(
  applicationId: number,
  signal?: AbortSignal,
): Promise<LoanEligibilityResult> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<LoanEligibilityResult>>(
      endpoints.loanApplication.eligibilityCheck,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: { application_id: applicationId },
      },
    );
    assertSuccess(payload, "Failed to check loan eligibility");
    return payload.data;
  });
}

/* ─── Child Records: Charges ──────────────────────────────────────────── */

export async function listLoanApplicationCharges(
  applicationId: number,
  signal?: AbortSignal,
): Promise<LoanApplicationCharge[]> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<LoanApplicationCharge[]>>(
      endpoints.loanApplicationCharge.list,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: { application_id: applicationId },
      },
    );
    assertSuccess(payload, "Failed to load application charges");
    return Array.isArray(payload.data) ? payload.data : [];
  });
}

export async function addLoanApplicationCharge(input: {
  application_id: number;
  charge_id: number;
  charge_amount?: number;
  tax_amount?: number;
  waived_amount?: number;
  waiver_reason?: string;
}): Promise<LoanApplicationCharge> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationCharge>>(
      endpoints.loanApplicationCharge.add,
      input,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to add application charge");
    return payload.data;
  });
}

export async function editLoanApplicationCharge(input: {
  loan_charge_id: number;
  charge_amount?: number;
  tax_amount?: number;
  waived_amount?: number;
  waiver_reason?: string;
}): Promise<LoanApplicationCharge> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationCharge>>(
      endpoints.loanApplicationCharge.edit,
      input,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to edit application charge");
    return payload.data;
  });
}

export async function changeLoanApplicationChargeStatus(input: {
  loan_charge_id: number;
  tr_status_cd: number; // 5 delete
}): Promise<LoanApplicationCharge> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationCharge>>(
      endpoints.loanApplicationCharge.status,
      input,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to update charge status");
    return payload.data;
  });
}

/* ─── Child Records: Guarantors ───────────────────────────────────────── */

export async function listLoanApplicationGuarantors(
  applicationId: number,
  signal?: AbortSignal,
): Promise<LoanApplicationGuarantor[]> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<LoanApplicationGuarantor[]>>(
      endpoints.loanApplicationGuarantor.list,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: { application_id: applicationId },
      },
    );
    assertSuccess(payload, "Failed to load application guarantors");
    return Array.isArray(payload.data) ? payload.data : [];
  });
}

export async function addLoanApplicationGuarantor(
  body: Record<string, unknown> | FormData,
): Promise<LoanApplicationGuarantor> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationGuarantor>>(
      endpoints.loanApplicationGuarantor.add,
      body,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to add guarantor");
    return payload.data;
  });
}

export async function editLoanApplicationGuarantor(
  body: Record<string, unknown> | FormData,
): Promise<LoanApplicationGuarantor> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationGuarantor>>(
      endpoints.loanApplicationGuarantor.edit,
      body,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to edit guarantor");
    return payload.data;
  });
}

export async function releaseLoanApplicationGuarantor(input: {
  loan_guarantor_id: number;
  remarks?: string;
}): Promise<LoanApplicationGuarantor> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationGuarantor>>(
      endpoints.loanApplicationGuarantor.status,
      input,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to release guarantor");
    return payload.data;
  });
}

/* ─── Child Records: Mortgages / Collateral ───────────────────────────── */

export async function listLoanApplicationMortgages(
  applicationId: number,
  signal?: AbortSignal,
): Promise<LoanApplicationMortgage[]> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<LoanApplicationMortgage[]>>(
      endpoints.loanApplicationMortgage.list,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: { application_id: applicationId },
      },
    );
    assertSuccess(payload, "Failed to load mortgages");
    return Array.isArray(payload.data) ? payload.data : [];
  });
}

export async function addLoanApplicationMortgage(input: {
  application_id: number;
  collateral_type_cd: number;
  mortgage_description: string;
  ownership_type_cd?: number | null;
  market_value?: number | null;
  mortgage_execution_date?: string | null;
  expiry_date?: string | null;
}): Promise<LoanApplicationMortgage> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationMortgage>>(
      endpoints.loanApplicationMortgage.add,
      input,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to add collateral/mortgage");
    return payload.data;
  });
}

export async function editLoanApplicationMortgage(input: {
  mortgage_id: number;
  collateral_type_cd?: number;
  mortgage_description?: string;
  ownership_type_cd?: number | null;
  market_value?: number | null;
  mortgage_execution_date?: string | null;
  expiry_date?: string | null;
}): Promise<LoanApplicationMortgage> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationMortgage>>(
      endpoints.loanApplicationMortgage.edit,
      input,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to edit collateral/mortgage");
    return payload.data;
  });
}

export async function releaseLoanApplicationMortgage(input: {
  mortgage_id: number;
  release_reason?: string;
}): Promise<LoanApplicationMortgage> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationMortgage>>(
      endpoints.loanApplicationMortgage.status,
      input,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to release mortgage");
    return payload.data;
  });
}

/* ─── Child Records: Project ──────────────────────────────────────────── */

export async function listLoanApplicationProjects(
  applicationId: number,
  signal?: AbortSignal,
): Promise<LoanApplicationProject[]> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<LoanApplicationProject[]>>(
      endpoints.loanApplicationProject.list,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: { application_id: applicationId },
      },
    );
    assertSuccess(payload, "Failed to load project details");
    return Array.isArray(payload.data) ? payload.data : [];
  });
}

export async function addLoanApplicationProject(
  input: Partial<LoanApplicationProject> & { application_id: number; project_name: string },
): Promise<LoanApplicationProject> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationProject>>(
      endpoints.loanApplicationProject.add,
      input,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to add project");
    return payload.data;
  });
}

export async function editLoanApplicationProject(
  input: Partial<LoanApplicationProject> & { project_id: number },
): Promise<LoanApplicationProject> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationProject>>(
      endpoints.loanApplicationProject.edit,
      input,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to edit project");
    return payload.data;
  });
}

export async function approveLoanApplicationProject(input: { project_id: number; remarks: string }): Promise<LoanApplicationProject> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationProject>>(endpoints.loanApplicationProject.approve, input, { accessToken: token, expectEnvelope: false });
    assertSuccess(payload, "Failed to approve project");
    return payload.data;
  });
}

/* ─── Child Records: Deposit Freezes (Lien) ────────────────────────────── */

export async function listLoanApplicationDepositFreezes(
  query: import("../schemas/loan-deposit-freeze.schema").DepositFreezeQuery,
  signal?: AbortSignal,
): Promise<LoanApplicationDepositFreeze[]> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<LoanApplicationDepositFreeze[]>>(
      endpoints.loanApplicationDepositFreeze.list,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: query,
      },
    );
    assertSuccess(payload, "Failed to load deposit freezes");
    if (!Array.isArray(payload.data)) throw new ApiError({ status: 502, code: "SERVER", message: "Invalid deposit freeze list" });
    return payload.data;
  });
}

export async function listLoanApplicationDepositCandidates(
  query: DepositCandidateQuery,
  signal?: AbortSignal,
): Promise<{ items: DepositCandidate[]; hasMore: boolean }> {
  return withUnauthorizedClear(async () => {
    const accessToken = await requireAccessToken();
    const payload = await api.get<LaravelResponse<unknown>>(
      endpoints.loanApplicationDepositFreeze.candidates,
      { accessToken, expectEnvelope: false, searchParams: query, signal },
    );
    assertSuccess(payload, "Failed to load eligible deposit accounts");
    const rows = depositCandidateSchema.array().safeParse(payload.data);
    if (!rows.success) throw new ApiError({ status: 502, code: "SERVER", message: "Invalid deposit account candidates" });
    const page = query.page ?? 1;
    const perPage = query.per_page ?? 50;
    const hasMore = payload.meta?.has_more ?? (payload.meta?.last_page != null
      ? page < payload.meta.last_page
      : rows.data.length === perPage);
    return { items: rows.data.filter((row) => row.is_primary_holder), hasMore };
  });
}

export async function addLoanApplicationDepositFreeze(input: {
  application_id: number;
  deposit_account_id: number;
  freeze_type_cd: number;
  freeze_amount: number;
}): Promise<LoanApplicationDepositFreeze | { freeze_id: number }> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationDepositFreeze | { freeze_id: number }>>(
      endpoints.loanApplicationDepositFreeze.add,
      input,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to add deposit freeze");
    return payload.data;
  });
}

export async function releaseLoanApplicationDepositFreeze(input: {
  freeze_id: number;
  release_reason?: string;
  force?: boolean;
}): Promise<LoanApplicationDepositFreeze> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationDepositFreeze>>(
      endpoints.loanApplicationDepositFreeze.status,
      input,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to release deposit freeze");
    return payload.data;
  });
}

export async function editLoanApplicationDepositFreeze(input: {
  freeze_id: number;
  freeze_type_cd?: number;
  freeze_amount?: number;
}): Promise<LoanApplicationDepositFreeze | { freeze_id: number }> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApplicationDepositFreeze | { freeze_id: number }>>(
      endpoints.loanApplicationDepositFreeze.edit, input,
      { accessToken: token, expectEnvelope: false },
    );
    assertSuccess(payload, "Failed to edit deposit freeze");
    return payload.data;
  });
}

/* ─── Field Verification & Inspections ────────────────────────────────── */

export async function listLoanInspections(
  query: LoanInspectionListQuery = {},
  signal?: AbortSignal,
): Promise<{ items: LoanInspectionRow[]; total: number }> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<LoanInspectionRow[]>>(
      endpoints.loanInspection.list,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: {
          pending_only: query.pending_only ? 1 : undefined,
          application_id: query.application_id,
          inspection_id: query.inspection_id,
          fo_id: query.fo_id,
          branch_id: query.branch_id,
          inspection_result_cd: query.inspection_result_cd,
          from_date: query.from_date,
          to_date: query.to_date,
          keyword: query.keyword,
          page: query.page ?? 1,
          per_page: query.per_page ?? 50,
        },
      },
    );
    assertSuccess(payload, "Failed to load loan inspections");
    const rows = Array.isArray(payload.data) ? payload.data : [];
    return {
      items: rows,
      total: payload.meta?.total ?? rows.length,
    };
  });
}

const ALLOWED_INSPECTION_PHOTO_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

export async function getLoanInspectionPhoto(
  inspectionId: number,
  signal?: AbortSignal,
): Promise<{
  body: ReadableStream<Uint8Array> | ArrayBuffer;
  contentType: string;
}> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const endpoint = endpoints.loanInspection.photoGet;
    const url = new URL(joinApiUrl(env.NEXT_PUBLIC_API_BASE_URL, endpoint));
    url.searchParams.set("inspection_id", String(inspectionId));

    const timeoutSignal = AbortSignal.timeout(20_000);
    const requestSignal = signal
      ? AbortSignal.any([signal, timeoutSignal])
      : timeoutSignal;

    let response: Response;
    try {
      response = await fetch(url, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "image/jpeg,image/png,image/webp,*/*",
        },
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal: requestSignal,
      });
    } catch (error) {
      if (signal?.aborted) {
        throw error instanceof DOMException && error.name === "AbortError"
          ? error
          : new DOMException("Aborted", "AbortError");
      }
      if (
        error instanceof DOMException &&
        (error.name === "TimeoutError" || error.name === "AbortError")
      ) {
        throw toTimeoutApiError(error, { path: endpoint, method: "GET" });
      }
      throw toNetworkApiError(error, { path: endpoint, method: "GET" });
    }

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as
        | { message?: unknown; errors?: unknown }
        | null;
      const message =
        typeof payload?.message === "string" && payload.message.trim()
          ? payload.message.trim()
          : response.status === 404
            ? "Verification photograph not found"
            : `Request failed with status ${response.status}`;
      throw new ApiError({
        message,
        status: response.status,
        code: mapStatusToApiErrorCode(response.status),
        details: payload?.errors,
        upstream: {
          path: endpoint,
          method: "GET",
          status: response.status,
          message,
        },
      });
    }

    const rawType = (response.headers.get("content-type") ?? "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    const contentType =
      rawType === "image/jpg"
        ? "image/jpeg"
        : ALLOWED_INSPECTION_PHOTO_TYPES.has(rawType)
          ? rawType
          : rawType === "application/octet-stream" || rawType === ""
            ? "image/jpeg"
            : "";

    if (!contentType) {
      throw new ApiError({
        message: "Unexpected inspection photo response",
        status: 502,
        code: "UNEXPECTED",
      });
    }

    return {
      body: response.body ?? (await response.arrayBuffer()),
      contentType,
    };
  });
}

export async function createLoanInspection(
  body: Record<string, unknown> | FormData,
  signal?: AbortSignal,
): Promise<LoanInspectionRow> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanInspectionRow>>(
      endpoints.loanInspection.add,
      body,
      { accessToken: token, expectEnvelope: false, signal },
    );
    assertSuccess(payload, "Failed to save field verification");
    return payload.data;
  });
}

export async function editLoanInspection(
  body: Record<string, unknown> | FormData,
  signal?: AbortSignal,
): Promise<LoanInspectionRow> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanInspectionRow>>(
      endpoints.loanInspection.edit,
      body,
      { accessToken: token, expectEnvelope: false, signal },
    );
    assertSuccess(payload, "Failed to edit field verification");
    return payload.data;
  });
}

/* ─── Sanction Preview & Approval ─────────────────────────────────────── */

export async function previewLoanSanction(
  query: LoanSanctionPreviewQuery,
  approval = false,
  signal?: AbortSignal,
): Promise<LoanSanctionPreviewResult> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<LoanSanctionPreviewResult>>(
      approval ? financeApprovalEndpoints.loan.preview : endpoints.loanSanctionPreview,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: {
          application_id: query.application_id,
          sanctioned_amount: query.sanctioned_amount,
          interest_rate: query.interest_rate,
          loan_duration: query.loan_duration,
          repay_schedule_cd: query.repay_schedule_cd,
          moratorium_days: query.moratorium_days,
          first_due_date: query.first_due_date,
        },
      },
    );
    assertSuccess(payload, "Failed to generate sanction preview");
    return payload.data;
  });
}

export async function listLoanApprovals(
  query: LoanApprovalListQuery = {},
  approval = false,
  signal?: AbortSignal,
): Promise<{ items: LoanApprovalRow[]; total: number }> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.get<LaravelResponse<LoanApprovalRow[]>>(
      approval ? financeApprovalEndpoints.loan.list : endpoints.loanApproval.list,
      {
        accessToken: token,
        expectEnvelope: false,
        signal,
        searchParams: {
          pending_only: query.pending_only ? 1 : undefined,
          approval_status_cd: query.approval_status_cd,
          application_id: query.application_id,
          loan_approval_id: query.loan_approval_id,
          branch_id: query.branch_id,
          from_date: query.from_date,
          to_date: query.to_date,
          keyword: query.keyword,
          page: query.page ?? 1,
          per_page: query.per_page ?? 50,
        },
      },
    );
    assertSuccess(payload, "Failed to load loan approvals");
    const rows = Array.isArray(payload.data) ? payload.data : [];
    return {
      items: rows,
      total: payload.meta?.total ?? rows.length,
    };
  });
}

export async function createLoanApproval(
  input: LoanApprovalAddInput,
  approval = false,
  signal?: AbortSignal,
): Promise<LoanApprovalAddResult> {
  return withUnauthorizedClear(async () => {
    const token = await requireAccessToken();
    const payload = await api.post<LaravelResponse<LoanApprovalAddResult>>(
      approval ? financeApprovalEndpoints.loan.action : endpoints.loanApproval.add,
      input,
      { accessToken: token, expectEnvelope: false, signal },
    );
    assertSuccess(payload, "Failed to record loan approval");
    return payload.data;
  });
}
