/**
 * Browser-safe LOS and Loan Application helpers — BFF only.
 * Uses shared BFF request deduplication and `AbortSignal` forwarding
 * without caching sensitive application, balance, KYC, or approval payloads.
 */

import { endpoints } from "@/lib/api/endpoints";
import { financeApprovalBffPath } from "@/lib/api/finance-approval-endpoints";
import { convertApiDates } from "@/lib/api/api-dates";
import { isoDateToApi } from "@/lib/date-format";
import type { GeneralSetting } from "@/features/master/general-settings/types/general-settings.types";
import { loanQuoteResponseSchema } from "../schemas/loan-quote.schema";
import type { LoanFeePaymentInput, LoanFeePaymentResult } from "../schemas/loan-fee-payment.schema";
import type { PayableLoanFeeStage } from "../utils/loan-fees";
import type { DepositCandidate, DepositCandidateQuery } from "../schemas/loan-deposit-freeze.schema";
import { loanBatchLookupSchema, loanBatchRecoverySchema, type LoanBatchLookup } from "../schemas/loan-batch-recovery.schema";
import { creditAssessmentHistoryRowSchema, creditAssessmentPageSchema, creditAssessmentRequestSchema, type CreditAssessmentRequest } from "../schemas/credit-assessment.schema";
import {
  bffGet,
  bffGetEnvelope,
  bffMutate,
  buildBffSearchParams,
  isBffClientError,
  parsePaginationMeta,
} from "@/lib/client";
import type {
  LoanApplicationAddInput,
  LoanApplicationQuoteInput,
  LoanApplicationQuote,
  LoanMemberBatchInput,
  LoanMemberBatchResult,
  LoanApplicationCharge,
  LoanApplicationDepositFreeze,
  LoanApplicationDetail,
  LoanApplicationEditInput,
  LoanApplicationGuarantor,
  LoanApplicationListQuery,
  LoanApplicationListResult,
  LoanApplicationMortgage,
  LoanApplicationProject,
  LoanApplicationRow,
  LoanApplicationStatusInput,
  LoanApplicationTimelineEvent,
  LoanApprovalAddInput,
  LoanApprovalAddResult,
  LoanApprovalListQuery,
  LoanApprovalListResult,
  LoanApprovalRow,
  LoanBorrowerLookupItem,
  LoanBorrowerLookupQuery,
  LoanEligibilityResult,
  LoanInspectionListQuery,
  LoanInspectionRow,
  LoanSanctionPreviewQuery,
  LoanSanctionPreviewResult,
} from "../types/los.types";

export async function fetchLoanApplicationQuote(input: LoanApplicationQuoteInput, signal?: AbortSignal): Promise<LoanApplicationQuote> {
  const data = await bffMutate<unknown>("/api/los/applications/quote", input, { signal });
  return loanQuoteResponseSchema.parse(data);
}

export type LosClientError = {
  status: number;
  message: string;
  code?: string;
  details?: unknown;
};

const LOS_INVALIDATION_KEYS = [
  "los:applications:*",
  "los:application:*",
  "los:approvals:*",
  "los:inspections:*",
  "los:children:*",
  "los:sanction-preview:*",
];
const DEPOSIT_LIEN_INVALIDATION_KEYS = [
  ...LOS_INVALIDATION_KEYS,
  "los:deposit-candidates:*",
  "deposits:accounts:*",
  "deposits:view:*",
];
const LOAN_FEE_INVALIDATION_KEYS = [
  ...DEPOSIT_LIEN_INVALIDATION_KEYS,
  "approval:*",
  "deposits:savings-transactions:*",
  "deposits:savings-balance:*",
  "lms:disbursement-preview:*",
];

function toLosClientError(error: unknown): LosClientError {
  if (isBffClientError(error)) {
    return {
      status: error.status,
      message: error.message,
      code: error.code,
      details: error.details,
    };
  }
  if (isLosClientError(error)) {
    return error;
  }
  return {
    status: 500,
    message: error instanceof Error ? error.message : "Request failed",
    code: "UNEXPECTED",
  };
}

