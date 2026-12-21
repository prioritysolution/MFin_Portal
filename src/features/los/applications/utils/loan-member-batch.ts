import type { LoanMemberBatchInput, LoanMemberBatchMember } from "../../types/los.types";
export type LoanMemberBatchDraftMember = LoanMemberBatchMember & { payment_mode_cd?: 1 | 3 | 4; bank_name?: string; prev_account_id?: number };

/** Construct only documented member-batch fields. No inferred destination. */
export function buildMemberBatchInput(header: Omit<LoanMemberBatchInput, "member_terms_mode" | "members">, members: readonly LoanMemberBatchDraftMember[]): LoanMemberBatchInput {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(header.request_id)) throw new Error("Invalid batch request ID");
  if (!Number.isInteger(header.group_id) || header.group_id <= 0 || !/^\d{4}-\d{2}-\d{2}$/.test(header.application_date ?? "")) throw new Error("Invalid batch header");
  if (!members.length || new Set(members.map((member) => member.customer_id)).size !== members.length) throw new Error("Invalid batch members");
  const items = members.map((member): LoanMemberBatchMember => {
    if (!Number.isInteger(member.customer_id) || member.customer_id <= 0 || [member.scheme_id ?? header.scheme_id, member.appl_tenure ?? header.appl_tenure, member.repay_duration_cd ?? header.repay_duration_cd].some((value) => !Number.isInteger(value) || (value ?? 0) <= 0) || !Number.isFinite(member.requested_amount) || member.requested_amount <= 0) throw new Error("Invalid member terms");
    const base = { customer_id: member.customer_id, requested_amount: member.requested_amount, scheme_id: member.scheme_id, purpose_id: member.purpose_id, appl_tenure: member.appl_tenure, repay_duration_cd: member.repay_duration_cd, cust_id_joint1: member.cust_id_joint1, cust_id_joint2: member.cust_id_joint2, guarantors: member.guarantors, mortgages: member.mortgages, project: member.project, deposit_freezes: member.deposit_freezes, ...(member.household ? { household: member.household } : {}), ...(member.prev_outs_amt != null ? { prev_outs_amt: member.prev_outs_amt } : {}), remarks: member.remarks || undefined };
    if (member.payment_mode_cd == null) return { ...base, ...(member.beneficiary_name ? { beneficiary_name: member.beneficiary_name } : {}), ...(member.bank_account_no ? { bank_account_no: member.bank_account_no } : {}), ...(member.ifsc_code ? { ifsc_code: member.ifsc_code } : {}), ...(member.sb_account_id != null ? { sb_account_id: member.sb_account_id } : {}) };
    if (member.payment_mode_cd === 1) return base;
    if (member.payment_mode_cd === 3) {
      const beneficiary = member.beneficiary_name?.trim();
      const account = member.bank_account_no?.trim();
      const ifsc = member.ifsc_code?.trim();
      if (!account && !ifsc) return { ...base, ...(beneficiary ? { beneficiary_name: beneficiary } : {}) };
      if (!account || account.includes("*") || !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc ?? "")) throw new Error("Invalid bank destination");
      return { ...base, ...(beneficiary ? { beneficiary_name: beneficiary } : {}), bank_account_no: account, ifsc_code: ifsc };
    }
    if (member.payment_mode_cd === 4 && Number.isInteger(member.sb_account_id) && (member.sb_account_id ?? 0) > 0) return { ...base, sb_account_id: member.sb_account_id };
    throw new Error("Invalid payment destination");
  });
  return { request_id: header.request_id, group_id: header.group_id, application_date: header.application_date, scheme_id: header.scheme_id, branch_id: header.branch_id, fo_id: header.fo_id, purpose_id: header.purpose_id, remarks: header.remarks, appl_tenure: header.appl_tenure, repay_duration_cd: header.repay_duration_cd, members: items };
}

/** Store an immutable serialized request for identical retries within the current draft. */
export function freezeMemberBatch(input: LoanMemberBatchInput): string {
  return JSON.stringify(input);
}

/** Keep member drafts intact while forcing quotes to be refreshed for new terms. */
export function invalidateMemberQuotes<T extends { quotation?: unknown; quoteKey?: string }>(members: readonly T[]): Array<Omit<T, "quotation" | "quoteKey"> & { quotation: null; quoteKey: undefined }> {
  return members.map((member) => ({ ...member, quotation: null, quoteKey: undefined }));
}
