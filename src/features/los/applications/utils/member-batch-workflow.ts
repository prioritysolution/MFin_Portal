import type { LoanMemberBatchInput, LoanMemberBatchResult, LoanApplicationQuoteInput } from "../../types/los.types";
import type { GroupMemberDraft } from "../schemas/loan-application.schema";
import type { LoanSchemeSetup } from "@/features/master/loan-schemes/types/loan-schemes.types";
import type { LoanSchemeSlab } from "@/features/master/loan-roi-slabs/types/loan-roi-slabs.types";
import { resolveLoanBatchMembers } from "./loan-batch-mapping";
import { resolveApplicableSlab } from "./loan-calculations";
import type { LoanBatchLookup, LoanBatchRecovery } from "../../schemas/loan-batch-recovery.schema";
import { schemeRepaymentDuration } from "./scheme-duration";

export function memberQuoteTerms(member: GroupMemberDraft, scheme: LoanSchemeSetup | null, slabs: LoanSchemeSlab[], date: string, scope: string, legacyTenure: number, legacyPurpose: number | null, independent: boolean) {
  if (independent && !member.inheritScheme && member.memberScheme) scheme = member.memberScheme;
  if (independent && member.memberScheme?.id === scheme?.id && member.memberSlabs) slabs = member.memberSlabs;
  const amount = Number(member.requestedAmount) || 0;
  const tenure = independent && !member.inheritTenure ? member.tenure ?? 0 : legacyTenure;
  const purpose = independent ? member.purposeId ?? legacyPurpose : legacyPurpose;
  const resolution = scheme ? resolveApplicableSlab(slabs, scheme.id, amount, date) : { status: "idle" as const, slab: null, matchingSlabs: [] };
  const schedule = resolution.slab?.repayScheduleCd ?? scheme?.repayScheduleCd;
  const duration = schemeRepaymentDuration(scheme, resolution.slab?.repayScheduleCd);
  const input: LoanApplicationQuoteInput | null = scheme && resolution.slab && duration && tenure > 0 ? { scheme_id: scheme.id, application_date: date, appl_amount: amount, appl_tenure: tenure, repay_duration_cd: duration, ...(purpose ? { purpose_id: purpose } : {}), member_id: member.customerId } : null;
  const key = input ? JSON.stringify([input, resolution.slab?.id, schedule, scope]) : "";
  const quotation = key && member.quoteKey === key ? member.quotation ?? null : null;
  return { amount, tenure, purpose, scheme, resolution, duration, quotation };
}

/** randomUUID is secure-context-only in browsers; getRandomValues also works
 * on HTTP LAN installations. Never use Math.random for idempotency keys. */
export function createBatchRequestId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

type Identity = { application_id: number; cust_id_primary: number; batch_id: number | null };
export type BatchAttempt = { frozen: string; result: LoanMemberBatchResult | null };
export async function executeMemberBatch(attempt: BatchAttempt, submit: (input: LoanMemberBatchInput) => Promise<{ status: number; batch: LoanMemberBatchResult }>, read: (id: number) => Promise<Identity>, onResult: (result: LoanMemberBatchResult) => void) {
  const input = JSON.parse(attempt.frozen) as LoanMemberBatchInput;
  let result = attempt.result;
  if (!result) {
    const response = await submit(input);
    if ((response.status !== 201 && response.status !== 200) || response.batch.request_id !== input.request_id || response.batch.replayed !== (response.status === 200)) throw new Error("Unexpected member batch response");
    result = response.batch;
    // Store receipt before attempting read-back; a failure must never recreate the batch.
    onResult(result);
  }
  if (result.request_id !== input.request_id) throw new Error("Unexpected member batch request ID");
  const mapping = await resolveLoanBatchMembers(result, input.members.map((m) => m.customer_id), read);
  return { result, mapping };
}

export function indexedBatchErrors(details: unknown, members: readonly { customer_id: number }[]): Record<number, string[]> {
  if (!details || typeof details !== "object") return {};
  const obj = details as Record<string, unknown>;
  const source = obj.fieldErrors ?? obj.errors ?? obj;
  if (!source || typeof source !== "object") return {};
  const result: Record<number, string[]> = {};
  for (const [key, values] of Object.entries(source)) {
    const match = /^members\.(\d+)\.(.+)$/.exec(key);
    if (!match || !Array.isArray(values)) continue;
    const id = members[Number(match[1])]?.customer_id;
    if (id == null) continue;
    (result[id] ??= []).push(...values.filter((v): v is string => typeof v === "string").map((value) => `${match[2]}: ${value}`));
  }
  return result;
}

/** The BFF supplies sanitized validation messages; retain field paths for review. */
export function validationErrorSummary(message: string, details: unknown): string {
  if (!details || typeof details !== "object" || Array.isArray(details)) return message;
  const record = details as Record<string, unknown>;
  const lines: string[] = [];
  if (Array.isArray(record.formErrors)) {
    lines.push(...record.formErrors.filter((item): item is string => typeof item === "string"));
  }
  const fields = record.fieldErrors;
  if (fields && typeof fields === "object" && !Array.isArray(fields)) {
    for (const [key, values] of Object.entries(fields)) {
      if (/^members\.\d+\./.test(key)) continue;
      if (!Array.isArray(values)) continue;
      for (const value of values) if (typeof value === "string") lines.push(`${key}: ${value}`);
    }
  }
  const unique = [...new Set(lines)].slice(0, 20);
  return unique.length ? [message, ...unique].join("\n") : message;
}

export async function reconcileRecoveredBatch(batch: LoanBatchRecovery, lookup: LoanBatchLookup, read: (id: number) => Promise<Identity>): Promise<Map<number, number>> {
  if ((lookup.request_id && lookup.request_id !== batch.request_id) || (lookup.batch_id && lookup.batch_id !== batch.batch_id) || (lookup.branch_id && lookup.branch_id !== batch.branch_id) || batch.recovery_status !== "completed" || batch.application_count < 1 || batch.applications.length !== batch.application_count) throw new Error("Batch reconciliation required");
  const members = new Set<number>();
  const applications = new Set<number>();
  const mapping = new Map<number, number>();
  for (const item of batch.applications) {
    if (members.has(item.member_id) || applications.has(item.application_id)) throw new Error("Batch reconciliation required");
    members.add(item.member_id); applications.add(item.application_id);
    const detail = await read(item.application_id);
    if (detail.application_id !== item.application_id || detail.cust_id_primary !== item.member_id || detail.batch_id !== batch.batch_id) throw new Error("Batch reconciliation required");
    mapping.set(item.member_id, item.application_id);
  }
  return mapping;
}