export function isLosClientError(value: unknown): value is LosClientError {
  return (
    typeof value === "object" &&
    value !== null &&
    "status" in value &&
    "message" in value &&
    typeof (value as LosClientError).message === "string"
  );
}

function extractArray<T>(data: unknown): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.items)) return obj.items as T[];
  }
  return [];
}

function extractItemsAndTotal<T>(
  data: unknown,
  meta?: unknown,
): { items: T[]; total: number } {
  let items: T[] = [];
  let total =
    typeof (meta as Record<string, unknown> | undefined)?.total === "number"
      ? ((meta as Record<string, unknown>).total as number)
      : 0;

  if (Array.isArray(data)) {
    items = data as T[];
    total = total || data.length;
  } else if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.items)) {
      items = obj.items as T[];
      total = typeof obj.total === "number" ? obj.total : items.length;
    }
  }

  return { items, total };
}

async function losGet<T>(
  dedupeKey: string,
  path: string,
  searchParams?: Record<string, string | number | boolean | null | undefined>,
  signal?: AbortSignal,
): Promise<T> {
  try {
    const qs = searchParams ? buildBffSearchParams(searchParams).toString() : "";
    const url = qs ? `${path}?${qs}` : path;
    return await bffGet<T>(url, {
      dedupeKey,
      signal,
      ttlMs: 0,
      scope: "auth",
    });
  } catch (error) {
    if (
      error instanceof DOMException &&
      error.name === "AbortError"
    ) {
      throw error;
    }
    throw toLosClientError(error);
  }
}

async function losPost<T>(body: unknown, path: string = endpoints.bff.loanApplications, invalidateKeys: readonly string[] = LOS_INVALIDATION_KEYS): Promise<T> {
  try {
    return await bffMutate<T>(path, body, {
      invalidateKeys,
    });
  } catch (error) {
    throw toLosClientError(error);
  }
}

/* ─── Borrower Lookup ─────────────────────────────────────────────────── */

export async function fetchBorrowerLookup(
  query: LoanBorrowerLookupQuery = {},
  signal?: AbortSignal,
): Promise<{ items: LoanBorrowerLookupItem[]; total: number }> {
  const params = {
    keyword: query.keyword,
    branch_id: query.branch_id,
    group_id: query.group_id,
    center_id: query.center_id,
    cust_type_cd: query.cust_type_cd,
    eligible_only:
      query.eligible_only !== undefined ? (query.eligible_only ? 1 : 0) : undefined,
    page: query.page,
    per_page: query.per_page,
  };
  const key = JSON.stringify(params);
  const data = await losGet<unknown>(
    `los:borrowers:${key}`,
    endpoints.bff.loanBorrowerLookup,
    params,
    signal,
  );
  return extractItemsAndTotal<LoanBorrowerLookupItem>(data);
}

/* ─── Loan Applications ───────────────────────────────────────────────── */

export async function fetchLoanApplications(
  query: LoanApplicationListQuery = {},
  signal?: AbortSignal,
): Promise<LoanApplicationListResult> {
  const params = {
    page: query.page,
    per_page: query.per_page,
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
  };
  const data = await losGet<unknown>(
    `los:applications:${JSON.stringify(params)}`,
    endpoints.bff.loanApplications,
    params,
    signal,
  );

  let items: LoanApplicationRow[] = [];
  let paginationMeta: LoanApplicationListResult["meta"] = {
    total: 0,
    page: query.page ?? 1,
    per_page: query.per_page ?? 20,
    last_page: 1,
    has_more: false,
  };

  if (Array.isArray(data)) {
    items = data as LoanApplicationRow[];
    paginationMeta.total = items.length;
  } else if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (Array.isArray(obj.items)) {
      items = obj.items as LoanApplicationRow[];
      if (obj.meta) {
        paginationMeta = obj.meta as LoanApplicationListResult["meta"];
      }
    }
  }

  return {
    items,
    meta: paginationMeta,
  };
}

