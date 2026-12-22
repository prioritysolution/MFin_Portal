import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiClient } from '../src/lib/api/client';
import { apiDateToIso } from '../src/lib/date-format';
import { loanQuoteRequestSchema, loanQuoteResponseSchema } from '../src/features/los/schemas/loan-quote.schema';
import { loanMemberBatchSchema } from '../src/features/los/schemas/loan-member-batch.schema';
import { validateLoanQuote } from '../src/features/los/applications/utils/quote-validation';
import { isSanctionPreviewConsistent } from '../src/features/los/utils/sanction-preview';

test('shared Laravel client sends loan dates in the public wire format', async () => {
 const original = globalThis.fetch;
 const requests: Array<{ url: string; body: BodyInit | null | undefined }> = [];
 globalThis.fetch = (async (url, init) => { requests.push({ url: String(url), body: init?.body }); return new Response(JSON.stringify({ success: true, message: 'ok', data: {} }), { headers: { 'content-type': 'application/json' } }); }) as typeof fetch;
 try {
  const options = { baseUrl: 'https://example.test', accessToken: 'test', timeoutMs: false as const };
  await apiClient('/api/LoanApplicationQuote', { ...options, method: 'POST', body: { application_date: '2026-10-28' } });
  const form = new FormData(); form.append('inspection_date', '2026-10-28');
  await apiClient('/api/LoanInspectionAdd', { ...options, method: 'POST', body: form });
  await apiClient('/api/LoanSanctionPreview', { ...options, searchParams: { first_due_date: '2026-10-28' } });
  await apiClient('/api/LoanDisbursementAdd', { ...options, method: 'POST', body: { disbursement_date: '2026-10-28' } });
  await apiClient('/api/LoanScheduleList', { ...options, searchParams: { as_on_date: '2026-10-28' } });
  assert.equal(JSON.parse(String(requests[0].body)).application_date, '28/10/2026');
  assert.equal((requests[1].body as FormData).get('inspection_date'), '28/10/2026');
  assert.equal(new URL(requests[2].url).searchParams.get('first_due_date'), '28/10/2026');
  assert.equal(JSON.parse(String(requests[3].body)).disbursement_date, '28/10/2026');
  assert.equal(new URL(requests[4].url).searchParams.get('as_on_date'), '28/10/2026');
 } finally { globalThis.fetch = original; }
});

test('quote parser retains server schedule metadata', () => {
 const sample = { scheme_id: 1, slab_id: 1, slab_max_duration: 2, repay_schedule_cd: 4, repay_schedule: 'Bullet', repay_duration_cd: 4, intt_type: 'Flat', interest_rate: 1, principal_amount: 100, tenure: 2, installment_amount: 101, final_installment_amount: 101, total_interest: 1, total_repayable: 101, application_charges_total: 0, sanction_charges_total: 0, disbursement_charges_total: 0, total_charges: 0, net_disbursal_amount: 100, apr_percent: null, savings_balance: null, required_savings: null, fees: [], schedule_preview: [], schedule_complete: false, schedule_expected_count: 1, schedule_installment_count: 0, schedule_kind: 'bullet_maturity', schedule_frequency_basis: 'actual_365', holiday_shift_policy: 'allow_on_holiday', first_due_date: '2026-10-28', final_due_date: '2026-10-28' };
 assert.equal(loanQuoteResponseSchema.parse(sample).schedule_kind, 'bullet_maturity');
 assert.equal(loanQuoteResponseSchema.parse(sample).final_due_date, '2026-10-28');
});

test('rescheduled readback loads account, schedule, book and timeline and can retry without a mutation', async () => {
 const { readRescheduledAccount } = await import('../src/features/lms/disbursement/utils/rescheduled-readback');
 const calls: string[] = []; let fail = true;
 const reader = {
  fetchLoanAccountDetail: async (id: number) => { calls.push(`account:${id}`); return { loan_account_id: id, application_id: 7 }; },
  fetchRepaymentSchedule: async ({loanAccountId}: {loanAccountId: number}) => { calls.push(`schedule:${loanAccountId}`); if (fail) throw new Error('unavailable'); return {}; },
  fetchLoanBook: async ({loan_account_id}: {loan_account_id?: number}) => { calls.push(`book:${loan_account_id}`); return {}; },
  fetchLoanAccounts: async ({loanAccountId}: {loanAccountId?: number}) => { calls.push(`master:${loanAccountId}`); return { items: [{loanAccountId}] }; },
  fetchLoanApplicationTimeline: async (id: number) => { calls.push(`timeline:${id}`); return []; },
 } as unknown as Parameters<typeof readRescheduledAccount>[1];
 await assert.rejects(readRescheduledAccount(9, reader));
 fail = false;
 assert.equal((await readRescheduledAccount(9, reader)).loanAccountId, 9);
 assert.ok(['account:9', 'schedule:9', 'book:9', 'master:9', 'timeline:7'].every((call) => calls.includes(call)));
});

