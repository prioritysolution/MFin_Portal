/**
 * Browser-safe LOS and Loan Application helpers — BFF only.
 * Uses `bffGet`, `bffMutate`, `dedupeRequest`, and `AbortSignal` forwarding
 * without caching sensitive application, balance, KYC, or approval payloads.
 */

import { endpoints } from "@/lib/api/endpoints";
import { financeApprovalBffPath } from "@/lib/api/finance-approval-endpoints";
import { convertApiDates } from "@/lib/api/api-dates";
import { isoDateToApi } from "@/lib/date-format";
import {
  bffGet,
  bffMutate,
  buildBffSearchParams,
  dedupeRequest,
  isBffClientError,
} from "@/lib/client";
import {
  readApprovalData,
  readApprovalList,
} from "@/features/finance-approval/services/finance-approval-client";
import type {
  LoanApplicationAddInput,
  LoanApplicationBulkAddInput,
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
  LoanApprovalRow,
  LoanBorrowerLookupItem,
  LoanBorrowerLookupQuery,
  LoanEligibilityResult,
  LoanInspectionListQuery,
  LoanInspectionRow,
  LoanSanctionPreviewQuery,
  LoanSanctionPreviewResult,
} from "../types/los.types";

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

async function losPost<T>(body: unknown, path: string = endpoints.bff.loanApplications): Promise<T> {
  try {
    return await bffMutate<T>(path, body, {
      invalidateKeys: LOS_INVALIDATION_KEYS,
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
  return losPost<LoanApplicationDetail>({ action: "create", ...input });
}

export async function submitLoanApplicationBulk(
  input: LoanApplicationBulkAddInput,
): Promise<LoanApplicationDetail> {
  return losPost<LoanApplicationDetail>({ action: "bulk_create", ...input });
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

/* ─── Deposit Freezes ─────────────────────────────────────────────────── */

export async function fetchDepositFreezes(
  applicationId: number,
  signal?: AbortSignal,
): Promise<LoanApplicationDepositFreeze[]> {
  const data = await losGet<unknown>(
    `los:children:freezes:${applicationId}`,
    endpoints.bff.loanDepositFreezes,
    { application_id: applicationId },
    signal,
  );
  return extractArray<LoanApplicationDepositFreeze>(data);
}

export async function saveDepositFreeze(
  data: Record<string, unknown>,
  action: "add" | "edit" | "status" = "add",
): Promise<LoanApplicationDepositFreeze> {
  return losPost<LoanApplicationDepositFreeze>(
    { action, ...data },
    endpoints.bff.loanDepositFreezes,
  );
}

/* ─── Field Verification & Inspections ────────────────────────────────── */

export async function fetchLoanInspections(
  query: LoanInspectionListQuery = {},
  signal?: AbortSignal,
): Promise<{ items: LoanInspectionRow[]; total: number }> {
  const params = {
    pending_only: query.pending_only ? 1 : undefined,
    application_id: query.application_id,
    inspection_id: query.inspection_id,
    fo_id: query.fo_id,
    branch_id: query.branch_id,
    inspection_result_cd: query.inspection_result_cd,
    from_date: query.from_date,
    to_date: query.to_date,
    keyword: query.keyword,
    page: query.page,
    per_page: query.per_page,
  };
  const data = await losGet<unknown>(
    `los:inspections:${JSON.stringify(params)}`,
    endpoints.bff.loanInspections,
    params,
    signal,
  );
  return extractItemsAndTotal<LoanInspectionRow>(data);
}

export async function saveLoanInspection(
  data: Record<string, unknown>,
  action: "add" | "edit" = "add",
): Promise<LoanInspectionRow> {
  return losPost<LoanInspectionRow>(
    { action, ...data },
    endpoints.bff.loanInspections,
  );
}

/* ─── Sanction Preview & Approval ─────────────────────────────────────── */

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
      ? approval
        ? (isoDateToApi(query.first_due_date) ?? query.first_due_date)
        : query.first_due_date
      : undefined,
  };
  const key = `los:sanction-preview:${approval ? "approval" : "los"}:${JSON.stringify(params)}`;

  if (!approval) {
    return losGet<LoanSanctionPreviewResult>(
      key,
      endpoints.bff.loanSanctionPreview,
      params,
      signal,
    );
  }

  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v != null && v !== "") sp.set(k, String(v));
  }
  return dedupeRequest(
    key,
    async (upstreamSignal) => {
      const res = await fetch(
        `${financeApprovalBffPath}/loan/preview?${sp.toString()}`,
        {
          headers: { Accept: "application/json" },
          cache: "no-store",
          signal: upstreamSignal,
        },
      );
      return convertApiDates(
        await readApprovalData<LoanSanctionPreviewResult>(res),
        "in",
      ) as LoanSanctionPreviewResult;
    },
    { signal, ttlMs: 0, scope: "auth" },
  );
}

export async function fetchLoanApprovals(
  query: LoanApprovalListQuery = {},
  approval = false,
  signal?: AbortSignal,
): Promise<{ items: LoanApprovalRow[]; total: number }> {
  const params = {
    pending_only: query.pending_only ? 1 : undefined,
    approval_status_cd: query.approval_status_cd,
    application_id: query.application_id,
    loan_approval_id: query.loan_approval_id,
    branch_id: query.branch_id,
    from_date: query.from_date
      ? approval
        ? (isoDateToApi(query.from_date) ?? query.from_date)
        : query.from_date
      : undefined,
    to_date: query.to_date
      ? approval
        ? (isoDateToApi(query.to_date) ?? query.to_date)
        : query.to_date
      : undefined,
    keyword: query.keyword,
    page: query.page,
    per_page: query.per_page,
  };
  const key = `los:approvals:${approval ? "approval" : "los"}:${JSON.stringify(params)}`;

  if (!approval) {
    const data = await losGet<unknown>(
      key,
      endpoints.bff.loanApprovals,
      params,
      signal,
    );
    return extractItemsAndTotal<LoanApprovalRow>(data);
  }

  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v != null && v !== "") sp.set(k, String(v));
  }
  const url = `${financeApprovalBffPath}/loan${sp.toString() ? `?${sp.toString()}` : ""}`;
  return dedupeRequest(
    key,
    async (upstreamSignal) => {
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
        cache: "no-store",
        signal: upstreamSignal,
      });
      const { items, meta } = await readApprovalList<LoanApprovalRow>(res);
      return {
        items: convertApiDates(items, "in") as LoanApprovalRow[],
        total: meta.total,
      };
    },
    { signal, ttlMs: 0, scope: "auth" },
  );
}

export async function submitLoanApproval(
  input: LoanApprovalAddInput,
  approval = false,
): Promise<LoanApprovalAddResult> {
  if (!approval) {
    return losPost<LoanApprovalAddResult>(input, endpoints.bff.loanApprovals);
  }
  return bffMutate<LoanApprovalAddResult>(
    `${financeApprovalBffPath}/loan/action`,
    convertApiDates(input, "out"),
    { invalidateKeys: LOS_INVALIDATION_KEYS },
  );
}
