import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { fetchDepositFreezeList } from "../src/features/los/services/los-client";
import { depositFreezeAddSchema, depositFreezeEditSchema, depositFreezeQuerySchema, depositFreezeReleaseSchema } from "../src/features/los/schemas/loan-deposit-freeze.schema";
import { lienRecoveryKey, lienRecoverySchema } from "../src/features/los/applications/utils/lien-recovery";
import { loanQuoteRequestSchema, loanQuoteResponseSchema } from "../src/features/los/schemas/loan-quote.schema";

const original = globalThis.fetch;
afterEach(() => { globalThis.fetch = original; });
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const row = { freeze_id: 4, loan_application_id: 13, deposit_account_id: 17 };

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
