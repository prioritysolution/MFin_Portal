import assert from "node:assert/strict";
import { afterEach, it } from "node:test";
import { searchDepositCustomersPage, resolveDepositCustomerExact, resolveOpeningCustomerExact } from "@/features/lookups/adapters/customer-lookup.adapter";
import { fetchDepositAccounts } from "@/features/deposits/savings/services/deposit-account-client";
import { clearDedupe } from "@/lib/client";
import { isConfiguredCapabilityEnabled } from "@/lib/api/capability-config";
import { parseKycCounts } from "@/features/onboarding/member-kyc/services/kyc-counts";
import { exactLookupMember } from "@/features/lookups/adapters/member-lookup.adapter";
import { exactLookupGroup } from "@/features/lookups/adapters/group-lookup.adapter";
import { findExactSavingsAccountResult } from "@/features/lookups/adapters/account-lookup.adapter";

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; clearDedupe(); });

it("enables only explicitly configured organization and backend capabilities", () => {
  const rules = JSON.stringify([{ backendUrl: "https://api.example.test", orgId: 7, capabilities: ["kyc_counts"] }]);
  assert.equal(isConfiguredCapabilityEnabled(rules, "https://api.example.test", 7, "kyc_counts"), true);
  assert.equal(isConfiguredCapabilityEnabled(rules, "https://api.example.test", 8, "kyc_counts"), false);
  assert.equal(isConfiguredCapabilityEnabled(rules, "https://other.example.test", 7, "kyc_counts"), false);
  assert.equal(isConfiguredCapabilityEnabled(rules, "https://api.example.test", 7, "gl_workspace_mode"), false);
  assert.equal(isConfiguredCapabilityEnabled("{", "https://api.example.test", 7, "kyc_counts"), false);
});

it("accepts zero aggregate counts and rejects missing or malformed values", () => {
  assert.deepEqual(parseKycCounts({ pending: 0, verified: 2, rejected: 0 }), { pending: 0, verified: 2, rejected: 0 });
  assert.equal(parseKycCounts({ pending: 0, verified: 2 }), undefined);
  assert.equal(parseKycCounts({ pending: 0, verified: -1, rejected: 0 }), undefined);
});

it("uses authoritative customer pagination and forwards filters", async () => {
  globalThis.fetch = async (input) => {
    const url = new URL(String(input), "http://localhost");
    assert.equal(url.searchParams.get("kind"), "group");
    assert.equal(url.searchParams.get("branch_id"), "3");
    assert.equal(url.searchParams.get("keyword"), "0042");
    assert.equal(url.searchParams.get("include_meta"), "1");
    return Response.json({ success: true, data: { items: [], meta: { total: 41, page: 3, per_page: 20, last_page: 3, has_more: false } } });
  };
  const result = await searchDepositCustomersPage({ kind: "group", branchId: 3, keyword: "0042", page: 3, perPage: 20 }, new AbortController().signal);
  assert.deepEqual({ total: result.total, page: result.page, lastPage: result.lastPage }, { total: 41, page: 3, lastPage: 3 });
});

it("propagates unavailable backend errors instead of reporting empty results", async () => {
  globalThis.fetch = async () => Response.json({ success: false, message: "Unavailable" }, { status: 503 });
  await assert.rejects(searchDepositCustomersPage({ kind: "member" }, new AbortController().signal), (error: unknown) => (error as { status: number }).status === 503);
});

it("preserves exact leading zeros and never selects an ambiguous member or group", async () => {
  globalThis.fetch = async (input) => {
    const url = new URL(String(input), "http://localhost");
    assert.equal(url.searchParams.get("exact_code"), "0042");
    assert.equal(url.searchParams.has("keyword"), false);
    const members = url.pathname.includes("member-registration");
    const items = members
      ? [{ memberId: 1, memberCode: "0042", memberName: "A" }, { memberId: 2, refCode: "0042", memberName: "B" }]
      : [{ groupId: 1, groupCode: "0042", groupName: "A" }, { groupId: 2, refCode: "0042", groupName: "B" }];
    return Response.json({ success: true, data: { items, exactLookupSupported: true, meta: { total: 2, page: 1, perPage: 20, lastPage: 1, hasMore: false } } });
  };
  assert.equal((await exactLookupMember("0042", {}, new AbortController().signal)).status, "ambiguous");
  assert.equal((await exactLookupGroup("0042", {}, new AbortController().signal)).status, "ambiguous");
});

it("examines nested savings accounts and reports incomplete exact customer pagination", async () => {
  let requests = 0;
  globalThis.fetch = async (input) => {
    requests += 1;
    assert.equal(new URL(String(input), "http://localhost").searchParams.get("exact_account_no"), "00042");
    return Response.json({ success: true, data: { exactLookupSupported: true, items: [{ accounts: [{ accountId: 5, fullAccountNo: "00042", applNo: "A-5" }] }], meta: { total: 2, page: 1, perPage: 20, lastPage: 2 } } });
  };
  const result = await findExactSavingsAccountResult("00042", new AbortController().signal);
  assert.equal(requests, 1);
  assert.equal(result.matches.length, 1);
  assert.equal(result.incomplete, true);
});

it("does not select a single opening customer when the scan is incomplete", async () => {
  globalThis.fetch = async (input) => {
    const url = new URL(String(input), "http://localhost");
    assert.equal(url.searchParams.get("exact_code"), "0042");
    const page = Number(url.searchParams.get("page"));
    return Response.json({ success: true, data: { data: [{ cust_type_cd: 2, customer_id: page, customer_code: page === 1 ? "0042" : "other", ref_code: null }], meta: { total: 10, page, per_page: 20, last_page: 10, has_more: true } } });
  };
  assert.equal((await resolveOpeningCustomerExact("0042", 2, 1, new AbortController().signal)).status, "incomplete");
});

it("searches beyond the first deposit customer page and detects duplicate exact codes", async () => {
  globalThis.fetch = async (input) => {
    const url = new URL(String(input), "http://localhost");
    assert.equal(url.searchParams.get("exact_code"), "0042");
    const page = Number(url.searchParams.get("page"));
    return Response.json({ success: true, data: { items: [{ id: page, name: "Customer", refCode: page === 1 ? "0042" : "other", customerCode: page === 2 ? "0042" : "other" }], meta: { total: 2, page, per_page: 50, last_page: 2, has_more: page === 1 } } });
  };
  const result = await resolveDepositCustomerExact("0042", "member", 1, new Set(), undefined, new AbortController().signal);
  assert.equal(result.status, "ambiguous");
});

it("forwards exact deposit account filters and propagates upstream failures", async () => {
  globalThis.fetch = async (input) => {
    const url = new URL(String(input), "http://localhost");
    assert.equal(url.searchParams.get("exact_account_no"), "00042");
    assert.equal(url.searchParams.get("branch_id"), "4");
    assert.equal(url.searchParams.get("status_cd"), "1");
    return Response.json({ success: false, message: "Unavailable" }, { status: 500 });
  };
  await assert.rejects(fetchDepositAccounts({ exactAccountNo: "00042", branchId: 4, statusCd: 1 }), (error: unknown) => (error as { status: number }).status === 500);
});
