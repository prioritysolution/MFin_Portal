import assert from "node:assert/strict";
import { test } from "node:test";
import { findBorrowerEligibility } from "../src/features/los/applications/utils/borrower-eligibility";
import type { LoanBorrowerLookupItem, LoanBorrowerLookupQuery } from "../src/features/los/types/los.types";

const row = (id: number) => ({ member_id: id, kyc_verified: true, overdue_amount: 0, pending_application_no: null }) as LoanBorrowerLookupItem;

test("uses documented reference code and verifies the selected member ID", async () => {
  const queries: LoanBorrowerLookupQuery[] = [];
  const result = await findBorrowerEligibility({ memberId: 4, refCode: "MEM-00004", mobileNo: "12345", memberName: "Example", branchId: 1 }, async (query) => {
    queries.push(query);
    return { items: [row(4)], total: 1 };
  });
  assert.equal(queries[0].keyword, "MEM-00004");
  assert.equal(queries[0].eligible_only, false);
  assert.equal(queries[0].branch_id, 1);
  assert.equal(result.item?.member_id, 4);
});

test("searches later pages and falls back to mobile when a reference search has no match", async () => {
  const calls: string[] = [];
  const result = await findBorrowerEligibility({ memberId: 9, refCode: "REF", mobileNo: "12345" }, async (query) => {
    calls.push(`${query.keyword}:${query.page}`);
    if (query.keyword === "REF") return { items: [], total: 0 };
    return query.page === 1 ? { items: Array.from({ length: 100 }, (_, index) => row(index + 100)), total: 101 } : { items: [row(9)], total: 101 };
  });
  assert.deepEqual(calls, ["REF:1", "12345:1", "12345:2"]);
  assert.equal(result.item?.member_id, 9);
});

test("preserves missing and failed lookups without inventing eligibility", async () => {
  const missing = await findBorrowerEligibility({ memberId: 7, memberName: "Example" }, async () => ({ items: [row(8)], total: 1 }));
  assert.equal(missing.item, null);
  await assert.rejects(findBorrowerEligibility({ memberId: 7, memberName: "Example" }, async () => { throw new Error("network unavailable"); }));
  const empty = await findBorrowerEligibility({ memberId: 7 }, async () => assert.fail("No documented search term"));
  assert.equal(empty.incomplete, true);
});