export async function fetchLoanApplicationDetail(
  applicationId: number,
  signal?: AbortSignal,
): Promise<LoanApplicationDetail> {
  return losGet<LoanApplicationDetail>(
    `los:application:${applicationId}`,
    `${endpoints.bff.loanApplications}/${applicationId}`,
    undefined,
    signal,
  );
}

export async function submitLoanApplication(
  input: LoanApplicationAddInput,
): Promise<LoanApplicationDetail> {
  return losPost<LoanApplicationDetail>(
    { action: "create", ...input },
    endpoints.bff.loanApplications,
    input.application_charge_payment ? LOAN_FEE_INVALIDATION_KEYS : input.deposit_freezes?.length ? DEPOSIT_LIEN_INVALIDATION_KEYS : LOS_INVALIDATION_KEYS,
  );
}

export async function submitLoanMemberBatch(input: LoanMemberBatchInput): Promise<{ status: number; batch: LoanMemberBatchResult }> {
  return losPost<{ status: number; batch: LoanMemberBatchResult }>(
    { action: "bulk_create", ...input },
    endpoints.bff.loanApplications,
    input.members.some((member) => member.application_charge_payment) ? LOAN_FEE_INVALIDATION_KEYS :
      input.members.some((member) => member.deposit_freezes?.length) ? DEPOSIT_LIEN_INVALIDATION_KEYS : LOS_INVALIDATION_KEYS,
  );
}

export async function updateLoanApplication(
  input: LoanApplicationEditInput,
): Promise<LoanApplicationDetail> {
  return losPost<LoanApplicationDetail>({ action: "edit", ...input });
}

export async function updateLoanApplicationStatus(
  input: LoanApplicationStatusInput,
): Promise<LoanApplicationRow> {
  return losPost<LoanApplicationRow>({ action: "status", ...input });
}

export async function fetchLoanApplicationTimeline(
  applicationId: number,
  signal?: AbortSignal,
): Promise<LoanApplicationTimelineEvent[]> {
  const data = await losGet<unknown>(
    `los:application:${applicationId}:timeline`,
    `${endpoints.bff.loanApplications}/${applicationId}/timeline`,
    undefined,
    signal,
  );
  return extractArray<LoanApplicationTimelineEvent>(data);
}

export async function fetchLoanApplicationBatch(query: LoanBatchLookup, signal?: AbortSignal) {
  const valid = loanBatchLookupSchema.parse(query);
  const data = await losGet<unknown>(`los:batch:${JSON.stringify(valid)}`, endpoints.bff.loanApplicationBatch, valid, signal);
  return loanBatchRecoverySchema.parse(data);
}

export async function fetchCreditAssessmentHistory(applicationId: number, page = 1, perPage = 50, signal?: AbortSignal) {
  const data = await losGet<unknown>(`los:credit-assessment:${applicationId}:${page}:${perPage}`, endpoints.bff.loanCreditAssessments, { application_id: applicationId, page, per_page: perPage }, signal);
  return creditAssessmentPageSchema.parse(data);
}

export async function submitCreditAssessment(input: CreditAssessmentRequest) {
  const payload = creditAssessmentRequestSchema.parse(input);
  try {
    const data = await bffMutate<unknown>(endpoints.bff.loanCreditAssessments, payload, { invalidateKeys: [`los:credit-assessment:${input.application_id}:*`, `los:application:${input.application_id}*`, "los:applications:*", "los:approvals:*", "los:sanction-preview:*"] });
    return creditAssessmentHistoryRowSchema.parse(data);
  } catch (error) { throw toLosClientError(error); }
}

export async function fetchLoanEligibility(
  applicationId: number,
  signal?: AbortSignal,
): Promise<LoanEligibilityResult> {
  return losGet<LoanEligibilityResult>(
    `los:application:${applicationId}:eligibility`,
    `${endpoints.bff.loanApplications}/${applicationId}/eligibility`,
    undefined,
    signal,
  );
}