test('extended quote metadata, interest_only_balloon schedules, masked batch account rejection, and DD/MM/YYYY hydration', () => {
 const quote = loanQuoteResponseSchema.parse({
  scheme_id: 1, scheme_code: 'LS-001', scheme_name: 'Micro Business',
  slab_id: 1, slab_min_amount: 1000, slab_max_amount: 10000, slab_max_duration: 12,
  repay_schedule_cd: 3, repay_schedule: 'Monthly', repay_duration_cd: 4, repay_duration: 'Monthly',
  intt_type_cd: 1, intt_type: 'Flat', intt_on_cd: 2, intt_on: 'Month Basis',
  repay_type_cd: 3, repay_type: 'Interest Only',
  interest_rate: 12, principal_amount: 1000, tenure: 2,
  installment_amount: 10, final_installment_amount: 1010,
  total_interest: 20, total_repayable: 1020,
  application_charges_total: 0, sanction_charges_total: 0, disbursement_charges_total: 0,
  total_charges: 0, net_disbursal_amount: 1000, apr_percent: 12,
  purpose_id: 2, purpose_name: 'Tailoring',
  project_required: false, verification_required: true, is_guarantor_reqd: false, is_mortgage_reqd: false,
  is_savings_linked_cr: true, chk_cibil_enabled: true,
  savings_balance: 500, required_savings: 200,
  schedule_installment_count: 2, schedule_expected_count: 2, schedule_complete: true,
  schedule_kind: 'interest_only_balloon', schedule_frequency_basis: 'monthly_12',
  holiday_shift_policy: 'allow_on_holiday',
  fee_reconciliation_basis: 'Estimated net disbursal deducts application, sanction, and disbursement charges from principal',
  first_due_date: '2026-11-28', final_due_date: '2026-12-28',
  fees: [],
  schedule_preview: [
   { installment_no: 1, due_date: '2026-11-28', opening_principal: 1000, principal_due: 0, interest_due: 10, total_due: 10, closing_principal: 1000 },
   { installment_no: 2, due_date: '2026-12-28', opening_principal: 1000, principal_due: 1000, interest_due: 10, total_due: 1010, closing_principal: 0 },
  ],
 });
 assert.equal(quote.intt_on, 'Month Basis');
 assert.equal(quote.repay_type, 'Interest Only');
 assert.ok(quote.fee_reconciliation_basis);

 const validQuote = validateLoanQuote(
  quote,
  { scheme_id: 1, application_date: apiDateToIso('28/10/2026')!, appl_amount: 1000, appl_tenure: 2, repay_duration_cd: 4 },
  1,
  3,
 );
 assert.deepEqual(validQuote, { error: null, scheduleComplete: true });
 assert.equal(
  loanQuoteRequestSchema.safeParse({
   scheme_id: 1, application_date: apiDateToIso('28/10/2026') ?? undefined, appl_amount: 1000, appl_tenure: 2, repay_duration_cd: 4,
  }).success,
  true,
 );

 const validSanction = isSanctionPreviewConsistent({
  application_id: 1, sanctioned_amount: 1000, interest_rate: 12,
  intt_type_cd: 1, intt_type: 'Flat', interest_type: 'Flat',
  repay_type_cd: 3, repay_type: 'Interest Only',
  loan_duration: 2, repay_schedule_cd: 4, repay_schedule: 'Balloon',
  moratorium_days: 0, installment_amount: 10, total_interest: 20, total_repayable: 1020,
  schedule_anchor_date: '2026-11-28', first_due_date: '2026-11-28', last_due_date: '2026-12-28',
  total_deductions: 0, application_charges_total: 0, sanction_charges_total: 0, disbursement_charges_total: 0,
  schedule_installment_count: 2, schedule_expected_count: 2, schedule_complete: true,
  schedule_kind: 'interest_only_balloon', schedule_frequency_basis: 'monthly_12',
  holiday_shift_policy: 'allow_on_holiday', net_disbursal_amount: 1000, apr_percent: 12,
  upfront_deductions: [],
  schedule_preview: [
   { installment_no: 1, due_date: '2026-11-28', principal_due: 0, interest_due: 10, total_due: 10, outs_principal: 1000 },
   { installment_no: 2, due_date: '2026-12-28', principal_due: 1000, interest_due: 10, total_due: 1010, outs_principal: 0 },
  ],
 });
 assert.equal(validSanction, true);

 assert.equal(
  loanMemberBatchSchema.safeParse({
   member_terms_mode: 'member', request_id: '550e8400-e29b-41d4-a716-446655440001',
   group_id: 1, scheme_id: 1, appl_tenure: 12, repay_duration_cd: 4,
   members: [{ customer_id: 1, requested_amount: 1000, payment_mode_cd: 3, beneficiary_name: 'A', bank_account_no: '******7890', ifsc_code: 'PUNB0000001' }],
  }).success,
  false,
 );
});
