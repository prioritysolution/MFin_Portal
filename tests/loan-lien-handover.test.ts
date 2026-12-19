import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { fetchDepositCandidates, fetchDepositFreezeList, submitLoanApplication } from "../src/features/los/services/los-client";
import { depositFreezeAddSchema, depositFreezeEditSchema, depositFreezeQuerySchema, depositFreezeReleaseSchema } from "../src/features/los/schemas/loan-deposit-freeze.schema";
import { individualChildrenSchema } from "../src/features/los/schemas/loan-individual-children.schema";
import { convertApiDates } from "../src/lib/api/api-dates";
import { lienRecoveryKey, lienRecoverySchema } from "../src/features/los/applications/utils/lien-recovery";
import { atomicDepositLiensMatch, isActiveDepositLien } from "../src/features/los/applications/utils/deposit-lien-status";
import type { LoanApplicationDepositFreeze } from "../src/features/los/types/los.types";
import { loanQuoteRequestSchema, loanQuoteResponseSchema } from "../src/features/los/schemas/loan-quote.schema";

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const row = { freeze_id: 4, loan_application_id: 13, deposit_account_id: 17 };

test("saved lien read-back recognizes both Applied and Active without accepting released or mismatched liens", () => {
 const applied = { ...row, freeze_type_cd: 1, freeze_status_cd: 1, freeze_status: "Applied", freeze_amount: 8656, release_date: null } as LoanApplicationDepositFreeze;
 const active = { ...row, freeze_id: 5, deposit_account_id: 18, freeze_type_cd: 2, freeze_status_cd: 2, freeze_status: "Active", freeze_amount: 1000, release_date: null } as LoanApplicationDepositFreeze;
 const detail = { application_id: 13, deposit_freezes: [applied, active] };
 const queued = [
   { deposit_account_id: 17, freeze_type_cd: 1 as const },
   { deposit_account_id: 18, freeze_type_cd: 2 as const, freeze_amount: "1000.00" },
 ];
 assert.equal(atomicDepositLiensMatch(detail, queued), true);
 assert.equal(atomicDepositLiensMatch({ ...detail, deposit_freezes: [applied] }, queued), false);
 assert.equal(atomicDepositLiensMatch({ ...detail, application_id: 14 }, queued), false);
 assert.equal(atomicDepositLiensMatch({ ...detail, deposit_freezes: [applied, { ...active, freeze_amount: 500 }] }, queued), false);
 assert.equal(isActiveDepositLien({ ...active, release_date: "2026-12-19" }), false);
 assert.equal(isActiveDepositLien({ ...applied, freeze_status: "Released" }), false);
});

test("individual creation sends full and partial liens in the same request and keeps business validation messages", async () => {
 const deposit_freezes = [
   { deposit_account_id: 17, freeze_type_cd: 1 as const },
   { deposit_account_id: 18, freeze_type_cd: 2 as const, freeze_amount: "500.00" },
 ];
 const application = { cust_type_cd: 2, cust_id_primary: 123, scheme_id: 2, appl_amount: 10000, appl_tenure: 12, repay_duration_cd: 3, application_date: "2026-12-19", deposit_freezes };
 assert.deepEqual(individualChildrenSchema.parse({ deposit_freezes }).deposit_freezes, deposit_freezes);
 assert.equal(individualChildrenSchema.safeParse({ deposit_freezes: [deposit_freezes[0], deposit_freezes[0]] }).success, false);
 assert.equal(individualChildrenSchema.safeParse({ deposit_freezes: [{ deposit_account_id: 18, freeze_type_cd: 2 }] }).success, false);
 assert.equal(individualChildrenSchema.safeParse({ deposit_freezes: [{ deposit_account_id: 18, freeze_type_cd: 2, freeze_amount: "1.001" }] }).success, false);
 assert.deepEqual(convertApiDates({ ...application, guarantors: [{ guarantor_id: 124, consent_date: "2026-12-18" }] }, "out"), {
   ...application, application_date: "19/12/2026", guarantors: [{ guarantor_id: 124, consent_date: "18/12/2026" }],
 });
 globalThis.fetch = (async (input, options) => {
   assert.equal(String(input), "/api/los/applications");
   assert.deepEqual(JSON.parse(String(options?.body)), { action: "create", ...application });
   return json({ success: false, message: "Insufficient available balance", errors: null, data: null }, 422);
 }) as typeof fetch;
 await assert.rejects(submitLoanApplication(application), { status: 422, message: "Insufficient available balance" });
});

