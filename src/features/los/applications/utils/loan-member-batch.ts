import type { LoanMemberBatchInput, LoanMemberBatchMember } from "../../types/los.types";
import { isoDateToApi } from "@/lib/date-format";
export type LoanMemberBatchDraftMember = LoanMemberBatchMember;

/** Construct only documented member-batch fields. No inferred destination. */
export function buildMemberBatchInput(header: Omit<LoanMemberBatchInput, "member_terms_mode" | "members">, members: readonly LoanMemberBatchDraftMember[]): LoanMemberBatchInput {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(header.request_id)) throw new Error("Invalid batch request ID");
  if (!Number.isInteger(header.group_id) || header.group_id <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(header.application_date ?? "")) throw new Error("Invalid batch header");
  if (!members.length || new Set(members.map((member) => member.customer_id)).size !== members.length) throw new Error("Invalid batch members");
  const items = members.map((member): LoanMemberBatchMember => {
    if (!Number.isInteger(member.customer_id) || member.customer_id <= 0 || [member.scheme_id ?? header.scheme_id, member.appl_tenure ?? header.appl_tenure, member.repay_duration_cd ?? header.repay_duration_cd].some((value) => !Number.isInteger(value) || (value ?? 0) <= 0) || !Number.isFinite(member.requested_amount) || member.requested_amount <= 0) throw new Error("Invalid member terms");
    const account = member.bank_account_no?.trim() || undefined;
    const ifsc = member.ifsc_code?.trim().toUpperCase() || undefined;
    if (account?.includes("*") || Boolean(account) !== Boolean(ifsc) || (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc))) {
      throw new Error("Enter a valid bank account number and IFSC together");
    }
    return {
      customer_id: member.customer_id,
      ecs_mode: member.ecs_mode ?? false,
      tentative_visit_date: member.tentative_visit_date ? isoDateToApi(member.tentative_visit_date) : undefined,
      requested_amount: member.requested_amount,
      scheme_id: member.scheme_id,
      purpose_id: member.purpose_id,
      appl_tenure: member.appl_tenure,
      repay_duration_cd: member.repay_duration_cd,
      cust_id_joint1: member.cust_id_joint1,
      cust_id_joint2: member.cust_id_joint2,
      guarantors: member.guarantors,
      mortgages: member.mortgages,
      project: member.project,
      deposit_freezes: member.deposit_freezes,
      household: member.household,
      prev_outs_amt: member.prev_outs_amt,
      remarks: member.remarks?.trim() || undefined,
      beneficiary_name: member.beneficiary_name?.trim() || undefined,
      bank_account_no: account,
      ifsc_code: ifsc,
      sb_account_id: member.sb_account_id,
      application_charge_payment: member.application_charge_payment,
    };
  });
  return { request_id: header.request_id, group_id: header.group_id, application_date: isoDateToApi(header.application_date) ?? undefined, scheme_id: header.scheme_id, branch_id: header.branch_id, fo_id: header.fo_id, purpose_id: header.purpose_id, remarks: header.remarks, appl_tenure: header.appl_tenure, repay_duration_cd: header.repay_duration_cd, members: items };
}

/** Store an immutable serialized request for identical retries within the current draft. */
export function freezeMemberBatch(input: LoanMemberBatchInput): string {
  return JSON.stringify(input);
}

/** Keep member drafts intact while forcing quotes to be refreshed for new terms. */
export function invalidateMemberQuotes<T extends { quotation?: unknown; quoteKey?: string }>(members: readonly T[]): Array<Omit<T, "quotation" | "quoteKey"> & { quotation: null; quoteKey: undefined }> {
  return members.map((member) => ({ ...member, quotation: null, quoteKey: undefined }));
}
