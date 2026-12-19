import type { LoanMemberBatchResult } from "../../types/los.types";

type ApplicationIdentity = { application_id: number; cust_id_primary: number; batch_id: number | null };

/** Verify the complete batch before any member-specific child action. */
export async function resolveLoanBatchMembers(
  batch: LoanMemberBatchResult,
  memberIds: readonly number[],
  readApplication: (id: number) => Promise<ApplicationIdentity>,
): Promise<Map<number, number>> {
  if (!Number.isInteger(batch.batch_id) || batch.batch_id <= 0 || !memberIds.length || new Set(memberIds).size !== memberIds.length || batch.applications.length !== memberIds.length) throw new Error("Batch reconciliation required");
  const ids = batch.applications.map((item) => item.application_id);
  if (ids.some((id) => !Number.isInteger(id) || id <= 0) || new Set(ids).size !== ids.length) throw new Error("Batch reconciliation required");
  const members = new Set(memberIds);
  const mapping = new Map<number, number>();
  for (const entry of batch.applications) {
    const identity = entry.cust_id_primary != null && entry.batch_id != null
      ? { application_id: entry.application_id, cust_id_primary: entry.cust_id_primary, batch_id: entry.batch_id }
      : await readApplication(entry.application_id);
    if (identity.application_id !== entry.application_id || identity.batch_id !== batch.batch_id || !members.has(identity.cust_id_primary) || mapping.has(identity.cust_id_primary)) throw new Error("Batch reconciliation required");
    mapping.set(identity.cust_id_primary, identity.application_id);
  }
  if (mapping.size !== members.size) throw new Error("Batch reconciliation required");
  return mapping;
}