/* ─── Charges ─────────────────────────────────────────────────────────── */

export async function fetchCharges(
  applicationId: number,
  signal?: AbortSignal,
): Promise<LoanApplicationCharge[]> {
  const data = await losGet<unknown>(
    `los:children:charges:${applicationId}`,
    endpoints.bff.loanApplicationCharges,
    { application_id: applicationId },
    signal,
  );
  return extractArray<LoanApplicationCharge>(data);
}

export async function saveCharge(
  data: Record<string, unknown>,
  action: "add" | "edit" | "status" = "add",
): Promise<LoanApplicationCharge> {
  return losPost<LoanApplicationCharge>(
    { action, ...data },
    endpoints.bff.loanApplicationCharges,
  );
}

export function collectLoanFee(applicationId: number, stage: PayableLoanFeeStage, payment: LoanFeePaymentInput) {
  return losPost<LoanFeePaymentResult>({
    action: stage === "application" ? "collect_application" : "collect_sanction",
    application_id: applicationId, ...payment,
  }, endpoints.bff.loanApplicationCharges, LOAN_FEE_INVALIDATION_KEYS);
}

/* ─── Guarantors ──────────────────────────────────────────────────────── */

export async function fetchGuarantors(
  applicationId: number,
  signal?: AbortSignal,
): Promise<LoanApplicationGuarantor[]> {
  const data = await losGet<unknown>(
    `los:children:guarantors:${applicationId}`,
    endpoints.bff.loanGuarantors,
    { application_id: applicationId },
    signal,
  );
  return extractArray<LoanApplicationGuarantor>(data);
}

export async function saveGuarantor(
  body: Record<string, unknown>,
  action: "add" | "edit" | "status" = "add",
): Promise<LoanApplicationGuarantor> {
  if (typeof File !== "undefined" && body.consent_document instanceof File) {
    const form = new FormData();
    form.set("action", action);
    for (const [key, value] of Object.entries(body)) {
      if (value == null || value === "") continue;
      if (value instanceof File) form.set(key, value);
      else if (key === "consent_date" && typeof value === "string") form.set(key, isoDateToApi(value) ?? value);
      else form.set(key, String(value));
    }
    return losPost<LoanApplicationGuarantor>(form, endpoints.bff.loanGuarantors);
  }
  return losPost<LoanApplicationGuarantor>(
    { action, ...body },
    endpoints.bff.loanGuarantors,
  );
}

/* ─── Mortgages / Collateral ──────────────────────────────────────────── */

export async function fetchMortgages(
  applicationId: number,
  signal?: AbortSignal,
): Promise<LoanApplicationMortgage[]> {
  const data = await losGet<unknown>(
    `los:children:mortgages:${applicationId}`,
    endpoints.bff.loanMortgages,
    { application_id: applicationId },
    signal,
  );
  return extractArray<LoanApplicationMortgage>(data);
}

export async function saveMortgage(
  data: Record<string, unknown>,
  action: "add" | "edit" | "status" = "add",
): Promise<LoanApplicationMortgage> {
  return losPost<LoanApplicationMortgage>(
    { action, ...data },
    endpoints.bff.loanMortgages,
  );
}

/* ─── Projects ────────────────────────────────────────────────────────── */

export async function fetchProjects(
  applicationId: number,
  signal?: AbortSignal,
): Promise<LoanApplicationProject[]> {
  const data = await losGet<unknown>(
    `los:children:projects:${applicationId}`,
    endpoints.bff.loanProjects,
    { application_id: applicationId },
    signal,
  );
  return extractArray<LoanApplicationProject>(data);
}

export async function saveProject(
  data: Record<string, unknown>,
  action: "add" | "edit" = "add",
): Promise<LoanApplicationProject> {
  return losPost<LoanApplicationProject>(
    { action, ...data },
    endpoints.bff.loanProjects,
  );
}

