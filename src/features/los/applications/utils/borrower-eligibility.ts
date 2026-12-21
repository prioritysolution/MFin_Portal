import type { LoanBorrowerLookupItem, LoanBorrowerLookupQuery } from "../../types/los.types";

/** Search only documented fields and identify the selected borrower by member ID. */
export async function findBorrowerEligibility(
  member: { memberId: number; refCode?: string | null; mobileNo?: string | null; memberName?: string | null; branchId?: number | null; groupId?: number | null },
  lookup: (query: LoanBorrowerLookupQuery, signal?: AbortSignal) => Promise<{ items: LoanBorrowerLookupItem[]; total: number }>,
  signal?: AbortSignal,
): Promise<{ item: LoanBorrowerLookupItem | null; incomplete: boolean }> {
  const keywords = [...new Set([member.refCode, member.mobileNo, member.memberName].map((value) => value?.trim()).filter((value): value is string => Boolean(value)))];
  if (!keywords.length) return { item: null, incomplete: true };
  let incomplete = false;
  for (const keyword of keywords) {
    const perPage = 100;
    for (let page = 1; page <= 10; page++) {
      const result = await lookup({ keyword, ...(member.branchId ? { branch_id: member.branchId } : {}), ...(member.groupId ? { group_id: member.groupId } : {}), cust_type_cd: member.groupId ? 1 : 2, eligible_only: Boolean(member.groupId), page, per_page: perPage }, signal);
      const match = result.items.find((item) => item.member_id === member.memberId);
      if (match) return { item: match, incomplete: false };
      if (result.items.length === 0) {
        if (result.total > (page - 1) * perPage) incomplete = true;
        break;
      }
      if (page * perPage >= result.total) break;
      if (page === 10) incomplete = true;
    }
  }
  return { item: null, incomplete };
}