test("deposit candidate lookup forwards the borrower, branch and page", async () => {
 globalThis.fetch = (async (input) => {
   const url = new URL(String(input), "https://portal.example");
   assert.equal(url.pathname, "/api/los/deposit-candidates");
   assert.equal(url.searchParams.get("member_id"), "123");
   assert.equal(url.searchParams.get("branch_id"), "1");
   assert.equal(url.searchParams.get("page"), "2");
   return json({ success: true, data: { items: [], hasMore: false } });
 }) as typeof fetch;
 assert.deepEqual(await fetchDepositCandidates({ member_id: 123, branch_id: 1, page: 2 }), { items: [], hasMore: false });
});

test("lien lookup uses the BFF and requires application or freeze scope", async () => {
 const urls: string[] = [];
 globalThis.fetch = (async (input) => { urls.push(String(input)); return json({ success: true, data: [row] }); }) as typeof fetch;
 assert.equal((await fetchDepositFreezeList({ application_id: 13, deposit_account_id: 17 }))[0].freeze_id, 4);
 assert.equal((await fetchDepositFreezeList({ freeze_id: 4 }))[0].loan_application_id, 13);
 assert.ok(urls[0].includes("application_id=13") && urls[0].includes("deposit_account_id=17"));
 assert.ok(urls[1].includes("freeze_id=4"));
 assert.equal(depositFreezeQuerySchema.safeParse({ deposit_account_id: 17 }).success, false);
 await assert.rejects(fetchDepositFreezeList({ deposit_account_id: 17 }));
});

test("lien lookup fails closed for wrong account, malformed rows and 403", async () => {
 globalThis.fetch = (async () => json({ success: true, data: [{ ...row, deposit_account_id: 18 }] })) as typeof fetch;
 await assert.rejects(fetchDepositFreezeList({ application_id: 13, deposit_account_id: 17 }));
 globalThis.fetch = (async () => json({ success: true, data: {} })) as typeof fetch;
 await assert.rejects(fetchDepositFreezeList({ application_id: 13 }));
 globalThis.fetch = (async () => json({ success: false, message: "Forbidden" }, 403)) as typeof fetch;
 await assert.rejects(fetchDepositFreezeList({ application_id: 13 }));
});

test("lien validation and recovery references contain only scoped identifiers", () => {
 assert.equal(depositFreezeAddSchema.safeParse({ application_id: 13, deposit_account_id: 17, freeze_type_cd: 1, freeze_amount: 0.01 }).success, true);
 assert.equal(depositFreezeAddSchema.safeParse({ application_id: 13, deposit_account_id: 17, freeze_type_cd: 2, freeze_amount: 0.001 }).success, false);
 assert.equal(depositFreezeReleaseSchema.safeParse({ freeze_id: 4, release_reason: "x".repeat(101) }).success, false);
 assert.equal(depositFreezeReleaseSchema.safeParse({ freeze_id: 4, force: true }).success, false);
 assert.equal(depositFreezeEditSchema.safeParse({ freeze_id: 4, freeze_amount: 25 }).success, true);
 assert.equal(depositFreezeEditSchema.safeParse({ freeze_id: 4, deposit_account_id: 17 }).success, false);
 assert.equal(lienRecoverySchema.safeParse({ action: "add", application_id: 13, deposit_account_id: 17, freeze_amount: 100 }).success, false);
 assert.notEqual(lienRecoveryKey("1:2", 13), lienRecoveryKey("1:3", 13));
 assert.equal(lienRecoverySchema.safeParse({ action: "release", application_id: 13, deposit_account_id: 17, freeze_id: 4 }).success, true);
});

test("quote permits documented optional fields and preserves returned fee descriptions", () => {
 assert.equal(loanQuoteRequestSchema.safeParse({ scheme_id: 1, appl_amount: 100, appl_tenure: 1, repay_duration_cd: 4 }).success, true);
 const quote = { scheme_id: 1, slab_id: 1, slab_max_duration: 1, repay_schedule_cd: 4, repay_schedule: "Balloon", repay_duration_cd: 4, intt_type: "Flat", interest_rate: 0, principal_amount: 100, tenure: 1, installment_amount: 100, final_installment_amount: 100, total_interest: 0, total_repayable: 100, application_charges_total: 1, sanction_charges_total: 0, disbursement_charges_total: 0, total_charges: 1, net_disbursal_amount: 99, apr_percent: null, savings_balance: null, required_savings: null, fees: [{ charge_id: 1, charge_name: "Fee", deduct_during_cd: 1, deduct_during: "Application", charge_source: "slab", charge_amount: 1, tax_amount: 0, total_charge: 1 }], schedule_preview: [] };
 const result = loanQuoteResponseSchema.parse(quote);
 assert.equal(result.fees[0].charge_source, "slab"); assert.equal(result.fees[0].deduct_during, "Application");
});