export async function approveProject(projectId: number, remarks: string): Promise<LoanApplicationProject> {
  return losPost<LoanApplicationProject>({ action: "approve", project_id: projectId, remarks }, endpoints.bff.loanProjects);
}

/* ─── Deposit Freezes ─────────────────────────────────────────────────── */

export async function fetchDepositCandidates(query: DepositCandidateQuery, signal?: AbortSignal) {
  return losGet<{ items: DepositCandidate[]; hasMore: boolean }>(
    `los:deposit-candidates:${query.member_id}:${query.branch_id ?? ""}:${query.deposit_type_cd ?? ""}:${query.page ?? 1}:${query.per_page ?? 50}`,
    endpoints.bff.loanDepositCandidates,
    query,
    signal,
  );
}

export async function fetchDepositFreezeList(
  query: import("../schemas/loan-deposit-freeze.schema").DepositFreezeQuery,
  signal?: AbortSignal,
): Promise<LoanApplicationDepositFreeze[]> {
  if ((!query.application_id && !query.freeze_id) || Object.values(query).some((value) => value != null && (!Number.isInteger(value) || value <= 0))) throw new Error("Invalid deposit freeze query");
  const data = await losGet<unknown>(
    `los:children:freezes:${query.application_id ?? ""}:${query.deposit_account_id ?? ""}:${query.freeze_id ?? ""}`,
    endpoints.bff.loanDepositFreezes,
    query,
    signal,
  );
  if (!Array.isArray(data) || data.some((row) => !row || typeof row !== "object" || !Number.isInteger(row.freeze_id) || row.freeze_id <= 0 || !Number.isInteger(row.loan_application_id) || row.loan_application_id <= 0 || !Number.isInteger(row.deposit_account_id) || row.deposit_account_id <= 0 || (query.application_id != null && row.loan_application_id !== query.application_id) || (query.deposit_account_id != null && row.deposit_account_id !== query.deposit_account_id) || (query.freeze_id != null && row.freeze_id !== query.freeze_id))) throw new Error("Invalid deposit freeze list");
  return data as LoanApplicationDepositFreeze[];
}

export async function fetchDepositFreezes(applicationId: number, signal?: AbortSignal, filters: { deposit_account_id?: number; freeze_id?: number } = {}): Promise<LoanApplicationDepositFreeze[]> {
  return fetchDepositFreezeList({ application_id: applicationId, ...filters }, signal);
}

export async function saveDepositFreeze(
  data: Record<string, unknown>,
  action: "add" | "edit" | "status" = "add",
): Promise<LoanApplicationDepositFreeze | { freeze_id: number }> {
  return losPost<LoanApplicationDepositFreeze | { freeze_id: number }>(
    { action, ...data },
    endpoints.bff.loanDepositFreezes,
    DEPOSIT_LIEN_INVALIDATION_KEYS,
  );
}

/* ─── General Settings Lookup ─────────────────────────────────────────── */

export async function fetchLosGeneralSettingFlag(
  code: string,
  signal?: AbortSignal,
): Promise<"enabled" | "disabled" | "unknown"> {
  try {
    const settings = await bffGet<GeneralSetting[]>("/api/master/general-settings", {
      signal,
      dedupeKey: "los:general-settings",
      scope: "auth",
      ttlMs: 0,
    });
    const normalized = code.trim().toLowerCase();
    const matches = Array.isArray(settings)
      ? settings.filter((item) => item.code.trim().toLowerCase() === normalized)
      : [];
    if (matches.length !== 1) return "unknown";
    return matches[0]!.isActive ? "enabled" : "disabled";
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    return "unknown";
  }
}

/* ─── Field Verification & Inspections ────────────────────────────────── */

