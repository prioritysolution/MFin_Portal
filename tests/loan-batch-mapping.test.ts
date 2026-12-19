import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolveLoanBatchMembers } from "../src/features/los/applications/utils/loan-batch-mapping";

describe("member application batch reconciliation", () => {
  const batch = { batch_id: 7, request_id: "request", replayed: false, applications: [{ application_id: 102 }, { application_id: 101 }] };
  it("resolves identities from application reads, independent of response order", async () => {
    const result = await resolveLoanBatchMembers(batch, [1, 2], async (id) => ({ application_id: id, batch_id: 7, cust_id_primary: id === 101 ? 1 : 2 }));
    assert.equal(result.get(1), 101); assert.equal(result.get(2), 102);
  });
  it("blocks duplicate identities, wrong batches and duplicate application IDs", async () => {
    await assert.rejects(resolveLoanBatchMembers(batch, [1, 2], async (id) => ({ application_id: id, batch_id: 7, cust_id_primary: 1 })));
    await assert.rejects(resolveLoanBatchMembers(batch, [1, 2], async (id) => ({ application_id: id, batch_id: 8, cust_id_primary: id === 101 ? 1 : 2 })));
    await assert.rejects(resolveLoanBatchMembers({ ...batch, applications: [{ application_id: 101 }, { application_id: 101 }] }, [1, 2], async () => { throw new Error("should not read"); }));
  });
});
