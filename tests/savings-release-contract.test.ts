import assert from "node:assert/strict";
import { test } from "node:test";
import { STATUS_PENDING, STATUS_POSTED, STATUS_REJECTED } from "../src/features/deposits/savings-transaction/savings-transaction.constants";
import { savingsTransactionDtoSchema } from "../src/features/deposits/savings-transaction/schemas/savings-transaction.schema";
import { mapGroupCollectionBatch } from "../src/features/deposits/savings-transaction/mappers/savings-group-collection.mapper";

test("group 48 status codes distinguish pending, posted and rejected", () => {
  assert.equal(STATUS_PENDING, 1);
  assert.equal(STATUS_POSTED, 2);
  assert.equal(STATUS_REJECTED, 3);
  const result = mapGroupCollectionBatch({ batch_id: 4, group_id: 5, trans_type_cd: 1, items: [
    { member_id: 1, account_id: 11, trans_id: 21, trans_no: "P", status_cd: 1, amount: 10, balance_after: null },
    { member_id: 2, account_id: 12, trans_id: 22, trans_no: "A", status_cd: 2, amount: 20, balance_after: 30 },
  ] });
  assert.equal(result.pendingCount, 1);
  assert.equal(result.postedCount, 1);
  assert.equal(result.rejectedCount, 0);
  assert.deepEqual(result.items.map((item) => item.status), [STATUS_PENDING, STATUS_POSTED]);
});

test("batch response counts are preserved when supplied by the server", () => {
  const result = mapGroupCollectionBatch({ batch_id: 4, group_id: 5, trans_type_cd: 1, pending_count: 1, posted_count: 1, rejected_count: 1, items: [
    { member_id: 1, account_id: 11, trans_id: 21, trans_no: "P", status_cd: 1, amount: 10, balance_after: null },
    { member_id: 2, account_id: 12, trans_id: 22, trans_no: "A", status_cd: 2, amount: 20, balance_after: 30 },
    { member_id: 3, account_id: 13, trans_id: 23, trans_no: "R", status_cd: 3, amount: 5, balance_after: null },
  ] });
  assert.deepEqual([result.postedCount, result.pendingCount, result.rejectedCount], [1, 1, 1]);
});

test("transaction history rejects missing financial values rather than inventing zeros", () => {
  const row = { trans_id: 9, account_id: 5, trans_type_cd: 1, trans_amount: "12.50", status_cd: 2 };
  assert.equal(savingsTransactionDtoSchema.parse(row).trans_amount, 12.5);
  for (const key of ["trans_type_cd", "trans_amount", "status_cd"]) {
    const incomplete: Record<string, unknown> = { ...row };
    delete incomplete[key];
    assert.equal(savingsTransactionDtoSchema.safeParse(incomplete).success, false);
  }
});