export function getLoanInspectionPhotoUrl(inspectionId: number, evidenceIndex?: number): string {
  const params = buildBffSearchParams({ inspection_id: inspectionId, evidence_index: evidenceIndex });
  return `${endpoints.bff.loanInspectionPhoto}?${params}`;
}

export async function fetchLoanInspections(
  query: LoanInspectionListQuery = {},
  signal?: AbortSignal,
) {
  const params = {
    pending_only: query.pending_only === undefined ? undefined : Number(query.pending_only),
    application_id: query.application_id,
    inspection_id: query.inspection_id,
    fo_id: query.fo_id,
    branch_id: query.branch_id,
    inspection_result_cd: query.inspection_result_cd,
    from_date: query.from_date ? (isoDateToApi(query.from_date) ?? query.from_date) : undefined,
    to_date: query.to_date ? (isoDateToApi(query.to_date) ?? query.to_date) : undefined,
    keyword: query.keyword,
    page: query.page,
    per_page: query.per_page,
  };
  return losGet<{ items: LoanInspectionRow[]; total: number; meta: { total: number; page: number; per_page: number; last_page: number; has_more: boolean } }>(
    `los:inspections:${JSON.stringify(params)}`,
    endpoints.bff.loanInspections,
    params,
    signal,
  );
}

export async function saveLoanInspection(
  data: FormData | Record<string, unknown>,
  action: "add" | "edit" = "add",
): Promise<LoanInspectionRow> {
  if (typeof FormData !== "undefined" && data instanceof FormData) {
    const outbound = new FormData();
    for (const [key, value] of data.entries()) {
      if (key === "photo_path") continue;
      if ((key === "inspection_date" || key === "schedule_visit_date") && typeof value === "string" && value.trim()) {
        outbound.append(key, isoDateToApi(value.trim()) ?? value.trim());
      } else {
        outbound.append(key, value);
      }
    }
    outbound.set("action", action);
    return losPost<LoanInspectionRow>(outbound, endpoints.bff.loanInspections);
  }

  const record = { ...(data as Record<string, unknown>) };
  delete record.photo_path;
  if (typeof record.inspection_date === "string" && record.inspection_date.trim()) {
    record.inspection_date = isoDateToApi(record.inspection_date.trim()) ?? record.inspection_date.trim();
  }
  if (typeof record.schedule_visit_date === "string" && record.schedule_visit_date.trim()) {
    record.schedule_visit_date = isoDateToApi(record.schedule_visit_date.trim()) ?? record.schedule_visit_date.trim();
  }

  return losPost<LoanInspectionRow>(
    { action, ...record },
    endpoints.bff.loanInspections,
  );
}

/* ─── Sanction Preview & Approval ─────────────────────────────────────── */

function readNumericFields<T extends object>(row: T, fields: readonly (keyof T)[]): T {
  const result = { ...row };
  for (const field of fields) {
    const value = row[field];
    if (typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim())) {
      Object.assign(result, { [field]: Number(value) });
    }
  }
  return result;
}

export async function fetchSanctionPreview(
  query: LoanSanctionPreviewQuery,
  approval = false,
  signal?: AbortSignal,
): Promise<LoanSanctionPreviewResult> {
  const params = {
    application_id: query.application_id,
    sanctioned_amount: query.sanctioned_amount,
    interest_rate: query.interest_rate,
    loan_duration: query.loan_duration,
    repay_schedule_cd: query.repay_schedule_cd,
    moratorium_days: query.moratorium_days,
    first_due_date: query.first_due_date
      ? (isoDateToApi(query.first_due_date) ?? query.first_due_date)
      : undefined,
  };
  const key = `los:sanction-preview:${approval ? "approval" : "los"}:${JSON.stringify(params)}`;

  const preview = await losGet<LoanSanctionPreviewResult>(
    key,
    approval ? `${financeApprovalBffPath}/loan/preview` : endpoints.bff.loanSanctionPreview,
    params,
    signal,
  );
  if (!preview || Number(preview.application_id) !== query.application_id) {
    throw { status: 502, message: "Invalid loan sanction preview" } satisfies LosClientError;
  }
  const terms = readNumericFields(preview, [
    "application_id", "sanctioned_amount", "interest_rate", "app_interest_rate", "intt_type_cd",
    "repay_type_cd", "loan_duration", "repay_schedule_cd", "moratorium_days", "installment_amount",
    "total_interest", "total_repayable", "apr_percent", "total_deductions", "net_disbursal_amount",
    "application_charges_total", "sanction_charges_total", "disbursement_charges_total", "waived_charges_total",
    "already_settled_charges_total", "schedule_installment_count", "schedule_expected_count",
    "total_charges", "upfront_payment_total", "apr_net_amount",
  ]);
  return {
    ...terms,
    schedule_preview: preview.schedule_preview?.map((row) => readNumericFields(row, [
      "installment_no", "principal_due", "interest_due", "total_due", "outs_principal",
    ])) ?? [],
    upfront_deductions: preview.upfront_deductions?.map((row) => readNumericFields(row, [
      "charge_amount", "tax_amount", "waived_amount", "net_amount", "deduct_during_cd",
    ])) ?? [],
  };
}

export async function fetchLoanApprovals(
  query: LoanApprovalListQuery = {},
  approval = false,
  signal?: AbortSignal,
): Promise<LoanApprovalListResult> {
  const params = {
    pending_only: approval ? 1 : query.pending_only === undefined ? undefined : Number(query.pending_only),
    approval_status_cd: query.approval_status_cd,
    application_id: query.application_id,
    loan_approval_id: query.loan_approval_id,
    branch_id: query.branch_id,
    from_date: query.from_date
      ? (isoDateToApi(query.from_date) ?? query.from_date)
      : undefined,
    to_date: query.to_date
      ? (isoDateToApi(query.to_date) ?? query.to_date)
      : undefined,
    keyword: query.keyword,
    page: query.page,
    per_page: query.per_page,
  };
  const key = `los:approvals:${approval ? "approval" : "los"}:${JSON.stringify(params)}`;

  const path = approval ? `${financeApprovalBffPath}/loan` : endpoints.bff.loanApprovals;
  const search = buildBffSearchParams(params).toString();
  const { data, meta } = await bffGetEnvelope<LoanApprovalListResult | LoanApprovalRow[]>(
    search ? `${path}?${search}` : path,
    { dedupeKey: key, signal, ttlMs: 0, scope: "auth" },
  );
  if (!data || (!Array.isArray(data) && !Array.isArray(data.items))) {
    throw { status: 502, message: "Invalid loan approval list" } satisfies LosClientError;
  }
  const items = Array.isArray(data) ? data : data.items;
  const page = query.page ?? 1;
  const perPage = query.per_page ?? 50;
  const pagination = parsePaginationMeta(meta ?? (!Array.isArray(data) ? data.meta : null), {
    total: Array.isArray(data) ? items.length : data.total,
    page,
    perPage,
  });
  return {
    items,
    total: pagination.total,
    meta: {
      total: pagination.total,
      page: pagination.page,
      per_page: pagination.perPage,
      last_page: pagination.lastPage,
      has_more: pagination.hasMore,
    },
  };
}

export async function submitLoanApproval(
  input: LoanApprovalAddInput,
  approval = false,
): Promise<LoanApprovalAddResult> {
  const converted = {
    ...input,
    ...(input.first_due_date
      ? { first_due_date: isoDateToApi(input.first_due_date) ?? input.first_due_date }
      : {}),
  };
  return losPost<LoanApprovalAddResult>(
    converted,
    approval ? `${financeApprovalBffPath}/loan/action` : endpoints.bff.loanApprovals,
    input.sanction_charge_payment ? LOAN_FEE_INVALIDATION_KEYS : input.approval_status_cd === 2 ? DEPOSIT_LIEN_INVALIDATION_KEYS : LOS_INVALIDATION_KEYS,
  );
}
